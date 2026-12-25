import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ApiError, post, resetCsrf } from './api'

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
const calls: string[] = []
let answers: Response[] = []

beforeEach(() => {
  calls.length = 0
  resetCsrf()
  vi.stubGlobal('fetch', (url: string) => {
    if (url === '/api/auth/csrf') return Promise.resolve(json(200, { token: 't' }))
    calls.push(url)
    return Promise.resolve(answers.shift()!)
  })
})
afterEach(() => vi.unstubAllGlobals())

it('repeats a write once when only the anti-forgery token was refused', async () => {
  answers = [json(400, { title: 'csrf', code: 'csrf' }), json(200, { id: 1 })]
  await expect(post('/api/x')).resolves.toEqual({ id: 1 })
  expect(calls).toHaveLength(2)
})

it('never repeats a write that the handler rejected', async () => {
  answers = [json(400, { title: 'Validation failed.', errors: { Name: ['Required.'] } })]
  await expect(post('/api/x')).rejects.toMatchObject({ status: 400, fieldErrors: { Name: ['Required.'] } })
  expect(calls).toHaveLength(1)
})

it('exposes the machine-readable reason of a conflict', async () => {
  answers = [json(409, { title: 'Taken.', code: 'booking.slot_taken' })]
  const error = await post('/api/x').catch((e: unknown) => e)
  expect(error).toBeInstanceOf(ApiError)
  expect((error as ApiError).code).toBe('booking.slot_taken')
})
