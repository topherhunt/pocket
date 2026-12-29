// The baked trees and boulders of the content planning page, public/world-v19/content.bin: written by scripts/bake-content.mjs, read by view.js. Three-free. A Uint32 header length, the header as JSON padded to 4 bytes, then ITEM bytes for each tree and boulder, pack by pack. Design: design/pocket/27-placing-content.md "Where to look at it".
const ITEM = 20 // x, y, z and size as Float32, then kind, biome, moss with GIANT, and yaw in 256ths of a turn as bytes
const GIANT = 128, TURN = 256 / (Math.PI * 2)

/** The bake is out of step with a pack, or there is none: what to run. */
export const REBAKE = 'node scripts/bake-content.mjs && node scripts/v19-skyline.mjs --content'

/** A number for a pack's ground and water as its index.json lists them, so content baked on other ground is caught. */
export function stampOf({ map, tiles, water }) {
  let h = 2166136261
  const add = (v) => { h = Math.imul(h ^ Math.round(v * 1000), 16777619) >>> 0 }
  for (const v of [map.x0, map.z0, map.w, map.h, map.res]) add(v)
  for (const t of tiles) for (const v of [t.l, t.x, t.z, t.y0, t.y1, t.nv, t.ni, t.at]) add(v)
  for (const w of water) { add(w.at); add(w.n) }
  return h
}

/** `packs` each `{ name, stamp, items }`, trees and boulders as scatter.js settles them, to the file's bytes. */
export function encodePlaced(packs) {
  const items = packs.flatMap((p) => p.items), kinds = [...new Set(items.map((o) => o.id))].sort(), biomes = [...new Set(items.map((o) => o.biome))].sort()
  let head = JSON.stringify({ kinds, biomes, packs: packs.map((p) => ({ name: p.name, stamp: p.stamp, n: p.items.length })) })
  head = head.padEnd(Math.ceil(head.length / 4) * 4)
  const out = new Uint8Array(4 + head.length + items.length * ITEM), view = new DataView(out.buffer)
  view.setUint32(0, head.length, true)
  out.set(new TextEncoder().encode(head), 4)
  items.forEach((o, i) => {
    const at = 4 + head.length + i * ITEM;
    [o.x, o.y, o.z, o.scale ?? o.size].forEach((v, k) => view.setFloat32(at + k * 4, v, true))
    out.set([kinds.indexOf(o.id), biomes.indexOf(o.biome), (o.moss ?? 0) + (o.giant ? GIANT : 0), Math.round(o.yaw * TURN) % 256], at + 16)
  })
  return out
}

/** The file's ArrayBuffer as a Map from a pack's name to `{ stamp, trees, boulders }`, for Trees.plant and Boulders.place. */
export function decodePlaced(buffer) {
  const view = new DataView(buffer), bytes = new Uint8Array(buffer), length = view.getUint32(0, true), { kinds, biomes, packs } = JSON.parse(new TextDecoder().decode(bytes.subarray(4, 4 + length)))
  let at = 4 + length
  if (buffer.byteLength !== at + ITEM * packs.reduce((s, p) => s + p.n, 0)) throw new Error('content: content.bin is cut short')
  return new Map(packs.map(({ name, stamp, n }) => {
    const trees = [], boulders = []
    for (let i = 0; i < n; i++, at += ITEM) {
      const [x, y, z, size] = [0, 4, 8, 12].map((k) => view.getFloat32(at + k, true)), id = kinds[bytes[at + 16]], place = { biome: biomes[bytes[at + 17]], x, y, z, yaw: bytes[at + 19] / TURN }
      if (id === 'boulder') boulders.push({ ...place, size })
      else trees.push({ ...place, id, scale: size, moss: bytes[at + 18] & (GIANT - 1), giant: bytes[at + 18] >= GIANT })
    }
    return [name, { stamp, trees, boulders }]
  }))
}
