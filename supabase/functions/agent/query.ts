// Runs one SELECT as ai_reader. What it may read is decided by that login's grants
// (see the ai_reader migration), not by anything in this file.

import postgres from 'postgres'
import { LIMITS } from './limits.ts'

export interface QueryResult {
  columns: string[]
  /** Array of arrays, because two columns can share a name. */
  rows: unknown[][]
  truncated: boolean
}

/** Postgres refused or failed the query. The message is safe to show, and helps Claude correct it. */
export class QueryError extends Error {}

/** ai_reader's connection string: the function's own, with the login swapped. */
export function readerUrl(databaseUrl: string, password: string) {
  const url = new URL(databaseUrl)
  // Through the pooler the user is "postgres.<project ref>"; keep that suffix.
  url.username = decodeURIComponent(url.username).replace(/^[^.]+/, 'ai_reader')
  url.password = encodeURIComponent(password)
  return url.toString()
}

export function openReader(url: string) {
  const asText = { serialize: String, parse: (value: string) => value }
  return postgres(url, {
    max: 1,
    ssl: 'prefer',
    prepare: false, // the pooler shares connections between clients
    fetch_types: false,
    connect_timeout: 10,
    onnotice: () => {},
    types: {
      // Dates stay exactly as Postgres prints them
      date: { to: 25, from: [1082, 1114, 1184], ...asText },
      // count(*) is a bigint. Show it as a number unless JavaScript would round it.
      bigint: { to: 20, from: [20], serialize: String, parse: (v: string) => (Number.isSafeInteger(Number(v)) ? Number(v) : v) },
    },
  })
}

export type Reader = ReturnType<typeof openReader>

const ROLLBACK = Symbol('rollback')

export async function runQuery(reader: Reader, sql: string): Promise<QueryResult> {
  // A friendlier error than Postgres would give. The login is what enforces read-only access.
  if (!/^(\s|--[^\n]*(\n|$)|\/\*[\s\S]*?\*\/|\()*(select|with)\b/i.test(sql)) {
    throw new QueryError('Only a single SELECT (or WITH … SELECT) can run.')
  }

  let result: QueryResult | undefined
  try {
    await reader.begin('read only', async (tx) => {
      // An earlier query may have changed the session's own settings
      await tx.unsafe(`set local statement_timeout = ${LIMITS.queryTimeoutMs}`)
      await tx.unsafe('set local search_path = public')
      // The extended protocol accepts one statement only, and the cursor stops reading after the cap
      const query = tx.unsafe(sql, [], { simple: false }).values()
      result = { columns: [], rows: [], truncated: false }
      for await (const batch of query.cursor(LIMITS.rowsPerQuery + 1)) {
        const { columns } = batch as unknown as { columns: { name: string }[] }
        result = fit(columns.map((c) => c.name), batch)
        break
      }
      throw ROLLBACK // nothing a query does is ever kept
    })
  } catch (err) {
    if (err !== ROLLBACK) {
      if (err instanceof postgres.PostgresError) throw new QueryError(err.message)
      throw err
    }
  }
  return result!
}

/** Cuts a result down to the row and size caps, and says whether anything was left out. */
export function fit(columns: string[], rows: unknown[][]): QueryResult {
  const kept: unknown[][] = []
  let size = 0
  let truncated = rows.length > LIMITS.rowsPerQuery
  for (const row of rows.slice(0, LIMITS.rowsPerQuery)) {
    const length = JSON.stringify(row).length
    if (size + length > LIMITS.resultChars) {
      truncated = true
      if (kept.length === 0) kept.push(row.map((cell) => shorten(cell, Math.floor(LIMITS.resultChars / row.length))))
      break
    }
    kept.push([...row])
    size += length
  }
  return { columns, rows: kept, truncated }
}

function shorten(cell: unknown, max: number) {
  const text = typeof cell === 'string' ? cell : (JSON.stringify(cell) ?? '')
  return text.length > max ? `${text.slice(0, max)}…` : cell
}
