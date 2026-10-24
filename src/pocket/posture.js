// How a body holds itself: aloft or on the ground (wildlife/renderer.md, Posture). Renderer-free; `body` is a roster form.
import { hash32 } from '../sim/score.js'

export const AIR_EASE = 2.5 // a body rising, landing or falling covers this share of the remaining height a second
export const SWAP_P = 0.3 // the share of fight rounds a creature that both flies and stands spends in its other posture
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v)

export const flies = (body) => 'fly' in body.clips
/** Never on the ground: a floater, or a flyer whose walk is its fly clip. */
export const flyOnly = (body) => body.plan === 'floater' || (flies(body) && body.clips.walk.src === 'fly')
/** Metres above the ground a body of drawn length `sizeM` hovers at in a fight or at her side. */
export const hoverM = (sizeM) => clamp(0.6 * sizeM, 0.8, 2.5)
/** Eases `a.air` toward `want` over `dt` seconds. */
export const easeAir = (a, want, dt) => { a.air += (want - a.air) * Math.min(1, dt * AIR_EASE) }

const idHash = (id) => {
  let h = 0x811c9dc5
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 0x01000193)
  return h
}

/**
 * Whether creature `id` is aloft through fight round `round`: a fly-only body always is, a body that cannot fly never is,
 * and one that does both holds its roster `hover` preference, swapped in a seeded SWAP_P of rounds, and lands while `asleep`.
 * Seeded on id and round alone, so every client of a shared fight draws the same.
 */
export function aloftInRound(body, id, round, asleep) {
  if (flyOnly(body)) return true
  if (!flies(body) || asleep) return false
  if (typeof body.hover !== 'boolean') throw new Error('aloftInRound: a flying form with no hover preference')
  const swap = (hash32(idHash(id), round) >>> 0) / 4294967296 < SWAP_P
  return body.hover !== swap
}
