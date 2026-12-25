import { diffDays } from '../schedule/time'

/** Same limits the server uses when it ranks candidates for a freed slot. */
export const WINDOW_CLOSING_DAYS = 3
export const LONG_WAIT_DAYS = 14

export type WaitFlag = 'ended' | 'closing' | 'long'

/** Facts worth a second look. They do not change the order of the list. `today` is the clinic's date key. */
export function waitFlags(item: { preferredTo: string | null; createdAt: string }, today: string, now: number): WaitFlag[] {
  const flags: WaitFlag[] = []
  if (item.preferredTo) {
    const left = diffDays(item.preferredTo, today)
    if (left < 0) flags.push('ended')
    else if (left <= WINDOW_CLOSING_DAYS) flags.push('closing')
  }
  if (now - Date.parse(item.createdAt) >= LONG_WAIT_DAYS * 86_400_000) flags.push('long')
  return flags
}
