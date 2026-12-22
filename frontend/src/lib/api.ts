/** Thin fetch client: cookie session + CSRF header for state-changing calls. Business rules stay on the server. */
export class ApiError extends Error {
  status: number
  title: string
  fieldErrors: Record<string, string[]>
  constructor(status: number, title: string, fieldErrors: Record<string, string[]> = {}) {
    super(title)
    this.status = status
    this.title = title
    this.fieldErrors = fieldErrors
  }
}

let csrfToken: string | null = null
let unauthorizedHandler: (() => void) | null = null
export const onUnauthorized = (fn: () => void) => { unauthorizedHandler = fn }
export const resetCsrf = () => { csrfToken = null }

async function ensureCsrf(): Promise<string> {
  if (csrfToken) return csrfToken
  const r = await fetch('/api/auth/csrf', { credentials: 'same-origin' })
  csrfToken = ((await r.json()) as { token: string }).token
  return csrfToken
}

async function toError(r: Response): Promise<ApiError> {
  let title = r.statusText || 'Error'
  let errors: Record<string, string[]> = {}
  try {
    const body = (await r.json()) as { title?: string; errors?: Record<string, string[]> }
    title = body.title ?? title
    errors = body.errors ?? {}
  } catch { /* non-JSON body */ }
  return new ApiError(r.status, title, errors)
}

export async function api<T = void>(method: string, url: string, body?: unknown, retried = false): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  if (method !== 'GET') headers['X-CSRF-TOKEN'] = await ensureCsrf()
  const r = await fetch(url, { method, headers, credentials: 'same-origin', body: body === undefined ? undefined : JSON.stringify(body) })
  if (r.status === 401 && !url.startsWith('/api/auth/login')) { unauthorizedHandler?.() }
  if (r.status === 400 && method !== 'GET' && !retried && csrfToken) {
    // The anti-forgery token is bound to the session: refresh once after login/logout.
    resetCsrf()
    const again = await api<T>(method, url, body, true).catch((e: unknown) => e)
    if (again instanceof ApiError) throw again
    return again as T
  }
  if (!r.ok) throw await toError(r)
  if (r.status === 204 || r.headers.get('content-length') === '0') return undefined as T
  return (await r.json()) as T
}

export const get = <T>(url: string) => api<T>('GET', url)
export const post = <T = void>(url: string, body?: unknown) => api<T>('POST', url, body ?? {})
export const put = <T = void>(url: string, body?: unknown) => api<T>('PUT', url, body ?? {})

/** Raw-body upload (file as the request body, name in X-File-Name). The server detects the real type from the bytes. */
export async function uploadFile<T>(url: string, file: File): Promise<T> {
  const r = await fetch(url, {
    method: 'POST', credentials: 'same-origin',
    headers: { Accept: 'application/json', 'Content-Type': 'application/octet-stream', 'X-CSRF-TOKEN': await ensureCsrf(), 'X-File-Name': encodeURIComponent(file.name) },
    body: file,
  })
  if (r.status === 401) unauthorizedHandler?.()
  if (!r.ok) throw await toError(r)
  return (await r.json()) as T
}

/** Downloads a protected file through the authenticated session and saves it; no URL with a token is ever exposed. */
export async function downloadFile(url: string, fileName: string): Promise<void> {
  const r = await fetch(url, { credentials: 'same-origin' })
  if (r.status === 401) unauthorizedHandler?.()
  if (!r.ok) throw await toError(r)
  const href = URL.createObjectURL(await r.blob())
  const a = document.createElement('a')
  a.href = href; a.download = fileName; a.click()
  setTimeout(() => URL.revokeObjectURL(href), 10_000)
}
