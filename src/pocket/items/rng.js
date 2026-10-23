// Seeded draws for the item systems: every roll is a pure function of integers, so every client rolls the same.

import { mulberry32 } from '../../sim/mathx.js'

/** A generator seeded from any integers (seed, a site's key, a day, a salt). */
export function rand(...k) {
  let h = 0x811c9dc5
  for (const v of k) {
    if (!Number.isInteger(v)) throw new Error(`items rand: seeds are integers, got ${v}`)
    h = Math.imul(h ^ v, 0x01000193) ^ (h >>> 13)
  }
  return mulberry32(h >>> 0)
}

/** An integer for a string, so ids can seed rolls. */
export function strKey(s) {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193)
  return h | 0
}

/** One entry of `table` ([[value, weight], ...]) by weight, for r in [0, 1). */
export function pickWeighted(table, r) {
  const total = table.reduce((s, [, w]) => s + w, 0)
  if (!(total > 0)) throw new Error('pickWeighted: empty table')
  let x = r * total
  for (const [v, w] of table) if ((x -= w) < 0) return v
  return table.at(-1)[0]
}

export const intIn = (r, [lo, hi]) => lo + Math.floor(r * (hi - lo + 1))
