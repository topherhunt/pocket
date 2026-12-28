// The mends that neighbouring v19 bakes share, so both draw one rock along their border (design/pocket/23-terrain-v17.md, The seams): what share of its push each wall near a border has left, and which cells keep the plan's floors alone.
import { F } from '../src/v19/field.js'
import { PATCH } from './v19-solve.mjs'
import { recall, keep } from './v19-kept.mjs'

const AMENDS = new URL('../src/v19/amends.js', import.meta.url).href // a share is of a cell's wall, whatever the wall is, so a place put right elsewhere leaves it good
const MADE = [...PATCH.filter((f) => f !== AMENDS), new URL('../src/v19/field.js', import.meta.url).href, `!${AMENDS}`], CONTOUR = [9, 10, 11, 12, 13], ROUGH = 14 // the floats of a wall record (field.js) a mend presses
export const FULL = 255 // a wall as it was dressed
export const SHARES = ['overRough', 'overPush', 'underRough', 'underPush', 'floor'] // floor: 0 on the cells that keep the plan's floors alone

export const asksOf = (s) => recall(`s${s}-asks`, MADE, ['1'])
export const keepAsks = (s, asks) => keep(`s${s}-asks`, MADE, ['1'], asks)

/** What a bake's mends left of the walls at cell k, as SHARES. D: the ground as dressed; S: its walls, over and under once mended. */
export function left(D, S, k, out) {
  const at = (o, i) => {
    out[i] = out[i + 1] = FULL
    if (o < 0) return
    const p = o * F, part = (t) => (D.walls[p + t] ? Math.round((FULL * S.walls[p + t]) / D.walls[p + t]) : FULL)
    out[i] = part(ROUGH); out[i + 1] = part(CONTOUR.reduce((a, b) => (Math.abs(D.walls[p + b]) > Math.abs(D.walls[p + a]) ? b : a)))
  }
  const bare = (D.over[k] >= 0 || D.under[k] >= 0 || D.step[k] >= 0) && S.over[k] < 0 && S.under[k] < 0 && S.step[k] < 0
  at(bare ? -1 : D.over[k], 0); at(bare ? -1 : D.under[k], 2); out[4] = bare ? 0 : FULL
  return out
}

/** Mends dressed ground as its neighbours' bakes and its own last one did near its borders. asks: { at: cells, and SHARES of each }. */
export function ask(D, asks) {
  asks.at.forEach((k, q) => {
    if (!asks.floor[q]) { D.over[k] = D.under[k] = D.step[k] = -1; return }
    for (const [o, rough, push] of [[D.over[k], asks.overRough[q], asks.overPush[q]], [D.under[k], asks.underRough[q], asks.underPush[q]]]) if (o >= 0) { D.walls[o * F + ROUGH] *= rough / FULL; for (const t of CONTOUR) D.walls[o * F + t] *= push / FULL }
  })
}
