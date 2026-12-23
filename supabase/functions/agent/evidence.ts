// The shape of an answer, and the check that every fact in it is backed by a query.

export type StatementKind = 'fact' | 'assumption' | 'limitation'

export interface Statement {
  kind: StatementKind
  text: string
  /** Numbers of the queries that support a fact. Always empty for the other kinds. */
  queries: number[]
}

/** Sent to Claude as the required format of its final answer. */
export const ANSWER_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['statements'],
  properties: {
    statements: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['kind', 'text', 'queries'],
        properties: {
          kind: { type: 'string', enum: ['fact', 'assumption', 'limitation'] },
          text: { type: 'string' },
          queries: { type: 'array', items: { type: 'integer' } },
        },
      },
    },
  },
} as const

const KINDS: StatementKind[] = ['fact', 'assumption', 'limitation']

export function parseAnswer(json: string): Statement[] | null {
  let value: unknown
  try {
    value = JSON.parse(json)
  } catch {
    return null
  }
  const list = (value as { statements?: unknown } | null)?.statements
  if (!Array.isArray(list)) return null
  const statements: Statement[] = []
  for (const s of list) {
    if (!s || !KINDS.includes(s.kind) || typeof s.text !== 'string' || !s.text.trim()) return null
    if (!Array.isArray(s.queries) || !s.queries.every(Number.isInteger)) return null
    statements.push({ kind: s.kind, text: s.text.trim(), queries: s.kind === 'fact' ? [...new Set<number>(s.queries)] : [] })
  }
  return statements
}

/**
 * Returns what is wrong with the answer's evidence, or null when every fact names at least
 * one query and every query it names ran successfully for this question.
 *
 * This proves the query ran and returned those rows. It can't prove that it was the right
 * query to run, which is why the purpose and SQL are shown to the admin.
 */
export function evidenceProblem(statements: Statement[], succeeded: ReadonlySet<number>): string | null {
  if (statements.length === 0) return 'The answer has no statements.'
  const problems: string[] = []
  statements.forEach((s, i) => {
    if (s.kind !== 'fact') return
    if (s.queries.length === 0) problems.push(`Statement ${i + 1} is a fact but names no query.`)
    for (const q of s.queries) {
      if (!succeeded.has(q)) problems.push(`Statement ${i + 1} names query ${q}, which did not run successfully.`)
    }
  })
  return problems.length ? problems.join(' ') : null
}
