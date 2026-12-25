/** Plays announcements one after another and never the same one twice. */
export interface CallQueue<T> {
  /** False when this key was already queued or marked as seen. */
  add: (key: string, item: T) => boolean
  /** Remembers a key without playing it. */
  skip: (key: string) => void
  /** Resolves when nothing is playing or waiting. */
  idle: () => Promise<void>
  /** Drops what has not started yet. */
  clear: () => void
}

export function createCallQueue<T>(play: (item: T) => Promise<void>): CallQueue<T> {
  const seen = new Set<string>()
  const pending: T[] = []
  let running: Promise<void> | null = null

  const drain = async () => {
    // start on the next tick, so `running` is set before the first item can finish
    await Promise.resolve()
    while (pending.length > 0) {
      try { await play(pending.shift()!) } catch { /* a failed announcement must not block the next one */ }
    }
    running = null
  }

  return {
    add(key, item) {
      if (seen.has(key)) return false
      seen.add(key)
      pending.push(item)
      running ??= drain()
      return true
    },
    skip(key) { seen.add(key) },
    idle: () => running ?? Promise.resolve(),
    clear() { pending.length = 0 },
  }
}
