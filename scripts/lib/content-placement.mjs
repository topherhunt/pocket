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

const bytes = (p) => readFileSync(new URL(`../../public/${p}`, import.meta.url)), json = (p) => JSON.parse(bytes(`world-v19/${p}`)), inflated = (p) => new Uint8Array(inflateRawSync(bytes(`world-v19/${p}`)))
/** A file of the bake as an ArrayBuffer. */
export const file = (p) => { const b = bytes(`world-v19/${p}`); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) }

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

/** `{ packs, trees, boulders, sizes, peak }`: each pack `{ name, stamp, ground, list }`, `list` its candidates, `trees` and `boulders` what stands of them all, `sizes` each tree's (treeSizes) and `peak` its snowClimb. */
export async function placeContent() {
  const sizes = treeSizes(await treeShapes())
  const owns = Array.from({ length: 10 }, (_, s) => (x, z) => sectorAt(x, z) === s)
  const grounded = owns.map((_, s) => {
    const index = json(`s${s}/index.json`), ground = groundOf({ index, walk: json(`s${s}/walk.json`), land: file(`s${s}/land.bin`), waterBin: file(`s${s}/water.bin`), cells: inflated(`s${s}/walk.bin`), soil: inflated(`s${s}/soil.bin`) })
    return { name: `s${s}`, stamp: stampOf(index), ground }
  })
  const peak = snowClimb(grounded.map((p) => p.ground), owns)
  const packs = grounded.map((p, s) => ({ ...p, list: candidates(p.ground, owns[s], { peak, palms: new Float32Array(file(`s${s}/trees.bin`)), picks: BIOME_TREES, scales: TREE_SCALE, sizes }) }))
  return { packs, ...settle(packs.flatMap((p) => p.list)), sizes, peak }
}

/** What encodePlaced (src/content/placed.js) writes of `placeContent`'s answer. */
export function toWrite({ packs, trees, boulders }) {
  const stands = new Set([...trees, ...boulders])
  return packs.map(({ name, stamp, list }) => ({ name, stamp, items: list.filter((o) => stands.has(o)) }))
}
