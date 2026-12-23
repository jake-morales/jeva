// agent
//
// Answers an admin's questions about JEVA's data with read-only SQL written by Claude.
//
//   1. withSupabase({ auth: 'user' }) verifies the caller's JWT, and the caller must be an admin
//   2. Claude writes queries, which run as ai_reader (SELECT only, see the ai_reader migration)
//   3. every query and its rows are saved here, by the server, and the answer is only
//      accepted when each fact names a query that ran (answer.ts, evidence.ts)
//
// Frontend: supabase.functions.invoke('agent', { body })
//   { action: 'ask', question, model, conversation_id? } -> text/event-stream of AgentEvent
//   { action: 'rerun', query_id }                        -> { columns, rows, truncated, ran_at }
//
// Secrets: ANTHROPIC_API_KEY and AI_READER_PASSWORD. Both stay on the server.

import Anthropic from '@anthropic-ai/sdk'
import { withSupabase } from '@supabase/server'
import { answerQuestion, type Outcome } from './answer.ts'
import { LIMITS } from './limits.ts'
import { isModelKey, MODELS } from './models.ts'
import { userMessage, type PastTurn } from './prompt.ts'
import { openReader, QueryError, readerUrl, runQuery } from './query.ts'

type AgentEvent =
  | { type: 'started'; conversation_id: string; turn_id: string }
  | { type: 'query'; position: number; purpose: string; state: 'running' | 'done' | 'failed' }
  | { type: 'finished' }

/** Earlier questions Claude is reminded of in a conversation. */
const HISTORY_TURNS = 6

function fail(status: number, message: string) {
  return Response.json({ error: message }, { status })
}

function must<T>(res: { data: T; error: { message: string } | null }): NonNullable<T> {
  if (res.error || res.data === null) throw new Error(res.error?.message ?? 'No data')
  return res.data as NonNullable<T>
}

const isUuid = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f-]{36}$/i.test(v)

export default {
  fetch: withSupabase({ auth: 'user' }, async (req, ctx) => {
    if (req.method !== 'POST') return fail(405, 'Use POST')

    // --- 1. Authorize: caller must be an admin --------------------------------
    const callerId = ctx.userClaims?.id
    if (!callerId) return fail(401, 'Not signed in')

    const { data: caller, error: callerError } = await ctx.supabase.from('profiles').select('role').eq('id', callerId).single()
    if (callerError || caller?.role !== 'admin') return fail(403, 'Only admins can use the Agent')

    const apiKey = Deno.env.get('ANTHROPIC_API_KEY')
    const readerPassword = Deno.env.get('AI_READER_PASSWORD')
    const databaseUrl = Deno.env.get('SUPABASE_DB_URL')
    if (!apiKey || !readerPassword || !databaseUrl) {
      console.error('Set the ANTHROPIC_API_KEY and AI_READER_PASSWORD secrets')
      return fail(503, 'The Agent is not set up yet')
    }

    // deno-lint-ignore no-explicit-any
    let body: any
    try {
      body = await req.json()
    } catch {
      return fail(400, 'Body must be JSON')
    }

    // --- 2. Run a saved query again (no AI) ------------------------------------
    // The browser sends an id, never SQL. ctx.supabase applies RLS, so it finds only the caller's own.
    if (body?.action === 'rerun') {
      if (!isUuid(body.query_id)) return fail(400, 'Query not found')
      const { data: saved } = await ctx.supabase.from('ai_queries').select('sql').eq('id', body.query_id).is('error', null).maybeSingle()
      if (!saved) return fail(404, 'Query not found')
      const reader = openReader(readerUrl(databaseUrl, readerPassword))
      try {
        const result = await runQuery(reader, saved.sql)
        return Response.json({ ...result, ran_at: new Date().toISOString() })
      } catch (err) {
        if (err instanceof QueryError) return fail(422, err.message)
        console.error('Rerun failed', err)
        return fail(500, 'The query could not run')
      } finally {
        await reader.end({ timeout: 1 })
      }
    }

    // --- 3. Ask ------------------------------------------------------------------
    if (body?.action !== 'ask') return fail(400, 'Unknown action')
    const question = typeof body.question === 'string' ? body.question.trim() : ''
    if (!question) return fail(400, 'Enter a question')
    if (question.length > LIMITS.questionChars) return fail(400, 'The question is too long')
    if (!isModelKey(body.model)) return fail(400, 'Unknown model')
    const model = MODELS[body.model]

    let conversationId: string
    let history: PastTurn[] = []
    if (body.conversation_id != null) {
      if (!isUuid(body.conversation_id)) return fail(404, 'Conversation not found')
      const { data: conversation } = await ctx.supabase.from('ai_conversations').select('id').eq('id', body.conversation_id).maybeSingle()
      if (!conversation) return fail(404, 'Conversation not found')
      conversationId = conversation.id
      const past = must(
        await ctx.supabaseAdmin.from('ai_turns').select('question, statements, queries:ai_queries(sql, error)')
          .eq('conversation_id', conversationId).eq('status', 'answered')
          .order('created_at', { ascending: false }).limit(HISTORY_TURNS),
      )
      history = past.reverse().map((t) => ({
        question: t.question,
        statements: t.statements,
        sql: t.queries.filter((q: { error: string | null }) => q.error === null).map((q: { sql: string }) => q.sql),
      }))
      must(await ctx.supabaseAdmin.from('ai_conversations').update({ updated_at: new Date().toISOString() }).eq('id', conversationId).select('id'))
    } else {
      const title = question.length > 80 ? `${question.slice(0, 79).trimEnd()}…` : question
      conversationId = must(await ctx.supabaseAdmin.from('ai_conversations').insert({ user_id: callerId, title }).select('id').single()).id
    }
    const turnId: string = must(
      await ctx.supabaseAdmin.from('ai_turns').insert({ conversation_id: conversationId, question, model: body.model }).select('id').single(),
    ).id

    // Progress goes out as it happens. If the admin leaves, the work carries on and the
    // answer is there when they come back.
    const encoder = new TextEncoder()
    let send: (event: AgentEvent) => void = () => {}
    let close = () => {}
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        send = (event) => controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`))
        close = () => controller.close()
      },
      cancel() {
        send = () => {}
        close = () => {}
      },
    })

    const work = async () => {
      send({ type: 'started', conversation_id: conversationId, turn_id: turnId })
      const signal = AbortSignal.timeout(LIMITS.questionMs)
      const anthropic = new Anthropic({ apiKey }) // retries brief failures itself
      const reader = openReader(readerUrl(databaseUrl, readerPassword))
      let outcome: Outcome
      try {
        outcome = await answerQuestion(model, userMessage(question, history, new Date()), {
          signal,
          callModel: (params) => anthropic.messages.stream(params, { signal }).finalMessage(),
          runQuery: (sql) => runQuery(reader, sql),
          isQueryError: (err) => err instanceof QueryError,
          onQueryStart: (position, purpose) => send({ type: 'query', position, purpose, state: 'running' }),
          onQueryDone: async (q) => {
            // Saved before Claude sees the result, so evidence can't be missing or edited later
            must(
              await ctx.supabaseAdmin.from('ai_queries').insert({
                turn_id: turnId, position: q.position, purpose: q.purpose, sql: q.sql, error: q.error, duration_ms: q.durationMs,
                columns: q.result?.columns ?? [], rows: q.result?.rows ?? [], truncated: q.result?.truncated ?? false,
              }).select('id'),
            )
            send({ type: 'query', position: q.position, purpose: q.purpose, state: q.error === null ? 'done' : 'failed' })
          },
        })
      } catch (err) {
        console.error('Agent failed', err)
        outcome = { status: 'failed', statements: [], errorCode: 'unavailable', inputTokens: 0, outputTokens: 0 }
      } finally {
        await reader.end({ timeout: 1 }).catch(() => {})
      }
      const { error } = await ctx.supabaseAdmin.from('ai_turns').update({
        status: outcome.status, statements: outcome.statements, error_code: outcome.errorCode,
        input_tokens: outcome.inputTokens, output_tokens: outcome.outputTokens, finished_at: new Date().toISOString(),
      }).eq('id', turnId)
      if (error) console.error('Could not save the answer', error.message)
      send({ type: 'finished' })
      close()
    }
    const working = work()
    // Keeps the function alive until the answer is saved, even if the browser disconnects
    // deno-lint-ignore no-explicit-any
    ;(globalThis as any).EdgeRuntime?.waitUntil(working)

    return new Response(stream, { headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' } })
  }),
}
