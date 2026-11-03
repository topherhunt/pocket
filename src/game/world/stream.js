// Streams the baked world around the head and draws it: terrain chunks at the LOD select.js picks, far.mesh beyond, flora instances near. One mount function; the composition root calls update(head) once a frame. Design: design/pocket/systems/v5-client.md §B.
import { TILE, tileName } from '../../world/format.js'
import { WorldPackage } from '../../world/package.js'
import { CHUNK_TILES, selectTiles, indexTiles, chunkOf, chunkKey } from './select.js'
import { createTerrain } from './terrain.js'
import { createFlora } from './flora.js'

const MOVE_EPS_M = 4 // head travel that re-runs the tile selection
const MAX_CHUNKS_IN_FLIGHT = 3
const MAX_FLORA_IN_FLIGHT = 8
const FLORA_RADIUS_M = 240
const FLORA_MAX = 8_000 // of the 12k instance budget; the rest is for creatures and props
const FLORA_MOVE_M = 12
const FLORA_REBUILD_EVERY = 30 // updates between rebuilds while flora tiles are still arriving

const chunkOrigin = (ci, cj) => ({ x: ci * CHUNK_TILES * TILE, z: cj * CHUNK_TILES * TILE })

/**
 * @param {{ scene: import('three').Scene, source: object|null }} ctx  `source` is loadSource's result (src/game/world/source.js: base, manifest), null for the flat stub
 * @returns {{ terrain, flora, ready: Promise<void>, floraTile(i, j): Promise<{groups, trunks}|null>, update(head: {x:number,z:number}): void, idle(): boolean, tris(): number, instances(): number, stats(): object, dispose(): void }}
 * `ready` resolves when the package is open and far.mesh is up; nothing else is drawn until update has run with a head. update throws what a failed load threw.
 */
export function mountWorldView(ctx) {
  const { scene, source } = ctx
  const terrain = createTerrain(scene, source)
  const flora = createFlora(scene)
  const tris = () => terrain.tris() + flora.tris()
  if (source === null) {
    return { terrain, flora, pkg: null, ready: Promise.resolve(), floraTile: () => Promise.resolve(null), update() {}, idle: () => true, tris, instances: () => 0, stats: () => ({ tris: tris() }), dispose() {} }
  }

  const { manifest } = source
  const index = indexTiles(manifest)
  let pkg = null
  let error = null
  let sel = null
  let lastHead = null
  let updates = 0
  const wants = new Map() // chunk key -> { sig, tiles, ci, cj }
  const built = new Map() // chunk key -> sig drawn
  const inflight = new Map() // chunk key -> sig requested
  const arrivals = []

  const fail = (e) => { error = e }
  const ready = WorldPackage.open(source.base, manifest).then(async (p) => {
    pkg = p
    terrain.setFar(await p.far())
  })
  ready.catch(fail)

  function reselect(head) {
    sel = selectTiles(index, head.x, head.z, sel)
    lastHead = { x: head.x, z: head.z }
    wants.clear()
    for (const [key, lod] of sel) {
      const t = index.get(key)
      const { ci, cj } = chunkOf(t.i, t.j), k = chunkKey(ci, cj)
      if (!wants.has(k)) wants.set(k, { ci, cj, tiles: [] })
      wants.get(k).tiles.push({ i: t.i, j: t.j, lod })
    }
    for (const w of wants.values()) {
      w.tiles.sort((a, b) => a.i - b.i || a.j - b.j)
      w.sig = w.tiles.map((t) => `${t.i},${t.j}:${t.lod}`).join(' ')
    }
    for (const k of [...built.keys()]) if (!wants.has(k)) { terrain.dropChunk(k); built.delete(k) }
  }

  function pumpChunks() {
    if (inflight.size >= MAX_CHUNKS_IN_FLIGHT) return
    const todo = [...wants].filter(([k, w]) => built.get(k) !== w.sig && inflight.get(k) !== w.sig)
    const away = (w) => {
      const o = chunkOrigin(w.ci, w.cj), half = (CHUNK_TILES * TILE) / 2
      return Math.abs(o.x + half - lastHead.x) + Math.abs(o.z + half - lastHead.z)
    }
    todo.sort(([ka, a], [kb, b]) => away(a) - away(b) || (ka < kb ? -1 : 1))
    for (const [k, w] of todo) {
      if (inflight.size >= MAX_CHUNKS_IN_FLIGHT) break
      if (inflight.has(k)) continue
      inflight.set(k, w.sig)
      pkg.chunk(w.tiles, chunkOrigin(w.ci, w.cj)).then((data) => {
        if (inflight.get(k) === w.sig) inflight.delete(k)
        arrivals.push({ k, sig: w.sig, ci: w.ci, cj: w.cj, data })
      }, fail)
    }
  }

  // One chunk's geometry goes up per update, so a new region does not land as one hitch.
  function applyArrival() {
    while (arrivals.length > 0) {
      const a = arrivals.shift()
      const w = wants.get(a.k)
      if (w === undefined || w.sig !== a.sig) continue
      terrain.setChunk(a.k, a.data, chunkOrigin(a.ci, a.cj))
      built.set(a.k, a.sig)
      return
    }
  }

  // ---- flora
  const floraTiles = new Map() // 'i,j' -> groups | null (no flora file) | 'pending'
  let floraPending = 0
  let floraAt = null
  let floraDirty = false
  let floraSince = 0

  function floraStep(head) {
    const moved = floraAt === null || Math.hypot(head.x - floraAt.x, head.z - floraAt.z) >= FLORA_MOVE_M
    if (!moved && !floraDirty) return
    const i0 = Math.floor((head.x - FLORA_RADIUS_M) / TILE), i1 = Math.floor((head.x + FLORA_RADIUS_M) / TILE)
    const j0 = Math.floor((head.z - FLORA_RADIUS_M) / TILE), j1 = Math.floor((head.z + FLORA_RADIUS_M) / TILE)
    for (let i = i0; i <= i1; i++) {
      for (let j = j0; j <= j1; j++) {
        const key = `${i},${j}`
        if (floraTiles.has(key)) continue
        if (manifest.files[`tiles/${tileName(i, j)}.flora`] === undefined) { floraTiles.set(key, null); continue }
        if (floraPending >= MAX_FLORA_IN_FLIGHT) continue
        floraTiles.set(key, 'pending')
        floraPending++
        pkg.flora(i, j).then((f) => { floraTiles.set(key, f.groups); floraPending--; floraDirty = true }, fail)
      }
    }
    if (floraPending > 0 && updates - floraSince < FLORA_REBUILD_EVERY) return
    floraSince = updates
    floraAt = { x: head.x, z: head.z }
    floraDirty = floraPending > 0 || floraTiles.size === 0
    const cand = []
    for (let i = i0; i <= i1; i++) {
      for (let j = j0; j <= j1; j++) {
        const groups = floraTiles.get(`${i},${j}`)
        if (groups === undefined || groups === null || groups === 'pending') continue
        for (const g of groups) {
          for (let o = 0; o < g.data.length; o += 5) {
            const d2 = (g.data[o] - head.x) ** 2 + (g.data[o + 2] - head.z) ** 2
            if (d2 <= FLORA_RADIUS_M ** 2) cand.push({ g, o, d2 })
          }
        }
      }
    }
    if (cand.length > FLORA_MAX) {
      cand.sort((a, b) => a.d2 - b.d2 || (a.g.key < b.g.key ? -1 : a.g.key > b.g.key ? 1 : 0) || a.o - b.o)
      cand.length = FLORA_MAX
    }
    const items = new Map()
    for (const { g, o } of cand) {
      if (!items.has(g.key)) items.set(g.key, [])
      const a = items.get(g.key)
      for (let q = 0; q < 5; q++) a.push(g.data[o + q])
    }
    flora.set(items)
  }

  return {
    terrain,
    flora,
    get pkg() { return pkg },
    ready,
    /** One tile's flora ({ groups, trunks } or null), through the same fetch the view draws from; resolves once the package is open. */
    floraTile: (i, j) => ready.then(() => pkg.flora(i, j)),
    update(head) {
      if (error !== null) throw error
      updates++
      if (pkg === null) return
      if (sel === null || Math.hypot(head.x - lastHead.x, head.z - lastHead.z) >= MOVE_EPS_M) reselect(head)
      applyArrival()
      pumpChunks()
      floraStep(head)
    },
    /** True once everything wanted for the last head is drawn and nothing is on its way. */
    idle() {
      if (pkg === null || sel === null || arrivals.length > 0 || inflight.size > 0 || floraPending > 0 || floraDirty) return false
      for (const [k, w] of wants) if (built.get(k) !== w.sig) return false
      return true
    },
    tris,
    instances: () => flora.instances(),
    stats: () => ({ tris: tris(), terrainTris: terrain.tris(), floraTris: flora.tris(), instances: flora.instances(), chunks: terrain.chunks.size, resident: sel === null ? 0 : sel.size, requests: pkg === null ? 0 : pkg.requests.length }),
    dispose() { if (pkg !== null) pkg.dispose() },
  }
}
