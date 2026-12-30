// What a square of cover (cover.js) is worked out from, cut out of the packs the page holds, small enough to post to the thread that does it (cover-worker.js). Three-free.
import { CoverGround, MASK, NOWHERE } from './cover-ground.js'
import { COVER, Stands, coverSquare, grows } from './cover.js'
import { HALF_WIDTH, RoadLines, VERGE } from './road-lines.js'

const CELL = 4, NEAR = 3 // metres a side of the cells an owner is told for, whose edges are the owners' own; and metres round the square that the ground's maps are cut to

/** The ground the page holds: `packs` each `{ index, land, mask, owns(x, z), floor, light }` as CoverGround takes them, but for its maps, which are `cut(x0, z0, side)`, to `{ data, w, h, x0, z0, res }`, RGBA bytes covering a square of `side` metres; `stands`, a Stands; and `lines`, a RoadLines, or null for no roads. */
export class CoverLand {
  constructor(packs, stands, lines) {
    this.stands = stands
    this.lines = lines
    this.packs = packs.map((p) => {
      const fine = p.index.tiles.filter((t) => t.l === 0), side = fine[0].s
      return { ...p, side, tiles: new Map(fine.map((t) => [`${Math.floor(t.x / side)},${Math.floor(t.z / side)}`, t])) }
    })
  }

  /** The square (i, j) of `kind` as `squareFrom` takes it, or null where none of it can grow. */
  brief(kind, i, j) {
    const { side } = COVER[kind], x = i * side, z = j * side, n = side / CELL, owned = new Map()
    for (let c = 0; c < n * n; c++) { const p = this.packs.findIndex((q) => q.owns(x + ((c % n) + 0.5) * CELL, z + (Math.floor(c / n) + 0.5) * CELL)); if (p >= 0) owned.has(p) ? owned.get(p).push(c) : owned.set(p, [c]) }
    const packs = []
    for (const [p, cells] of owned) {
      const { index, land, mask, floor, light, side: s, tiles } = this.packs[p], t = tiles.get(`${Math.floor((x + side / 2) / s)},${Math.floor((z + side / 2) / s)}`), cut = maskOver(mask, x, z, side)
      if (t && cut?.bytes.subarray(0, cut.w * cut.h).some((b) => b !== NOWHERE && grows(kind, b))) packs.push({ cells, mask: cut, tile: { l: 0, x: t.x, z: t.z, s: t.s, y0: t.y0, y1: t.y1, nv: t.nv, is: t.is, at: 0 }, land: land.slice(t.at, t.at + t.nv * 20 + t.is[2] * 2), floor: floor(x - NEAR, z - NEAR, side + 2 * NEAR), light: light(x - NEAR, z - NEAR, side + 2 * NEAR) })
    }
    return packs.length ? { kind, i, j, packs, stands: this.stands.about(x, z, side), roads: (kind === 'pebble' || kind === 'grass') && this.lines ? this.lines.about(x, z, side, VERGE) : null } : null
  }
}

/** The part of a pack's mask over a square of `side` metres at (x, z), or null where there is none. */
function maskOver({ x0, z0, w, h, bytes }, x, z, side) {
  const from = (v, o) => Math.max(0, Math.floor((v - o) / MASK.res) - 1), to = (v, o, n) => Math.min(n, Math.ceil((v + side - o) / MASK.res) + 2), a = from(x, x0), b = from(z, z0), cw = to(x, x0, w) - a, ch = to(z, z0, h) - b
  if (cw < 2 || ch < 2) return null
  const out = new Uint8Array(4 * cw * ch)
  for (let k = 0; k < 4; k++) for (let r = 0; r < ch; r++) { const o = k * w * h + (b + r) * w + a; out.set(bytes.subarray(o, o + cw), (k * ch + r) * cw) }
  return { x0: x0 + a * MASK.res, z0: z0 + b * MASK.res, w: cw, h: ch, bytes: out }
}

/** A cut of a map read between its texels as the ground shader reads it: (x, z) to its colour there, from 0 to 1. */
const reader = ({ data, w, h, x0, z0, res }) => (x, z) => {
  const u = Math.min(w - 1, Math.max(0, (x - x0) / res)), v = Math.min(h - 1, Math.max(0, (z - z0) / res)), i = Math.floor(u), j = Math.floor(v), fu = i < w - 1 ? u - i : 0, fv = j < h - 1 ? v - j : 0, o = 4 * (j * w + i), r = 4 * w
  return [0, 1, 2].map((k) => ((data[o + k] * (1 - fu) + (fu && data[o + 4 + k] * fu)) * (1 - fv) + (fv && (data[o + r + k] * (1 - fu) + (fu && data[o + r + 4 + k] * fu)) * fv)) / 255)
}

/** CoverGround's `verge` where `lines` run. */
export const vergeOf = (lines) => (x, y, z) => (lines.nearest(x, y, z, VERGE)?.off ?? Infinity) - HALF_WIDTH

/** The coverSquare of a brief; `looks` is its `{ scales, tones, tips }`. */
export function squareFrom({ kind, i, j, packs, stands, roads }, looks) {
  const { side } = COVER[kind], n = side / CELL, lines = roads && new RoadLines(roads)
  const ground = new CoverGround(packs.map(({ cells, mask, tile, land, floor, light }) => {
    const mine = new Set(cells)
    return { index: { tiles: [tile] }, land, mask, floor: reader(floor), light: reader(light), owns: (x, z) => mine.has(Math.floor((z - j * side) / CELL) * n + Math.floor((x - i * side) / CELL)) }
  }), lines ? vergeOf(lines) : undefined)
  return coverSquare(kind, i, j, { ground, stands: new Stands(stands), ...looks })
}
