import assert from 'node:assert/strict'
import { test } from 'node:test'

import { answerQuestion, type Deps, type RecordedQuery } from '../supabase/functions/agent/answer.ts'
import { evidenceProblem, parseAnswer, type Statement } from '../supabase/functions/agent/evidence.ts'
import { LIMITS } from '../supabase/functions/agent/limits.ts'
import { isModelKey, MODELS, modelName } from '../supabase/functions/agent/models.ts'
import { userMessage } from '../supabase/functions/agent/prompt.ts'
import { fit, QueryError, readerUrl } from '../supabase/functions/agent/query.ts'

// --- a scripted Claude and database --------------------------------------------------------

type Reply = { stop_reason: string; content: unknown[] }

const asks = (...sqls: string[]): Reply => ({
  stop_reason: 'tool_use',
  content: sqls.map((sql, i) => ({ type: 'tool_use', id: `t${i}-${sql}`, name: 'run_query', input: { purpose: `Purpose of ${sql}`, sql } })),
})
const answers = (...statements: Statement[]): Reply => ({ stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify({ statements }) }] })
const fact = (text: string, ...queries: number[]): Statement => ({ kind: 'fact', text, queries })

function setup(replies: (Reply | Error)[], signal = new AbortController().signal) {
  const requests: { messages: { role: string; content: unknown }[] }[] = []
  const recorded: RecordedQuery[] = []
  const executed: string[] = []
  const deps: Deps = {
    signal,
    callModel: async (params) => {
      requests.push(structuredClone(params) as never)
      const reply = replies.shift()
      if (!reply) throw new Error('The script has no more replies')
      if (reply instanceof Error) throw reply
      return { ...reply, usage: { input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 1 } } as never
    },
    runQuery: async (sql) => {
      executed.push(sql)
      if (sql === 'bad') throw new QueryError('syntax error')
      return { columns: ['n'], rows: [[13]], truncated: false }
    },
    isQueryError: (err) => err instanceof QueryError,
    onQueryStart: () => {},
    onQueryDone: async (q) => void recorded.push(q),
  }
  return { deps, requests, recorded, executed, run: () => answerQuestion('model', 'question', deps) }
}

// --- the evidence rule ---------------------------------------------------------------------

test('a fact must name a query that succeeded', () => {
  const ran = new Set([1, 2])
  assert.equal(evidenceProblem([fact('13 reports', 1), fact('both', 1, 2)], ran), null)
  assert.match(evidenceProblem([fact('13 reports')], ran)!, /Statement 1 is a fact but names no query/)
  assert.match(evidenceProblem([fact('ok', 1), fact('invented', 3)], ran)!, /Statement 2 names query 3/)
  assert.match(evidenceProblem([], ran)!, /no statements/)
})

test('assumptions and limitations need no query, and never show one', () => {
  const parsed = parseAnswer('{"statements":[{"kind":"limitation","text":"The files are not readable","queries":[9]}]}')!
  assert.deepEqual(parsed, [{ kind: 'limitation', text: 'The files are not readable', queries: [] }])
  assert.equal(evidenceProblem(parsed, new Set()), null)
})

test('malformed answers are rejected', () => {
  for (const bad of ['', '{', 'null', '{"statements":{}}', '{"statements":[{"kind":"guess","text":"x","queries":[]}]}', '{"statements":[{"kind":"fact","text":" ","queries":[1]}]}', '{"statements":[{"kind":"fact","text":"x","queries":["1"]}]}']) {
    assert.equal(parseAnswer(bad), null, bad)
  }
})

// --- the loop --------------------------------------------------------------------------------

test('runs the query, records it, then accepts the cited answer', async () => {
  const s = setup([asks('select 1'), answers(fact('There are 13', 1))])
  const outcome = await s.run()
  assert.equal(outcome.status, 'answered')
  assert.deepEqual(outcome.statements, [fact('There are 13', 1)])
  assert.deepEqual([outcome.inputTokens, outcome.outputTokens], [22, 10])
  assert.deepEqual(s.recorded.map((q) => [q.position, q.sql, q.error, q.result?.rows]), [[1, 'select 1', null, [[13]]]])
})

test('several queries in one reply are all answered in one message', async () => {
  const s = setup([asks('a', 'b'), answers(fact('x', 1, 2))])
  assert.equal((await s.run()).status, 'answered')
  assert.equal((s.requests[1]!.messages.at(-1)!.content as unknown[]).length, 2)
})

test('a failed query goes back to Claude and cannot be cited', async () => {
  const s = setup([asks('bad'), answers(fact('x', 1)), answers(fact('x', 1))])
  const outcome = await s.run()
  assert.equal(outcome.status, 'unsupported')
  assert.deepEqual(outcome.statements, [])
  assert.match(JSON.stringify(s.requests[1]), /Query 1 failed: syntax error/)
  assert.equal(s.recorded[0]!.error, 'syntax error')
})

test('an unsupported answer gets one chance to be fixed', async () => {
  const s = setup([answers(fact('13')), asks('select 1'), answers(fact('13', 1))])
  assert.equal((await s.run()).status, 'answered')
  assert.match(JSON.stringify(s.requests[1]!.messages.at(-1)), /names no query/)
})

test('no more than the allowed number of queries ever run', async () => {
  const many = Array.from({ length: LIMITS.queriesPerQuestion + 3 }, (_, i) => `q${i}`)
  const s = setup([asks(...many), answers(fact('x', 1))])
  assert.equal((await s.run()).status, 'answered')
  assert.equal(s.executed.length, LIMITS.queriesPerQuestion)
})

test('a query refused by the cap cannot be cited', async () => {
  const many = Array.from({ length: LIMITS.queriesPerQuestion + 1 }, (_, i) => `q${i}`)
  const s = setup([asks(...many), answers(fact('x', 9)), answers(fact('x', 9))])
  assert.equal((await s.run()).status, 'unsupported')
})

test('Claude asking forever ends', async () => {
  const s = setup(Array.from({ length: 50 }, () => asks('q')))
  assert.deepEqual(((o) => [o.status, o.errorCode])(await s.run()), ['failed', 'bad_format'])
  assert.equal(s.executed.length, LIMITS.queriesPerQuestion)
})

test('an unusable reply is dropped and asked for once more', async () => {
  const broken: Reply = { stop_reason: 'schema_enforcement_failed', content: [{ type: 'tool_use', id: 'x', name: 'run_query', input: { purpose: 'p', sql: 'q' } }] }
  const s = setup([broken, answers({ kind: 'limitation', text: 'No data', queries: [] })])
  assert.equal((await s.run()).status, 'answered')
  assert.equal(s.executed.length, 0, 'tool calls in a broken reply must not run')
  assert.equal(s.requests[1]!.messages.length, 1)

  assert.equal((await setup([broken, broken]).run()).errorCode, 'bad_format')
  const cut: Reply = { stop_reason: 'max_tokens', content: [{ type: 'text', text: '{"statements":[]}' }] }
  assert.equal((await setup([cut, cut]).run()).errorCode, 'bad_format')
})

test('declined, unavailable and out of time are told apart', async () => {
  assert.equal((await setup([{ stop_reason: 'refusal', content: [] }]).run()).errorCode, 'declined')
  assert.equal((await setup([new Error('529')]).run()).errorCode, 'unavailable')
  assert.equal((await setup([], AbortSignal.abort()).run()).errorCode, 'timeout')
})

test('a database fault is not passed to Claude as a query error', async () => {
  const s = setup([asks('q')])
  s.deps.runQuery = async () => { throw new Error('password authentication failed') }
  await assert.rejects(s.run(), /password authentication/)
})

// --- small parts ------------------------------------------------------------------------------

test('results are cut to the row and size caps, and say so', () => {
  const rows = (n: number, size = 1) => Array.from({ length: n }, () => ['x'.repeat(size)])
  assert.equal(fit(['a'], rows(LIMITS.rowsPerQuery)).truncated, false)
  const long = fit(['a'], rows(LIMITS.rowsPerQuery + 1))
  assert.deepEqual([long.rows.length, long.truncated], [LIMITS.rowsPerQuery, true])
  const wide = fit(['a'], rows(5, 20_000))
  assert.deepEqual([wide.rows.length, wide.truncated], [2, true])
  const huge = fit(['a'], rows(1, 200_000))
  assert.equal(huge.truncated, true)
  assert.ok((huge.rows[0]![0] as string).length <= LIMITS.resultChars + 1)
})

test('the reader login replaces the function’s own, with or without the pooler', () => {
  assert.equal(readerUrl('postgresql://postgres:secret@db.abc.supabase.co:5432/postgres', 'p@ss'), 'postgresql://ai_reader:p%40ss@db.abc.supabase.co:5432/postgres')
  assert.equal(readerUrl('postgresql://postgres.abc:secret@pooler.supabase.com:6543/postgres', 'x'), 'postgresql://ai_reader.abc:x@pooler.supabase.com:6543/postgres')
})

test('only the two models are accepted', () => {
  assert.ok(isModelKey('opus') && isModelKey('sonnet'))
  assert.deepEqual(Object.values(MODELS).map(modelName), ['Opus 5.6', 'Sonnet 5.6'])
  assert.equal(modelName('claude-opus-6'), 'Opus 6')
  assert.equal(modelName('something-else'), 'something-else')
  for (const bad of ['claude-opus-5-6', 'toString', '', null, 1]) assert.equal(isModelKey(bad), false)
})

test('history is included only when there is some', () => {
  const now = new Date('2026-12-23T00:00:00Z')
  assert.doesNotMatch(userMessage('How many?', [], now), /Earlier/)
  assert.match(userMessage('And last year?', [{ question: 'How many?', statements: [fact('13', 1)], sql: ['select 1'] }], now), /Earlier[\s\S]*"13"[\s\S]*And last year\?$/)
})
