import { describe, expect, it } from 'vitest'
import { createCallQueue } from './callQueue'

describe('createCallQueue', () => {
  it('plays in order, without overlap and without repeats', async () => {
    const log: string[] = []
    const queue = createCallQueue(async (item: string) => {
      log.push(`start ${item}`)
      await new Promise((r) => setTimeout(r, 1))
      log.push(`end ${item}`)
    })
    queue.skip('old')
    expect(queue.add('old', 'old')).toBe(false)
    expect(queue.add('1', 'a')).toBe(true)
    expect(queue.add('2', 'b')).toBe(true)
    expect(queue.add('1', 'a')).toBe(false)
    await queue.idle()
    expect(log).toEqual(['start a', 'end a', 'start b', 'end b'])
  })
  it('goes on after a failure', async () => {
    const played: string[] = []
    const queue = createCallQueue((item: string) => {
      if (item === 'bad') return Promise.reject(new Error('no audio'))
      played.push(item)
      return Promise.resolve()
    })
    queue.add('1', 'bad')
    queue.add('2', 'good')
    await queue.idle()
    expect(played).toEqual(['good'])
  })
})
