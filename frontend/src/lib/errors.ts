import type { TFunction } from 'i18next'
import { ApiError } from './api'

/** Human-readable message for an API failure; never exposes server internals. */
export function errorMessage(e: unknown, t: TFunction): string {
  if (e instanceof ApiError) {
    // `area.reason` from the server is translated by the feature that owns it: `<area>.codes.<reason>`.
    const key = e.code?.replace('.', '.codes.')
    if (key && t(key, { defaultValue: '' })) return t(key)
    if (e.status === 409 && e.title) return e.title
    const known = [401, 403, 404, 409, 429, 500]
    if (known.includes(e.status)) return t(`errors.${e.status}`)
    return e.title
  }
  return t('errors.network')
}

/** Maps server-side validation errors (PascalCase keys) to form field names. */
export function fieldErrors(e: unknown): Record<string, string> {
  if (!(e instanceof ApiError)) return {}
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(e.fieldErrors)) out[k.charAt(0).toLowerCase() + k.slice(1)] = v[0] ?? ''
  return out
}
