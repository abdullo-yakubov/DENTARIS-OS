/*
 * The Tabassum mark on a 64x64 grid: one closed outline shaped like a smile (a bowl whose top edge dips in the middle).
 * DIAGONAL_PATH is the tooth that hangs from the top edge. Keep favicon.svg in step with MARK_PATH.
 */
export const MARK_PATH =
  'M8 21Q8 17 12.5 18.5Q32 36 51.5 18.5Q56 17 56 21C56 37 46 48 32 48C18 48 8 37 8 21Z'

/** The tooth inside the smile, drawn as a light highlight over the mark. */
export const DIAGONAL_PATH = 'M26.5 27Q32 29.5 37.5 27L36.5 34Q32 37 27.5 34Z'
