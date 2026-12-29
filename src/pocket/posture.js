// How a body holds itself: aloft or on the ground (wildlife/renderer.md, Posture). Renderer-free; `body` is a roster form.
import { hash32 } from '../sim/score.js'

export const AIR_EASE = 2.5 // a body rising, landing or falling covers this share of the remaining height a second
export const SWAP_P = 0.3 // the share of fight rounds a creature that both flies and stands spends in its other posture
export const SPELL_S = [30, 120] // a follower that both flies and walks holds each posture this long
export const LIE_S = 3 // a beaten creature lies this long, knocked down, before it gets up
export const STILL_S = 60 // she standing still this long leans such a follower to land, down to a quarter of its wish to fly
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v)

export const flies = (body) => 'fly' in body.clips
/** Never on the ground: a floater, or a flyer whose walk is its fly clip. */
export const flyOnly = (body) => body.plan === 'floater' || (flies(body) && body.clips.walk.src === body.clips.fly.src)
/** Metres above the ground a body of drawn length `sizeM` hovers at in a fight or at her side. */
export const hoverM = (sizeM) => clamp(0.6 * sizeM, 0.8, 2.5)
/** Eases `a.air` toward `want` over `dt` seconds. */
export const easeAir = (a, want, dt) => { a.air += (want - a.air) * Math.min(1, dt * AIR_EASE) }

/** The clip a creature plays for `state`: the state's own, or, where the form has a pool for it, the one `roll` (0..1) falls on. */
export const pickClip = (body, state, roll = Math.random()) => (state in body.pools ? body.pools[state][Math.floor(roll * body.pools[state].length)] : state)
/** Where in a knockdown `clip` a body is `t` seconds after the blow, if it stays down `lieS` seconds before the rest of the clip gets it up. */
export const knockdownAt = (clip, t, lieS) => (t < clip.lies ? t : Math.max(clip.lies, t - lieS))

const idHash = (id) => {
  let h = 0x811c9dc5
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 0x01000193)
  return h
}

/** Which of its idles creature `id` stands in from `since` on: drawn afresh each time it comes to a stand, the same for everyone watching. */
export const idleClip = (body, id, since) => pickClip(body, 'idle', (hash32(idHash(String(id)), Math.round(since * 10)) >>> 0) / 4294967296)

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

/**
 * A follower that both flies and walks, in its spell `k`: whether it is aloft and for how many seconds, seeded on id and k.
 * Its roster `hover` preference leans it one way; she having stood still `stillS` seconds leans it to land.
 */
export function followSpell(body, id, k, stillS) {
  if (typeof body.hover !== 'boolean') throw new Error('followSpell: a flying form with no hover preference')
  const h = idHash(id)
  const wish = (body.hover ? 0.65 : 0.35) * clamp(1 - stillS / STILL_S, 0.25, 1)
  const roll = (hash32(h, k, 0x5f3a) >>> 0) / 4294967296, len = (hash32(h, k, 0x91c7) >>> 0) / 4294967296
  return { aloft: roll < wish, holdS: SPELL_S[0] + (SPELL_S[1] - SPELL_S[0]) * len }
}
