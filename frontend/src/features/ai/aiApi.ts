import { ApiError, resetCsrf } from '@/lib/api'

export type AiTask = 'summarize' | 'rephrase' | 'structure'
export interface AiStatus { enabled: boolean; provider: string | null; model: string | null }
export interface AiDraft { draft: string; provider: string; model: string; isDraft: boolean; notice: string }

async function send(body: string, signal: AbortSignal): Promise<Response> {
  const token = await fetch('/api/auth/csrf', { credentials: 'same-origin', signal })
  const { token: csrf } = (await token.json()) as { token: string }
  return fetch('/api/ai/assist', {
    method: 'POST', credentials: 'same-origin', signal,
    headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'X-CSRF-TOKEN': csrf },
    body,
  })
}

/** Like `post` from the API client, but abortable: a local model can take long and the person must be able to stop it. */
export async function requestDraft(task: AiTask, text: string, signal: AbortSignal): Promise<AiDraft> {
  const r = await send(JSON.stringify({ task, text }), signal)
  if (!r.ok) {
    const problem = (await r.json().catch(() => ({}))) as { title?: string; code?: string }
    if (problem.code === 'csrf') resetCsrf()
    throw new ApiError(r.status, problem.title ?? r.statusText, {}, problem.code ?? null)
  }
  return (await r.json()) as AiDraft
}

export type AiFailure = 'timeout' | 'cancelled' | 'unavailable' | 'disabled' | 'input' | 'busy' | 'forbidden' | 'failed'

export function failureOf(error: unknown, timedOut: boolean): AiFailure {
  if (timedOut) return 'timeout'
  if ((error as { name?: unknown } | null)?.name === 'AbortError') return 'cancelled'
  if (!(error instanceof ApiError)) return 'failed'
  const byStatus: Partial<Record<number, AiFailure>> = { 400: 'input', 403: 'forbidden', 404: 'disabled', 429: 'busy', 503: 'unavailable' }
  return byStatus[error.status] ?? 'failed'
}
