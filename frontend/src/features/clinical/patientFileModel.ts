import { resetCsrf, ApiError } from '@/lib/api'
import type { PatientFile } from '@/lib/types'

export const MAX_MB = 25
export const ACCEPT = 'application/pdf,image/png,image/jpeg,image/webp,.dcm'
export const CATEGORIES = ['XRay', 'Photo', 'Document', 'Lab', 'Other'] as const
export type FileCategory = (typeof CATEGORIES)[number]

export type FileRecord = PatientFile & {
  appointmentId: string | null
  toothFdi: number | null
  category: FileCategory
  takenOn: string | null
  description: string | null
  scanStatus: 'NotScanned' | 'Clean' | 'Infected'
}
export type Visit = { id: string; startsAt: string; status: string }
export type FileDetails = { category: FileCategory; appointmentId: string; tooth: string; takenOn: string; description: string }

export const emptyDetails: FileDetails = { category: 'Other', appointmentId: '', tooth: '', takenOn: '', description: '' }

/** FDI numbering: quadrants 1–4 hold positions 1–8, primary quadrants 5–8 hold positions 1–5. The server checks again. */
export function isFdi(value: string): boolean {
  return /^([1-4][1-8]|[5-8][1-5])$/.test(value)
}

export const toRequest = (d: FileDetails) => ({
  category: d.category,
  appointmentId: d.appointmentId || null,
  toothFdi: d.tooth ? Number(d.tooth) : null,
  takenOn: d.takenOn || null,
  description: d.description.trim() || null,
})

export const hasDetails = (d: FileDetails) => d.category !== 'Other' || !!(d.appointmentId || d.tooth || d.takenOn || d.description.trim())

/** Same raw-body upload as `uploadFile`, over XMLHttpRequest because fetch cannot report upload progress. */
export async function uploadWithProgress(url: string, file: File, onProgress: (fraction: number) => void): Promise<FileRecord> {
  const send = async (): Promise<FileRecord> => {
    const tokenResponse = await fetch('/api/auth/csrf', { credentials: 'same-origin' })
    if (!tokenResponse.ok) throw new ApiError(tokenResponse.status, tokenResponse.statusText)
    const { token } = (await tokenResponse.json()) as { token: string }
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest()
      xhr.open('POST', url)
      xhr.setRequestHeader('Accept', 'application/json')
      xhr.setRequestHeader('Content-Type', 'application/octet-stream')
      xhr.setRequestHeader('X-CSRF-TOKEN', token)
      xhr.setRequestHeader('X-File-Name', encodeURIComponent(file.name))
      xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(e.loaded / e.total) }
      xhr.onerror = () => reject(new TypeError('Network error'))
      xhr.onload = () => {
        let body: unknown = null
        try { body = JSON.parse(xhr.responseText) } catch { /* non-JSON body */ }
        if (xhr.status >= 200 && xhr.status < 300 && body) { resolve(body as FileRecord); return }
        const problem = (body ?? {}) as { title?: string; errors?: Record<string, string[]>; code?: string }
        reject(new ApiError(xhr.status, problem.title ?? xhr.statusText, problem.errors ?? {}, problem.code ?? null))
      }
      xhr.send(file)
    })
  }
  try { return await send() } catch (e) {
    if (!(e instanceof ApiError) || e.code !== 'csrf') throw e
    resetCsrf()
    return send()
  }
}
