/** How long an entry has been in the queue: whole days, or whole hours during the first day. */
export function queueAge(createdAt: string, now: number): { unit: 'days' | 'hours'; n: number } {
  const hours = Math.max(0, Math.floor((now - Date.parse(createdAt)) / 3_600_000))
  return hours >= 24 ? { unit: 'days', n: Math.floor(hours / 24) } : { unit: 'hours', n: hours }
}
