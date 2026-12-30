// Where the trees and boulders stand on v19's bake as it is on disk, worked out from the ground up: for scripts/bake-content.mjs, which writes it down, and scripts/check-content-planning.mjs, which tests it.
import { readFileSync } from 'node:fs'
import { inflateRawSync } from 'node:zlib'
import { groundOf } from '../../src/content/ground.js'
import { stampOf } from '../../src/content/placed.js'
import { candidates, settle, snowClimb } from '../../src/content/scatter.js'
import { treeSizes } from '../../src/content/tree-sizes.js'
import { loadFloraBank } from '../../src/props/flora-bank.js'
import { BIOME_TREES, TREE_SCALE, buildNature } from '../../src/props/nature.js'
import { HALF } from '../../src/v19/world.js'
import { encodeRoadGround } from '../../src/content/road-ground.js'
import { HALF_WIDTH, PATH_HALF, RoadLines } from '../../src/content/road-lines.js'
import { nameTowns } from '../../src/v2/layers/names.js'
import { paver } from './road-ground.mjs'
import { planRoads } from './road-plan.mjs'
import { buildingKinds, layoutVillage, villageRoom } from './village-layout.mjs'

const bytes = (p) => readFileSync(new URL(`../../public/${p}`, import.meta.url)), json = (p) => JSON.parse(bytes(`world-v19/${p}`)), inflated = (p) => new Uint8Array(inflateRawSync(bytes(`world-v19/${p}`)))
const RELIEF = 16 // metres
/** A file of the bake as an ArrayBuffer. */
export const file = (p) => { const b = bytes(`world-v19/${p}`); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) }

/** The highest ground of each RELIEF m square of the island, for far-cull.js's Relief: tenths of a metre as Int16, the sea 0. */
export function reliefOf() {
  const n = Math.ceil((2 * HALF) / RELIEF), out = new Int16Array(n * n), at = (v) => Math.floor(((v + HALF) / (2 * HALF)) * n)
  for (let s = 0; s < 10; s++) {
    const land = file(`s${s}/land.bin`)
    for (const t of json(`s${s}/index.json`).tiles) {
      if (t.l !== 1) continue
      const raw = new Uint16Array(land, t.at, t.nv * 4), m = (t.s * 1.25) / 65535
      for (let i = 0; i < t.nv; i++) {
        const x = t.x - t.s / 8 + raw[i * 4] * m, z = t.z - t.s / 8 + raw[i * 4 + 2] * m, a = at(x), b = at(z)
        if (a >= 0 && b >= 0 && a < n && b < n && sectorAt(x, z) === s) out[b * n + a] = Math.max(out[b * n + a], Math.round((t.y0 + (raw[i * 4 + 1] / 65535) * (t.y1 - t.y0)) * 10))
      }
    }
  }
  return out
}

const owner = new Uint8Array(file('sectors.bin')), side = Math.sqrt(owner.length), cell = (v) => Math.min(side - 1, Math.max(0, Math.floor(((v + HALF) / (2 * HALF)) * side)))
/** The sector that draws (x, z). */
export const sectorAt = (x, z) => owner[cell(z) * side + cell(x)]

/** Every picked tree at scale 1: a Map id -> `{ geometry, crown, tall }`. */
export async function treeShapes() {
  globalThis.fetch = async (url) => new Response(bytes(String(url).replace(/^\//, '')))
  const flora = await loadFloraBank(), ids = [...new Set(Object.values(BIOME_TREES).flat())]
  return new Map(ids.map((id) => {
    const geometry = flora.find((s) => s.id === id)?.geometry ?? buildNature(id)
    geometry.computeBoundingBox()
    const { min, max } = geometry.boundingBox
    return [id, { geometry, crown: (max.x - min.x + max.z - min.z) / 2, tall: max.y }]
  }))
}

/** Whether (x, z) is each sector's own, a function apiece. */
const owns = Array.from({ length: 10 }, (_, s) => (x, z) => sectorAt(x, z) === s)
/** Every sector's pack, `{ name, stamp, walk, ground }`. */
export const groundPacks = () => owns.map((_, s) => {
  const index = json(`s${s}/index.json`), walk = json(`s${s}/walk.json`)
  return { name: `s${s}`, stamp: stampOf(index), walk, ground: groundOf({ index, walk, land: file(`s${s}/land.bin`), waterBin: file(`s${s}/water.bin`), cells: inflated(`s${s}/walk.bin`), soil: inflated(`s${s}/soil.bin`) }) }
})

/** `{ villages, roads }` on `packs`: the human villages laid out where scripts/bake-survey.mjs says they stand, and the roads between them, planRoads' `{ roads, signs }` with the `plazas` they end in and their RoadLines, `lines`. The houses are seated first, the roads run between them, and then the paths and props go in round both. */
export function settledOn(packs) {
  const { stamps, villages } = json('villages.json'), kinds = buildingKinds()
  if (packs.some((p) => stamps[p.name] !== p.stamp)) throw new Error('content: the villages were sited on other ground. Run: node scripts/bake-survey.mjs')
  const laying = villages.map((v) => layoutVillage(v, packs, sectorAt, kinds)), seated = laying.map((l) => l.village)
  nameTowns(seated, { seed: NAMES })
  const plazas = seated.map((v) => ({ x: v.plaza.x, y: v.y, z: v.plaza.z, r: v.plaza.r })), laid = { ...planRoads(packs, seated, sectorAt, villageRoom(seated).free), plazas }, lines = new RoadLines(laid)
  for (const { furnish } of laying) furnish(lines, laid.signs)
  return { villages: seated, roads: { ...laid, lines } }
}

const NAMES = 1951 // the villages' names' seed
const TRUNK = 0.35 // of a crown's width: how near a wall a tree's middle may stand
const BARE = 14 // metres from a road past which the ground cover does not heed it
const VERGE = 0.5, POST = 1 // metres of clear ground beside a road, and round a signpost
/** `{ packs, trees, boulders, sizes, peak, villages, trodden }`: each pack `{ name, stamp, ground, list }`, `list` its candidates, `trees` and `boulders` what stands of them all, `sizes` each tree's (treeSizes) `peak` its snowClimb, `villages` and `roads` settledOn's and `trodden(x, z)` the metres to the nearest of either's bare ground. */
export async function placeContent() {
  const sizes = treeSizes(await treeShapes())
  const grounded = groundPacks()
  const { villages, roads } = settledOn(grounded), { free, trodden: inTown } = villageRoom(villages)
  const girth = (o) => (o.id === 'boulder' ? o.size / 2 + 0.5 : Math.max(1, sizes[o.id].crown * o.scale * TRUNK)), foot = (o) => (o.id === 'boulder' ? o.size * 0.6 : Math.max(0.5, sizes[o.id].foot * o.scale))
  const clear = (o) => free(o.x, o.z, girth(o)) && !roads.lines.nearest(o.x, o.y, o.z, HALF_WIDTH + VERGE + foot(o)) && roads.signs.every((s) => Math.hypot(s.x - o.x, s.z - o.z) > POST + foot(o))
  const trodden = (x, z) => Math.min(inTown(x, z), Math.max(0, (roads.lines.nearest(x, null, z, BARE)?.off ?? Infinity) - HALF_WIDTH))
  const peak = snowClimb(grounded.map((p) => p.ground), owns)
  const packs = grounded.map((p, s) => ({ ...p, list: candidates(p.ground, owns[s], { peak, palms: new Float32Array(file(`s${s}/trees.bin`)), picks: BIOME_TREES, scales: TREE_SCALE, sizes }).filter(clear) }))
  return { packs, ...settle(packs.flatMap((p) => p.list)), sizes, peak, villages, roads, trodden }
}

/** What encodePlaced (src/content/placed.js) writes of `placeContent`'s answer. */
export function toWrite({ packs, trees, boulders }) {
  const stands = new Set([...trees, ...boulders])
  return packs.map(({ name, stamp, list }) => ({ name, stamp, items: list.filter((o) => stands.has(o)) }))
}

const stamped = (packs, what) => JSON.stringify({ stamps: Object.fromEntries(packs.map((p) => [p.name, p.stamp])), ...what }, (_, v) => (typeof v === 'number' ? +v.toFixed(3) : v))
/** towns.json and roads.json, of `packs` and the villages or roads on them. */
export const townsJson = ({ packs, villages }) => stamped(packs, { towns: villages.map((v) => ({ ...v, paths: v.paths.map((p) => ({ pts: p.pts.map((n) => +n.toFixed(2)) })) })) })
export const roadsJson = ({ packs, roads: { roads, plazas, signs } }) => stamped(packs, { roads: roads.map((r) => ({ ...r, pts: r.pts.map((v) => +v.toFixed(2)) })), plazas, signs })

/** Every road, house path and plaza there are stones on, as RoadLines. */
export const stonesOf = ({ villages, roads: { roads, plazas } }) => new RoadLines({ roads: [...roads, ...villages.flatMap((v) => v.paths.map((p) => ({ ...p, half: PATH_HALF })))], plazas })
/** road-ground.bin's bytes, and what is in it: `{ tiles, more, laid, square }`, the triangles added, those that wear stones, and those whose stones are laid flat rather than stretched. */
export function roadGround({ packs, villages, roads }) {
  const pave = paver(stonesOf({ villages, roads }), roads.plazas), sum = { tiles: 0, more: 0, laid: 0, square: 0 }
  const list = packs.map(({ name }) => {
    const land = file(`${name}/land.bin`), out = []
    for (const t of json(`${name}/index.json`).tiles) { const r = pave(t, land); if (!r) continue; out.push({ at: t.at, ...r }); sum.tiles++; sum.more += r.more; sum.laid += r.laid; sum.square += r.square }
    return [name, out]
  })
  return { ...sum, bytes: encodeRoadGround(Object.fromEntries(packs.map((p) => [p.name, p.stamp])), list) }
}
