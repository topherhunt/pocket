// The movement rule (design/pocket/systems/v5-client.md §B Movement, from 00-requirements.md Movement and water). The only one: the bake's flood (verify.js), the gates, the Player and the AI player all ask hop(). Three-free.
import { MOVE as SCULPT } from './sculpt.js'

// `body` the most a step climbs, `head` the least headroom, falls up to `harmless` free and up to `minor` costing `hurt` hp (of vitals.js MAX_HP 100, rising linearly over the band), water up to `wade` deep walkable.
export const MOVE = { ...SCULPT, harmless: 2.5, minor: 3, wade: 1.0, hurt: [10, 20] }
// The generator keeps no ledge between `safe` and `death`, so the flood's drop limit and the rule's must be one number.
if (SCULPT.safe !== MOVE.minor) throw new Error(`move: sculpt's MOVE.safe ${SCULPT.safe} must equal the rule's minor-fall ceiling ${MOVE.minor}`)

/** Hit points a fall of `m` metres (already cushioned) costs; 0 up to MOVE.harmless. Throws past MOVE.minor, where hop refuses the fall. */
export function fallHurt(m) {
  if (m > MOVE.minor) throw new Error(`fallHurt: a ${m} m fall is refused, not hurt`)
  if (m <= MOVE.harmless) return 0
  const [lo, hi] = MOVE.hurt
  return Math.round(lo + ((hi - lo) * (m - MOVE.harmless)) / (MOVE.minor - MOVE.harmless))
}

const OK = Object.freeze({ ok: true })
const NO = Object.fromEntries(['climb', 'death', 'water', 'slide', 'head'].map((why) => [why, Object.freeze({ ok: false, why })]))
const depthOf = (s) => (s.water === null || s.water === undefined ? 0 : Math.max(0, s.water - s.top))
// Where the body is: on the ground, or on the surface of water deeper than it can wade.
const levelOf = (s) => (depthOf(s) > MOVE.wade ? s.water : s.top)

/**
 * One step from span `from` to the neighbouring span `to`. A span is { top, ceil?, slide?, water? }: ground y, the overhang above it (none: open sky), whether it is too steep to stand on, and the water surface y over it (null or absent: dry). `ctx` is { parasail, swim }, both booleans.
 * Returns { ok: true }, { ok: true, hurt } or { ok: false, why } with why one of climb, head, slide, water, death. Water's depth comes off a fall (5 m onto ground under 2 m of water falls 3 m). The returned objects other than hurt are shared and frozen.
 */
export function hop(from, to, ctx) {
  if (typeof ctx.parasail !== 'boolean' || typeof ctx.swim !== 'boolean') throw new Error('hop: ctx needs boolean parasail and swim')
  if (to.slide) return NO.slide
  const a = levelOf(from), b = levelOf(to)
  if (b - a > MOVE.body) return NO.climb
  const ca = from.ceil === undefined ? Infinity : from.ceil, cb = to.ceil === undefined ? Infinity : to.ceil
  if (Math.min(ca, cb) - Math.max(a, b) < MOVE.head) return NO.head
  if (depthOf(to) > MOVE.wade && !ctx.swim) return NO.water
  const fall = a - (to.top + depthOf(to))
  if (ctx.parasail || fall <= MOVE.harmless) return OK
  if (fall > MOVE.minor) return NO.death
  return { ok: true, hurt: fallHurt(fall) }
}
