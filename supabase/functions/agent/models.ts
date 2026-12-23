/** The models an admin can pick. To move to a newer version, change the ID here: the tab's labels follow. */
export const MODELS = {
  opus: 'claude-opus-5-6',
  sonnet: 'claude-sonnet-5-6',
} as const

export type ModelKey = keyof typeof MODELS

/** The name people know a model by: "claude-opus-5-6" is "Opus 5.6". */
export function modelName(id: string) {
  const [, family, version] = /^claude-([a-z]+)-(\d+(?:-\d+)*)$/.exec(id) ?? []
  return family && version ? `${family[0]!.toUpperCase()}${family.slice(1)} ${version.replaceAll('-', '.')}` : id
}

export const isModelKey = (value: unknown): value is ModelKey => typeof value === 'string' && Object.hasOwn(MODELS, value)
