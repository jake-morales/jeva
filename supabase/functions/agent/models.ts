/** The models an admin can pick. To move to a newer version, change the ID here. */
export const MODELS = {
  opus: 'claude-opus-5-6',
  sonnet: 'claude-sonnet-5-6',
} as const

export type ModelKey = keyof typeof MODELS

export const isModelKey = (value: unknown): value is ModelKey => typeof value === 'string' && Object.hasOwn(MODELS, value)
