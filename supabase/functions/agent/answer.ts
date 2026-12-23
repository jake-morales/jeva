// Answers one question: Claude asks for queries, we run and record them, and the answer
// is only accepted once every fact in it is tied to a query that ran.
//
// Claude, the database and the clock are passed in, so tests/agent.test.ts can run this
// without any of them.

import type Anthropic from '@anthropic-ai/sdk'
import { ANSWER_SCHEMA, evidenceProblem, parseAnswer, type Statement } from './evidence.ts'
import { LIMITS } from './limits.ts'
import { RUN_QUERY_TOOL, SYSTEM_PROMPT } from './prompt.ts'
import type { QueryResult } from './query.ts'

export interface RecordedQuery {
  position: number
  purpose: string
  sql: string
  result: QueryResult | null
  error: string | null
  durationMs: number
}

export type ErrorCode = 'timeout' | 'declined' | 'unavailable' | 'bad_format'

export interface Outcome {
  status: 'answered' | 'unsupported' | 'failed'
  statements: Statement[]
  errorCode: ErrorCode | null
  inputTokens: number
  outputTokens: number
}

export interface Deps {
  callModel: (params: Anthropic.MessageCreateParamsNonStreaming) => Promise<Anthropic.Message>
  /** Rejects with a QueryError-like error whose message is safe to show, or anything else for a real fault. */
  runQuery: (sql: string) => Promise<QueryResult>
  isQueryError: (err: unknown) => boolean
  onQueryStart: (position: number, purpose: string) => void
  onQueryDone: (query: RecordedQuery) => Promise<void>
  signal: AbortSignal
}

export async function answerQuestion(model: string, prompt: string, deps: Deps): Promise<Outcome> {
  const messages: Anthropic.MessageParam[] = [{ role: 'user', content: prompt }]
  const succeeded = new Set<number>()
  let calls = 0
  let formatRetried = false
  let evidenceRetried = false
  const tokens = { inputTokens: 0, outputTokens: 0 }
  const fail = (errorCode: ErrorCode): Outcome => ({ status: 'failed', statements: [], errorCode, ...tokens })

  // Each pass is one reply from Claude. The limit is a backstop: the query cap ends normal loops first.
  for (let pass = 0; pass < LIMITS.queriesPerQuestion + 6; pass++) {
    if (deps.signal.aborted) return fail('timeout')

    let reply: Anthropic.Message
    try {
      reply = await deps.callModel({
        model,
        max_tokens: 16_000,
        cache_control: { type: 'ephemeral' },
        system: SYSTEM_PROMPT,
        tools: [RUN_QUERY_TOOL],
        output_config: { effort: 'medium', format: { type: 'json_schema', schema: ANSWER_SCHEMA } },
        messages,
      } as Anthropic.MessageCreateParamsNonStreaming)
    } catch (err) {
      if (deps.signal.aborted) return fail('timeout')
      console.error('Claude request failed', err)
      return fail('unavailable')
    }

    const { usage } = reply
    tokens.inputTokens += usage.input_tokens + (usage.cache_read_input_tokens ?? 0) + (usage.cache_creation_input_tokens ?? 0)
    tokens.outputTokens += usage.output_tokens

    // Tool calls are complete only when the reply stopped for them
    if (reply.stop_reason === 'tool_use') {
      messages.push({ role: 'assistant', content: reply.content })
      const results: Anthropic.ToolResultBlockParam[] = []
      for (const block of reply.content) {
        if (block.type !== 'tool_use') continue
        const toolResult = await runTool(block, ++calls)
        results.push({ type: 'tool_result', tool_use_id: block.id, ...toolResult })
      }
      messages.push({ role: 'user', content: results })
      continue
    }

    if (reply.stop_reason === 'refusal') return fail('declined')

    const text = reply.content.findLast((b): b is Anthropic.TextBlock => b.type === 'text')?.text
    const statements = reply.stop_reason === 'end_turn' && text ? parseAnswer(text) : null
    if (!statements) {
      // Cut short or not in the required format: drop this reply and ask again, once
      console.error('Unusable answer', reply.stop_reason)
      if (formatRetried) return fail('bad_format')
      formatRetried = true
      continue
    }

    const problem = evidenceProblem(statements, succeeded)
    if (!problem) return { status: 'answered', statements, errorCode: null, ...tokens }
    if (evidenceRetried) return { status: 'unsupported', statements: [], errorCode: null, ...tokens }
    evidenceRetried = true
    messages.push(
      { role: 'assistant', content: reply.content },
      {
        role: 'user',
        content: `The answer was not shown to the admin, because its evidence failed a check. ${problem} Give the whole answer again. Cite only queries that succeeded, run another query if you still can, or say in a limitation what the data can't support.`,
      },
    )
  }
  return fail('bad_format')

  async function runTool(block: Anthropic.ToolUseBlock, position: number): Promise<{ content: string; is_error?: boolean }> {
    if (position > LIMITS.queriesPerQuestion) {
      return { content: `You have used all ${LIMITS.queriesPerQuestion} queries. Answer with the results you have.`, is_error: true }
    }
    const input = block.input as { purpose?: unknown; sql?: unknown }
    if (typeof input?.sql !== 'string' || typeof input.purpose !== 'string') {
      return { content: 'run_query needs "purpose" and "sql" as text.', is_error: true }
    }
    const { purpose, sql } = input as { purpose: string; sql: string }

    deps.onQueryStart(position, purpose)
    const started = performance.now()
    let result: QueryResult | null = null
    let error: string | null = null
    try {
      result = await deps.runQuery(sql)
    } catch (err) {
      if (!deps.isQueryError(err)) throw err
      error = (err as Error).message
    }
    await deps.onQueryDone({ position, purpose, sql, result, error, durationMs: Math.round(performance.now() - started) })

    if (error !== null) return { content: `Query ${position} failed: ${error}`, is_error: true }
    succeeded.add(position)
    const note = result!.truncated ? ' Cut off: there is more than is shown here.' : ''
    return { content: `Query ${position}: ${result!.rows.length} rows.${note}\n${JSON.stringify({ columns: result!.columns, rows: result!.rows })}` }
  }
}
