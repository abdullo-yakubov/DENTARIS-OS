/*
 * The NOBA mark on a 64x64 grid: one closed outline that reads as the letter N.
 * Each stem ends in a canine point (Arabic "nab"), one down and one up, and the outline maps onto itself
 * under a 180 degree turn about (32,32). Keep favicon.svg in step with MARK_PATH.
 */
export const MARK_PATH =
  'M12 15C12 11 14 9 17.5 9C19.5 9 21 9.8 22.4 11.6L41 36V20C41 17 43.8 11.5 45.2 9.4Q46.5 7.6 47.8 9.4C49.2 11.5 52 17 52 20V49C52 53 50 55 46.5 55C44.5 55 43 54.2 41.6 52.4L23 28V44C23 47 20.2 52.5 18.8 54.6Q17.5 56.4 16.2 54.6C14.8 52.5 12 47 12 44Z'

/** The diagonal of the N, shaded so that it passes under the two stems. */
export const DIAGONAL_PATH = 'M22.4 11.6 41 36 41.6 52.4 23 28Z'
