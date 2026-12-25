// The story of the patient animation as data: a moment in time gives the stage and what the tooth looks like.
// Pure module: no React, no three.js. Clinical content is UNVALIDATED until a dentist signs it off.

export const STAGE_IDS = ['healthy', 'plaque', 'tartar', 'whiteSpot', 'darkSpot', 'dentin', 'pulp', 'loss', 'prevention'] as const
export type StageId = (typeof STAGE_IDS)[number]

export interface Visuals {
  /** Soft film, 0..1. */
  plaque: number
  yellow: number
  tartar: number
  /** Gum inflammation, 0..1. */
  gum: number
  /** Chalky early spot, 0..1. */
  chalk: number
  /** Size and strength of the discoloured tissue, 0..1. */
  stain: number
  /** Width of the hole, 0..1. */
  cavity: number
  /** Depth of the hole in layers: 0 none, 1 reaches the dentin, 2 reaches the pulp. */
  depth: number
  /** The cut-away, 0 closed, 1 open. */
  reveal: number
  ache: number
  /** 1 the tooth is there, 0 it is gone. */
  presence: number
  brush: number
}
type Key = keyof Visuals

const HEALTHY: Visuals = { plaque: 0, yellow: 0, tartar: 0, gum: 0, chalk: 0, stain: 0, cavity: 0, depth: 0, reveal: 0, ache: 0, presence: 1, brush: 0 }
const from = (base: Visuals, change: Partial<Visuals>): Visuals => ({ ...base, ...change })
const PLAQUE = from(HEALTHY, { plaque: 1, gum: 0.15 })
const TARTAR = from(PLAQUE, { plaque: 0.8, yellow: 1, tartar: 1, gum: 1 })
const WHITE = from(TARTAR, { chalk: 1 })
const DARK = from(WHITE, { chalk: 0.4, stain: 0.5 })
const DENTIN = from(DARK, { chalk: 0, stain: 0.75, cavity: 0.55, depth: 1.4, reveal: 1 })
const PULP = from(DENTIN, { stain: 1, cavity: 0.8, depth: 2.15, ache: 1 })
const LOSS = from(PULP, { cavity: 1, depth: 2.5, reveal: 0, ache: 0, presence: 0 })

export const STAGES: readonly { id: StageId; seconds: number; end: Visuals }[] = [
  { id: 'healthy', seconds: 8, end: HEALTHY },
  { id: 'plaque', seconds: 10, end: PLAQUE },
  { id: 'tartar', seconds: 12, end: TARTAR },
  { id: 'whiteSpot', seconds: 11, end: WHITE },
  { id: 'darkSpot', seconds: 11, end: DARK },
  { id: 'dentin', seconds: 13, end: DENTIN },
  { id: 'pulp', seconds: 13, end: PULP },
  { id: 'loss', seconds: 11, end: LOSS },
  { id: 'prevention', seconds: 18, end: from(HEALTHY, { brush: 1 }) },
]

export const TOTAL = STAGES.reduce((sum, s) => sum + s.seconds, 0)
const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x))
const ease = (a: number, b: number, x: number) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k) }

export const stageStart = (index: number) => STAGES.slice(0, index).reduce((sum, s) => sum + s.seconds, 0)
/** A moment at which the stage has fully arrived: what a still picture of it shows. */
export const restTime = (index: number) => stageStart(index) + STAGES[index]!.seconds * 0.9

export function stageAt(time: number): { index: number; local: number } {
  let start = 0
  const t = clamp(time, 0, TOTAL)
  for (let index = 0; index < STAGES.length; index++) {
    const { seconds } = STAGES[index]!
    if (t < start + seconds || index === STAGES.length - 1) return { index, local: clamp((t - start) / seconds) }
    start += seconds
  }
  return { index: 0, local: 0 }
}

export function visualsAt(time: number): Visuals {
  const { index, local } = stageAt(time), stage = STAGES[index]!
  // A damaged tooth does not heal: the last chapter shows another, healthy tooth that appears from nothing.
  if (stage.id === 'prevention') return { ...HEALTHY, presence: ease(0.08, 0.3, local), brush: ease(0.3, 0.45, local) }
  const before = STAGES[Math.max(0, index - 1)]!.end, k = ease(0, 0.75, local)
  const out = { ...before }
  for (const key of Object.keys(out) as Key[]) out[key] = before[key] + (stage.end[key] - before[key]) * k
  if (stage.id === 'loss') {
    // first the cut closes, then the crown breaks down, only then the tooth is gone
    out.reveal = 1 - ease(0, 0.2, local)
    out.presence = 1 - ease(0.55, 0.85, local)
  }
  if (stage.id === 'dentin') out.reveal = ease(0.1, 0.55, local)
  return out
}
