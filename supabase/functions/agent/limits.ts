/** Technical caps, so one question can't loop or time out. They don't limit how many questions are asked. */
export const LIMITS = {
  queriesPerQuestion: 8,
  rowsPerQuery: 100,
  /** Characters of one query's result kept for Claude and the evidence. A report section can hold 20,000. */
  resultChars: 60_000,
  queryTimeoutMs: 5_000,
  questionChars: 2_000,
  /** The free plan stops a function at 150 seconds. */
  questionMs: 120_000,
} as const
