import { BLANK } from './types'

/** One pass, like the server: inserted sample values are never expanded again; unknown names stay blank. */
export function fillPreview(body: string, values: Record<string, string>): string {
  return body.replace(/\{\{([^{}]*)\}\}/g, (_, key: string) => (Object.hasOwn(values, key.trim()) ? values[key.trim()]! : BLANK))
}

export function unknownPlaceholders(body: string, known: string[]): string[] {
  const used = [...body.matchAll(/\{\{([^{}]*)\}\}/g)].map((m) => m[1]!.trim())
  return [...new Set(used.filter((key) => !known.includes(key)))]
}
