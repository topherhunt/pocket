// Gathers what the last bake of each v18 sector mended near its borders, for every sector's next bake to start from: node scripts/v18-share.mjs. Leaves node_modules/.cache/v18/s<N>-asks.bin, and tells which sectors' borders are still unlike a neighbour's, and so are to be baked again.
import { HALF, SECTORS } from '../src/v16/world.js'
import { dress } from '../src/v18/field.js'
import { distances } from '../src/v18/grid.js'
import { RES, OUT } from '../src/v18/relief.js'
import { solved } from './v18-solve.mjs'
import { last } from './v18-kept.mjs'
import { SHARES, FULL, left, keepAsks } from './v18-asks.mjs'

const REACH = 12, SEEN = 6 // how far (m) past its own ground a sector's mends are taken, and how near the border unlike walls are seen
const UNLIKE = 0.1, FEW = 20 // the share of its push by which a wall is unlike its neighbour's copy, and how many such cells leave a border as it is
const W = Math.round((2 * HALF) / RES), all = SHARES.map(() => new Uint8Array(W * W).fill(FULL)), ids = [...Array(SECTORS).keys()], within = (d, m) => d <= (m / RES) ** 2

/** Sector s's grid: its cells on the island, how far each is from its own ground and from any other's. */
function grid(G, world, s) {
  const mine = new Uint8Array(G.n), other = new Uint8Array(G.n), i0 = Math.round((G.x0 + HALF) / RES), j0 = Math.round((G.z0 + HALF) / RES)
  for (let k = 0; k < G.n; k++) { const o = world.sectorAt(G.x0 + (k % G.w) * RES, G.z0 + Math.floor(k / G.w) * RES); mine[k] = o === s ? 1 : 0; other[k] = o !== s && o >= 0 && o < SECTORS ? 1 : 0 }
  return { at: (k) => (j0 + Math.floor(k / G.w)) * W + i0 + (k % G.w), own: distances(mine, G.w, G.h).d, off: distances(other, G.w, G.h).d }
}

const kept = []
for (const s of ids) {
  const J = await solved(1, [s]), { G } = J, D = dress(J), S = last(`s${s}-mesh`), g = grid(G, J.world, s), v = new Uint8Array(SHARES.length)
  if (!J.stitched) throw new Error('v18 share: the sectors are not stitched')
  if (!S || S.walls.length !== D.walls.length || S.over.length !== G.n) throw new Error(`v18 share: s${s} has no mesh of the ground as it is now`)
  const at = [], is = SHARES.map(() => []), cells = []
  for (let k = 0; k < G.n; k++) {
    if (G.room[k] === OUT || !(within(g.off[k], REACH) || !within(g.own[k], 0))) continue
    const p = g.at(k)
    cells.push(k, p)
    if (!within(g.own[k], REACH)) continue
    left(D, S, k, v)
    v.forEach((f, i) => { all[i][p] = Math.min(all[i][p], f) })
    if (within(g.own[k], SEEN) && within(g.off[k], SEEN)) { at.push(p); v.forEach((f, i) => is[i].push(f)) }
  }
  kept.push({ s, cells: Int32Array.from(cells), at, is })
}
const again = []
for (const { s, cells, at, is } of kept) {
  const on = []
  for (let c = 0; c < cells.length; c += 2) if (all.some((a) => a[cells[c + 1]] < FULL)) on.push(c)
  keepAsks(s, { at: Int32Array.from(on, (c) => cells[c]), ...Object.fromEntries(SHARES.map((n, i) => [n, Uint8Array.from(on, (c) => all[i][cells[c + 1]])])) })
  const unlike = at.filter((p, q) => is.some((l, i) => l[q] - all[i][p] > UNLIKE * FULL)), n = unlike.length, p = unlike[n >> 1]
  console.log(`s${s}: ${on.length} cells mended near its borders, ${n} of them unlike a neighbour's${n ? `, as at ${(-HALF + (p % W) * RES).toFixed(0)}, ${(-HALF + Math.floor(p / W) * RES).toFixed(0)}` : ''}`)
  if (n > FEW) again.push(s)
}
console.log(again.length ? `to bake again: ${again.join(' ')}` : 'every border is alike')
