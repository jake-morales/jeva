import { useCallback, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { FunctionsHttpError } from '@supabase/supabase-js'

import { serverErrorMessage } from '@/lib/server-errors'
import { supabase } from '@/lib/supabase/client'
import type { Tables } from '@/types/database'
import { isModelKey, MODELS, modelName, type ModelKey } from '../../supabase/functions/agent/models.ts'

// The Agent runs in the `agent` Edge Function. This file sends it questions, follows its
// progress, and reads saved conversations straight from the database (RLS: own ones only).

// The list the server uses, so a label always names the version that answers
export type AgentModel = ModelKey
export const AGENT_MODELS = Object.keys(MODELS) as AgentModel[]
export const isAgentModel = isModelKey

/** "Opus 5.6". Answers save the exact model ID; the first ones saved only "opus" or "sonnet". */
export const modelLabel = (model: string) => modelName(isModelKey(model) ? MODELS[model] : model)

export const MAX_QUESTION = 2000

/** A question still "running" after this was cut off with the function that was answering it. */
const ABANDONED_MS = 180_000

export interface AgentStatement {
  kind: 'fact' | 'assumption' | 'limitation'
  text: string
  /** `position` of each query that supports a fact */
  queries: number[]
}

export type AgentQuery = Omit<Tables<'ai_queries'>, 'columns' | 'rows'> & { columns: string[]; rows: unknown[][] }

export type AgentTurn = Omit<Tables<'ai_turns'>, 'statements'> & { statements: AgentStatement[]; queries: AgentQuery[] }

export interface AgentStep {
  position: number
  purpose: string
  state: 'running' | 'done' | 'failed'
}

type AgentEvent =
  | { type: 'started'; conversation_id: string; turn_id: string }
  | ({ type: 'query' } & AgentStep)
  | { type: 'finished' }

export const isAbandoned = (turn: Pick<AgentTurn, 'status' | 'created_at'>, now = Date.now()) =>
  turn.status === 'running' && now - new Date(turn.created_at).getTime() > ABANDONED_MS

export function useConversations() {
  return useQuery({
    queryKey: ['agent', 'conversations'],
    queryFn: async () => {
      const { data, error } = await supabase.from('ai_conversations').select('id, title, updated_at').order('updated_at', { ascending: false }).limit(100)
      if (error) throw error
      return data
    },
  })
}

export function useConversation(id: string | undefined) {
  return useQuery({
    queryKey: ['agent', 'conversation', id],
    enabled: !!id,
    // An answer can still be on its way, for example after leaving the page and coming back
    refetchInterval: (query) => (query.state.data?.some((t) => t.status === 'running' && !isAbandoned(t)) ? 2000 : false),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('ai_conversations')
        .select('id, turns:ai_turns(*, queries:ai_queries(*))')
        .eq('id', id!)
        .order('created_at', { referencedTable: 'ai_turns', ascending: true })
        .order('position', { referencedTable: 'ai_turns.ai_queries', ascending: true })
        .maybeSingle()
      if (error) throw error
      return data && (data.turns as unknown as AgentTurn[])
    },
  })
}

async function callAgent(body: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke('agent', { body })
  if (!error) return data
  let message = error.message as string
  if (error instanceof FunctionsHttpError) {
    const reply = await error.context.json().catch(() => null)
    if (reply?.error) message = reply.error
  }
  throw new Error(serverErrorMessage(message))
}

/** The `data:` lines of an event stream, as they arrive. */
async function* readEvents(response: Response): AsyncGenerator<AgentEvent> {
  const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader()
  let buffer = ''
  for (;;) {
    const { done, value } = await reader.read()
    if (done) return
    buffer += value
    const events = buffer.split('\n\n')
    buffer = events.pop()!
    for (const event of events) yield JSON.parse(event.replace(/^data: /, ''))
  }
}

export interface LiveQuestion {
  question: string
  model: AgentModel
  conversationId: string | undefined
  turnId?: string
  steps: AgentStep[]
}

/** Asks a question and follows its progress. The finished answer is then read from the database. */
export function useAsk(onStarted: (conversationId: string) => void) {
  const qc = useQueryClient()
  const [live, setLive] = useState<LiveQuestion | null>(null)
  const [error, setError] = useState<string | null>(null)
  const busy = useRef(false)

  /** Resolves to false when the question was not accepted, so its text can be kept. */
  const ask = useCallback(
    async (question: string, model: AgentModel, conversationId: string | undefined) => {
      if (busy.current) return false
      busy.current = true
      setError(null)
      setLive({ question, model, conversationId, steps: [] })
      let started: string | undefined
      try {
        const response: Response = await callAgent({ action: 'ask', question, model, conversation_id: conversationId })
        for await (const event of readEvents(response)) {
          if (event.type === 'started') {
            started = event.conversation_id
            setLive((l) => l && { ...l, conversationId: started, turnId: event.turn_id })
            void qc.invalidateQueries({ queryKey: ['agent', 'conversations'] })
            if (started !== conversationId) onStarted(started)
          } else if (event.type === 'query') {
            const { position, purpose, state } = event
            setLive((l) => l && { ...l, steps: [...l.steps.filter((s) => s.position !== position), { position, purpose, state }] })
          }
        }
      } catch (err) {
        // Once started, the server finishes on its own: the saved conversation shows how it went
        if (!started) setError((err as Error).message)
      }
      if (started) await qc.invalidateQueries({ queryKey: ['agent', 'conversation', started] })
      setLive(null)
      busy.current = false
      return !!started
    },
    [qc, onStarted],
  )

  return { ask, live, error }
}

export interface RerunResult {
  columns: string[]
  rows: unknown[][]
  truncated: boolean
  ran_at: string
}

/** Runs a saved query again. Only its id is sent: the server uses the SQL it stored. */
export function useRerun() {
  return useMutation({ mutationFn: (queryId: string): Promise<RerunResult> => callAgent({ action: 'rerun', query_id: queryId }) })
}
