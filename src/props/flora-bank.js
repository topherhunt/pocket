import THREE from '../three-instance.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { mulberry32 } from '../sim/mathx.js'
import { FLORA_LAYERS } from '../textures.js'
import { bakeImpostor, impostorCardExtents } from './impostor.js'
import { turnLimbs } from './ragged/limb.js'
import { CARD_EXPOSURE } from './tree-bank.js'

// The biome flora (design/pocket/flora/species.md) as prop-material geometry, one mesh per species, plus
// a far card per species for the shared SharedCards pool. public/flora/ is written by
// tools/trees/flora-export.mjs; its layers are registered in textures.js FLORA_LAYERS.

/**
 * Every species' geometry, metres with its foot on the origin, each `{ id, biome, geometry, height, radius }`.
 * Attributes are the prop material's: position, normal, uvProj, color, texLayer (shared layer) and a zero
 * `hem`, so the tree arena's frayed material compiles against it.
 */
export async function loadFloraBank() {
  const meta = await (await fetch('flora/flora.json')).json()
  return Promise.all(Object.entries(meta).map(async ([id, m]) => {
    const layers = FLORA_LAYERS[id]
    if (!layers) throw new Error(`flora-bank: ${id} is in flora.json but has no FLORA_LAYERS entry`)
    if (layers.length !== m.layers.length) throw new Error(`flora-bank: ${id} exports ${m.layers.length} layers, FLORA_LAYERS has ${layers.length}`)
    const res = await fetch(`flora/${id}.bin`)
    if (!res.ok) throw new Error(`flora-bank: ${id}.bin: ${res.status}`)
    const geometry = decode(await res.arrayBuffer(), m, layers)
    return { id, biome: m.biome, height: m.height, radius: m.radius, geometry: ROOTED.includes(id) ? rooted(geometry) : geometry }
  }))
}

// The bin, in order: position f32x3, uv f32x2, index u16 (u32 when `wideIndex`), normal i8x3, color u8x3, texLayer u8.
function decode(buf, { vertices: v, indices: n, wideIndex }, layers) {
  let at = 0
  const take = (Type, count) => { const a = new Type(buf, at, count); at += a.byteLength; return a }
  const position = take(Float32Array, v * 3)
  const uv = take(Float32Array, v * 2)
  const index = take(wideIndex ? Uint32Array : Uint16Array, n)
  const normal = take(Int8Array, v * 3)
  const color = take(Uint8Array, v * 3)
  const local = take(Uint8Array, v)
  if (at !== buf.byteLength) throw new Error(`flora-bank: bin is ${buf.byteLength} bytes, flora.json describes ${at}`)
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(position, 3))
  g.setAttribute('normal', new THREE.BufferAttribute(Float32Array.from(normal, (x) => x / 127), 3))
  g.setAttribute('uvProj', new THREE.BufferAttribute(uv, 2))
  g.setAttribute('color', new THREE.BufferAttribute(Float32Array.from(color, (x) => x / 255), 3))
  g.setAttribute('texLayer', new THREE.BufferAttribute(Float32Array.from(local, (k) => layers[k]), 1))
  g.setAttribute('hem', new THREE.BufferAttribute(new Float32Array(v), 1))
  g.setIndex(new THREE.BufferAttribute(index, 1))
  g.computeBoundingSphere()
  return g
}

const ROOTED = ['joshua-proc', 'candelabra-1'] // the picked trees (nature.js BIOME_TREES) of this bank, which end at the ground
const FOOT_M = 0.16, POINT = 2.2 // the height the lowest vertices are taken under, and how deep a root point runs, in foot radii

/** A tree's geometry with a closed cone under it, from the outline of its foot to a point, so steep ground shows neither a cut end nor into it. It wears one texel of the foot. */
function rooted(g) {
  const { position: p, uvProj, color, texLayer } = g.attributes, low = []
  for (let i = 0; i < p.count; i++) if (p.getY(i) < FOOT_M) low.push(i)
  // The foot's convex outline, counter-clockwise from above (gift wrapping).
  const cross = (o, a, b) => (p.getX(a) - p.getX(o)) * (p.getZ(b) - p.getZ(o)) - (p.getZ(a) - p.getZ(o)) * (p.getX(b) - p.getX(o))
  const off = (a, b) => Math.hypot(p.getX(a) - p.getX(b), p.getZ(a) - p.getZ(b)), rim = [low.reduce((a, b) => (p.getX(b) < p.getX(a) ? b : a))]
  for (;;) {
    const at = rim.at(-1), next = low.filter((i) => off(i, at) > 1e-3).reduce((a, b) => { const c = cross(at, a, b); return c > 1e-9 || (Math.abs(c) <= 1e-9 && off(b, at) > off(a, at)) ? b : a })
    if (off(next, rim[0]) < 1e-3) break
    if (rim.push(next) > low.length) throw new Error('flora-bank: a foot has no outline')
  }
  if (rim.length < 3) throw new Error('flora-bank: a foot needs three corners')
  const n = rim.length, cx = rim.reduce((s, i) => s + p.getX(i), 0) / n, cz = rim.reduce((s, i) => s + p.getZ(i), 0) / n, r = Math.max(...rim.map((i) => Math.hypot(p.getX(i) - cx, p.getZ(i) - cz)))
  const cone = [...rim.map((i) => [p.getX(i), p.getY(i), p.getZ(i), (p.getX(i) - cx) / r, 0, (p.getZ(i) - cz) / r]), [cx, -POINT * r, cz, 0, -1, 0]], one = (a) => cone.flatMap(() => Array.from({ length: a.itemSize }, (_, k) => a.array[rim[0] * a.itemSize + k]))
  const grown = (name, extra) => { const a = g.attributes[name], out = new Float32Array(a.array.length + extra.length); out.set(a.array); out.set(extra, a.array.length); g.setAttribute(name, new THREE.BufferAttribute(out, a.itemSize)) }
  const from = p.count, faces = rim.flatMap((_, i) => [from + ((i + 1) % n), from + i, from + n])
  grown('uvProj', one(uvProj)); grown('color', one(color)); grown('texLayer', one(texLayer)); grown('hem', cone.map(() => 0))
  grown('position', cone.flatMap((c) => c.slice(0, 3))); grown('normal', cone.flatMap((c) => c.slice(3)))
  g.setIndex([...g.index.array, ...faces])
  g.computeBoundingSphere()
  return g
}

const frameOf = ({ radius, height }) => ({ width: radius * 2, height })

/** A species' SharedCards `addPicture` box: a spun canopy card standing on the foot. Known before the bake, so the pool's picture can be claimed before the images land; the caller adds its tilt. */
export function floraCard(species) {
  const ext = impostorCardExtents(frameOf(species))
  return { kind: 'spun', canopy: true, cx: 0, cy: ext.height / 2 - ext.sink, hw: ext.width / 2, hh: ext.height / 2 }
}

/** Each species photographed into its `floraCard` frame, lit the way the tree cards are, after the flora layers have reached `texArray`: per species `{ id, pixels }`, top row first. A species' `gain` (1 if left out) brightens its photograph, alone and in a clump. */
export function bakeFloraCards(renderer, texArray, bank) {
  return bank.map((s) => ({ id: s.id, pixels: bakeImpostor(renderer, s.geometry, texArray, null, { ...frameOf(s), vertexColors: true, exposure: CARD_EXPOSURE * (s.gain ?? 1) }).pixels }))
}

// A clump card is props/tree-clump.js's idea for one biome class: `count` of its stems, drawn by weight,
// standing at the class's own spacing in a shallow row, so the thinned stems around a far survivor are
// still in its picture. A clump is `{ id, count, spacing, members: [{ species, weight, scale }] }`, `scale` (1 if
// left out) the size the species is planted at.
const CLUMP_SIZE = [0.8, 1.2]
const CLUMP_LIFT = 1
const CLUMP_SEED = 2000

function clumpFrame({ count, spacing, members }) {
  const r = Math.max(...members.map(({ species, scale = 1 }) => species.radius * scale)) * CLUMP_SIZE[1]
  const h = Math.max(...members.map(({ species, scale = 1 }) => species.height * scale)) * CLUMP_SIZE[1]
  return { width: count * spacing + 2 * r, height: h + CLUMP_LIFT }
}

/** A clump's SharedCards `addPicture` box, as floraCard's. */
export function floraClumpCard(clump) {
  const ext = impostorCardExtents(clumpFrame(clump))
  return { kind: 'spun', canopy: true, cx: 0, cy: ext.height / 2 - ext.sink, hw: ext.width / 2, hh: ext.height / 2 }
}

function composeClump({ id, count, spacing, members }, seed) {
  const rand = mulberry32(seed)
  const total = members.reduce((a, m) => a + m.weight, 0)
  const m4 = new THREE.Matrix4()
  const q = new THREE.Quaternion()
  const up = new THREE.Vector3(0, 1, 0)
  const parts = []
  for (let i = 0; i < count; i++) {
    let roll = rand() * total
    const m = members.find((e) => (roll -= e.weight) < 0) ?? members[members.length - 1]
    const x = spacing * (i + 0.5 - count / 2) + (rand() - 0.5) * spacing * 0.8
    const z = (rand() * 2 - 1) * spacing
    const { species, scale: planted = 1 } = m
    const scale = planted * (CLUMP_SIZE[0] + rand() * (CLUMP_SIZE[1] - CLUMP_SIZE[0]))
    q.setFromAxisAngle(up, rand() * Math.PI * 2)
    m4.compose(new THREE.Vector3(x, rand() * CLUMP_LIFT, z), q, new THREE.Vector3(scale, scale, scale))
    // A ragged tree's ribbons turn to the bake camera first: applyMatrix4 makes every normal unit length, which wipes the mark that tells a ribbon.
    const camera = new THREE.Vector3(0, 0, 1).applyQuaternion(q.clone().invert())
    const part = turnLimbs(species.geometry.clone(), camera).applyMatrix4(m4)
    if (species.gain) part.setAttribute('color', new THREE.BufferAttribute(part.attributes.color.array.map((c) => c * species.gain), 3))
    parts.push(part)
  }
  const geometry = mergeGeometries(parts, false)
  if (!geometry) throw new Error(`flora-bank: clump ${id}'s geometries did not merge (attribute mismatch)`)
  for (const g of parts) g.dispose()
  return geometry
}

/** Each clump photographed into its floraClumpCard frame: per clump `{ id, pixels }`. Throws if a composition outgrows the frame. */
export function bakeFloraClumps(renderer, texArray, clumps) {
  return clumps.map((c, i) => {
    const frame = clumpFrame(c)
    const geometry = composeClump(c, CLUMP_SEED + i)
    geometry.computeBoundingBox()
    const bb = geometry.boundingBox
    if (Math.max(-bb.min.x, bb.max.x) * 2 > frame.width || bb.max.y > frame.height) throw new Error(`bakeFloraClumps: ${c.id} clump outgrows its ${frame.width.toFixed(1)} x ${frame.height.toFixed(1)} frame`)
    const pixels = bakeImpostor(renderer, geometry, texArray, null, { ...frame, vertexColors: true, exposure: CARD_EXPOSURE }).pixels
    geometry.dispose()
    return { id: c.id, pixels }
  })
}
