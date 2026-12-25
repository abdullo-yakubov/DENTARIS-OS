/** How much of a visit fits into its grid card. Heights are CSS pixels; a text line is 16 px. */
export type CardLayout = 'line' | 'two' | 'full'

export const CARD_MIN_PX = 26
/** Border (2) + padding (8) + two lines. */
export const TWO_LINES_PX = 44
/** Time, name, reason, status chip and one note line, with border and padding. */
export const FULL_PX = 96

export const cardHeight = (durationMinutes: number, pxPerMinute: number) => Math.max(durationMinutes * pxPerMinute - 2, CARD_MIN_PX)

export const cardLayout = (heightPx: number): CardLayout => (heightPx >= FULL_PX ? 'full' : heightPx >= TWO_LINES_PX ? 'two' : 'line')
