export interface Segment { text: string; changed: boolean }
export interface Diff { original: Segment[]; draft: Segment[] }

/** Above this many cell comparisons the two texts are shown as fully changed instead of freezing the page. */
const MAX_CELLS = 4_000_000

/** Words and the whitespace between them, so joining the tokens gives the text back unchanged. */
const tokenize = (text: string) => text.match(/\s+|[^\s]+/g) ?? []

function push(segments: Segment[], text: string, changed: boolean) {
  const last = segments.at(-1)
  if (last && last.changed === changed) last.text += text
  else segments.push({ text, changed })
}

/** Word-level difference (longest common subsequence): what disappears from the original and what is new in the draft. */
export function diffWords(before: string, after: string): Diff {
  const a = tokenize(before)
  const b = tokenize(after)
  const original: Segment[] = []
  const draft: Segment[] = []
  if (a.length * b.length > MAX_CELLS) {
    if (before) original.push({ text: before, changed: true })
    if (after) draft.push({ text: after, changed: true })
    return { original, draft }
  }

  const width = b.length + 1
  const lengths = new Uint16Array((a.length + 1) * width)
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      lengths[i * width + j] = a[i] === b[j]
        ? lengths[(i + 1) * width + j + 1]! + 1
        : Math.max(lengths[(i + 1) * width + j]!, lengths[i * width + j + 1]!)
    }
  }

  let i = 0
  let j = 0
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      push(original, a[i]!, false)
      push(draft, b[j]!, false)
      i++
      j++
    } else if (j >= b.length || (i < a.length && lengths[(i + 1) * width + j]! >= lengths[i * width + j + 1]!)) {
      push(original, a[i]!, true)
      i++
    } else {
      push(draft, b[j]!, true)
      j++
    }
  }
  return { original, draft }
}
