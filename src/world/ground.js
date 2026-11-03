// SpanWalk: the ground Player walks on in the v5 game (design/pocket/systems/v5-client.md §B Ground). CaveWalk's contract (src/v2/caves/walk.js) read off decoded .walk tiles instead of a field: floors stack, so every question is asked from a height, and a column is the whole metre nearest (x, z).
//
// A column's spans are at least MOVE.head apart (verify.spans drops anything tighter), so at most one top lies within MOVE.body of any foot height. That makes "the span she stands on" unambiguous for heightAt/spanAt, and it is why Player can keep standY as a plain height.
//
// A tile that is not resident throws: the streamer keeps the tiles round her loaded, and a tile the package leaves out is added as emptyWalkTile. A column with no span is a wall to anything asked from a height (WALL over her) and -WALL to a topmost query.
//
// Flora trunks are discs with no height, so they bar every floor of their column.

import { COLUMNS, NONE, TILE, tileName } from './format.js'
import { MOVE } from '../v5/move.js'

const WALL = 1000
const EPS = 1e-3
const OBIN = 4
const SPAN_IDS = 1e7 // span ids are tile serial * SPAN_IDS + index; a tile holds under 64 * 64 * 255 spans
const RADIUS = 0.3 // her shoulder, as v2/walk.js WALK.radius
const TRUNK_PAD = 0.15
const RING = Array.from({ length: 8 }, (_, k) => [Math.cos((k * Math.PI) / 4), Math.sin((k * Math.PI) / 4)])

const tileKey = (i, j) => {
  if (!(Math.abs(i) < 4096 && Math.abs(j) < 4096)) throw new Error(`SpanWalk: tile ${i}, ${j} is outside +-4096`)
  return (i + 4096) * 8192 + (j + 4096)
}
const binKey = (bx, bz) => (bx + (1 << 20)) * (1 << 21) + (bz + (1 << 20))

/** A tile with no floor anywhere: the sea beyond the island, as the package leaves it out. */
export function emptyWalkTile(i, j) {
  return {
    i, j, start: new Uint32Array(COLUMNS + 1), top: new Float32Array(0), ceil: new Float32Array(0), slide: new Uint8Array(0),
    kind: new Uint8Array(COLUMNS), flags: new Uint8Array(COLUMNS), region: new Uint8Array(COLUMNS).fill(NONE), water: new Uint8Array(COLUMNS).fill(NONE), waters: [], hops: [],
  }
}

/**
 * A decoded .walk tile built from fn(X, Z) over its whole-metre columns: null (no floor) or { spans: [{ top, ceil?, slide? }] ascending, water?: y }. For synthetic worlds: gates, and the flat stub ground.
 */
export function buildWalkTile(i, j, fn) {
  const t = emptyWalkTile(i, j)
  const top = [], ceil = [], slide = [], waters = []
  for (let c = 0; c < COLUMNS; c++) {
    const col = fn(i * TILE + (c % TILE), j * TILE + Math.floor(c / TILE))
    for (const s of col === null ? [] : col.spans) {
      top.push(s.top)
      ceil.push(s.ceil === undefined ? Infinity : s.ceil)
      slide.push(s.slide ? 1 : 0)
    }
    t.start[c + 1] = top.length
    if (col !== null && col.water !== undefined) {
      let w = waters.findIndex((q) => q.y === col.water)
      if (w < 0) w = waters.push({ y: col.water, kind: 'pool' }) - 1
      t.water[c] = w
    }
  }
  t.top = Float32Array.from(top)
  t.ceil = Float32Array.from(ceil)
  t.slide = Uint8Array.from(slide)
  t.waters = waters
  return t
}

const FLAT_COLUMN = Object.freeze({ spans: Object.freeze([Object.freeze({ top: 0 })]) })
/** A tile that is the plane y = 0 everywhere. */
export const flatWalkTile = (i, j) => buildWalkTile(i, j, () => FLAT_COLUMN)

export class SpanWalk {
  constructor() {
    this.scale = 1
    this.reach = MOVE.body
    this.height = MOVE.head
    this.radius = RADIUS
    this.slopeEps = 0.75
    // The teleport lob's coarse-ground test; there is no coarse ground, so the lob stops on ceilingAt's rock.
    this.field = { heightAt: () => -Infinity }
    this._tiles = new Map()
    this._serial = 0
    this._last = null
    this._ci = 0
    this._obins = new Map()
    this._flora = new Map()
  }

  /** Makes a decoded .walk tile resident, replacing the tile at its place. */
  addTile(t) {
    if (t.start.length !== COLUMNS + 1 || t.water.length !== COLUMNS) throw new Error(`SpanWalk.addTile: tile ${t.i}, ${t.j} has ${t.start.length} starts and ${t.water.length} water indices, want ${COLUMNS + 1} and ${COLUMNS}`)
    this._tiles.set(tileKey(t.i, t.j), { serial: ++this._serial, t })
    this._last = null
  }

  dropTile(i, j) {
    if (!this._tiles.delete(tileKey(i, j))) throw new Error(`SpanWalk.dropTile: tile ${tileName(i, j)} is not resident`)
    this._last = null
  }

  hasTile(i, j) {
    return this._tiles.has(tileKey(i, j))
  }

  /** Makes a decoded .flora tile's trunks obstacles, replacing that tile's. */
  addFlora(f) {
    const key = tileKey(f.i, f.j)
    this.dropFlora(f.i, f.j)
    const placed = []
    for (const d of f.trunks) {
      const o = { x: d.x, z: d.z, r: d.r + TRUNK_PAD }
      for (let bz = Math.floor((o.z - o.r) / OBIN); bz <= Math.floor((o.z + o.r) / OBIN); bz++) {
        for (let bx = Math.floor((o.x - o.r) / OBIN); bx <= Math.floor((o.x + o.r) / OBIN); bx++) {
          const k = binKey(bx, bz)
          if (!this._obins.has(k)) this._obins.set(k, [])
          this._obins.get(k).push(o)
          placed.push(k, o)
        }
      }
    }
    this._flora.set(key, placed)
  }

  dropFlora(i, j) {
    const key = tileKey(i, j)
    const placed = this._flora.get(key)
    if (placed === undefined) return
    for (let n = 0; n < placed.length; n += 2) {
      const list = this._obins.get(placed[n])
      list.splice(list.indexOf(placed[n + 1]), 1)
      if (list.length === 0) this._obins.delete(placed[n])
    }
    this._flora.delete(key)
  }

  // The tile holding (x, z); leaves its column in this._ci.
  _col(x, z) {
    const X = Math.round(x), Z = Math.round(z)
    const i = Math.floor(X / TILE), j = Math.floor(Z / TILE)
    let e = this._last
    if (e === null || e.t.i !== i || e.t.j !== j) {
      e = this._tiles.get(tileKey(i, j))
      if (e === undefined) throw new Error(`SpanWalk: tile ${tileName(i, j)} is not resident (asked at ${x}, ${z})`)
      this._last = e
    }
    this._ci = (Z - j * TILE) * TILE + (X - i * TILE)
    return e
  }

  // The span of column c with the highest top within reach of `y` (anywhere with no `y`), or -1.
  _pick(t, c, y) {
    const lim = y === undefined || y === null ? Infinity : y + this.reach + EPS
    let best = -1, bt = -Infinity
    for (let s = t.start[c]; s < t.start[c + 1]; s++) {
      if (t.top[s] <= lim && t.top[s] > bt) { best = s; bt = t.top[s] }
    }
    return best
  }

  /**
   * The span she stands on at (x, z) seen from feet at `y` (the topmost with none), into `out` as { id, top, ceil, slide, water, level }, or null with none: the shape move.js hop reads. `level` is where the body is, the surface of water deeper than MOVE.wade, else the top.
   */
  spanAt(x, z, y, out) {
    const e = this._col(x, z), c = this._ci, t = e.t
    const s = this._pick(t, c, y)
    if (s < 0) return null
    const w = t.water[c]
    out.id = e.serial * SPAN_IDS + s
    out.top = t.top[s]
    out.ceil = t.ceil[s]
    out.slide = t.slide[s] !== 0
    out.water = w === NONE ? null : t.waters[w].y
    out.level = out.water !== null && out.water - out.top > MOVE.wade ? out.water : out.top
    return out
  }

  /** Whether a step from (x, z) to (x2, z2) changes both columns, so it passes a corner where the flood, which walks four neighbours, has no direct hop. */
  crossesCorner(x, z, x2, z2) {
    return Math.round(x) !== Math.round(x2) && Math.round(z) !== Math.round(z2)
  }

  /** The floor under (x, z) seen from feet at `y`: the highest top within reach of them; WALL over her where none is. With no `y` the topmost, -WALL over a column with no span. */
  heightAt(x, z, y) {
    const e = this._col(x, z), t = e.t
    const s = this._pick(t, this._ci, y)
    if (y === undefined || y === null) return s < 0 ? -WALL : t.top[s]
    return s < 0 ? y + WALL : t.top[s]
  }

  // Whether (y) is in air in column c of tile t: between some span's top and its ceiling.
  _air(t, c, y) {
    for (let s = t.start[c]; s < t.start[c + 1]; s++) if (t.top[s] - EPS <= y && y <= t.ceil[s] + EPS) return true
    return false
  }

  /** The underside of the roof over (x, z) from `y`, Infinity under the sky, or -Infinity when `y` is in rock. */
  ceilingAt(x, z, y) {
    const e = this._col(x, z), c = this._ci, t = e.t
    for (let s = t.start[c]; s < t.start[c + 1]; s++) if (t.top[s] - EPS <= y && y <= t.ceil[s] + EPS) return t.ceil[s]
    return -Infinity
  }

  /** CaveWalk.fits: no rock in her head volume on her line or round her shoulder. */
  fits(x, z, standY, out, radius = this.radius) {
    const lo = standY + this.reach, hi = standY + this.height
    if (this.crossed(x, z, lo, hi)) {
      if (out) out.x = out.z = 0
      return false
    }
    let px = 0, pz = 0, hit = 0
    for (let k = 0; k < RING.length; k++) {
      if (!this.crossed(x + RING[k][0] * radius, z + RING[k][1] * radius, lo, hi)) continue
      hit++
      px -= RING[k][0]
      pz -= RING[k][1]
    }
    if (hit === 0) return true
    if (out) {
      const len = Math.hypot(px, pz)
      out.x = len > 1e-9 ? px / len : 0
      out.z = len > 1e-9 ? pz / len : 0
    }
    return false
  }

  /** Whether the column at (x, z) holds rock at any of three heights between lo and hi. */
  crossed(x, z, lo, hi) {
    const e = this._col(x, z), c = this._ci, t = e.t
    return !this._air(t, c, lo) || !this._air(t, c, (lo + hi) / 2) || !this._air(t, c, hi)
  }

  normalAt(x, z, eps = this.slopeEps, out = { x: 0, y: 1, z: 0 }, y) {
    const dx = (this.heightAt(x + eps, z, y) - this.heightAt(x - eps, z, y)) / (2 * eps)
    const dz = (this.heightAt(x, z + eps, y) - this.heightAt(x, z - eps, y)) / (2 * eps)
    const len = Math.hypot(dx, 1, dz)
    out.x = -dx / len
    out.y = 1 / len
    out.z = -dz / len
    return out
  }

  /** A slide span is too steep to stand on whatever its neighbours say. */
  slopeAt(x, z, eps = this.slopeEps, y) {
    const e = this._col(x, z), t = e.t
    const s = this._pick(t, this._ci, y)
    if (s >= 0 && t.slide[s] !== 0) return Math.PI / 2
    return Math.acos(Math.min(1, this.normalAt(x, z, eps, undefined, y).y))
  }

  stairAt() {
    return null
  }

  /** A trunk's padded disc holding (x, z), as {x, z, r}. */
  obstacleAt(x, z, out, skip = null) {
    const list = this._obins.get(binKey(Math.floor(x / OBIN), Math.floor(z / OBIN)))
    if (list === undefined) return null
    for (const o of list) {
      if (o === skip || Math.hypot(x - o.x, z - o.z) > o.r) continue
      out.x = o.x; out.z = o.z; out.r = o.r
      return out
    }
    return null
  }

  /** The water surface over the floor she stands on at (x, z) (seen from feet at `y`, the topmost with none), or null where that floor is dry or there is none. */
  waterAt(x, z, y) {
    const e = this._col(x, z), c = this._ci, t = e.t
    const w = t.water[c]
    if (w === NONE) return null
    const s = this._pick(t, c, y)
    if (s < 0) return null
    const level = t.waters[w].y
    return level > t.top[s] ? level : null
  }
}
