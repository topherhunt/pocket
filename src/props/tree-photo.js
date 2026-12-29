import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import THREE from '../three-instance.js'
import { mulberry32 } from '../sim/mathx.js'
import { TEX_SIZE } from '../textures.js'
import { CROWN_VIEW } from '../v2/render/shared-cards.js'
import { BAKE_GROUND, bakeImpostor, bakeImpostorView, impostorCardExtents } from './impostor.js'
import { CARD_GAIN } from './nature.js'
import { turnLimbs } from './ragged/limb.js'
import { shownIndex } from './ragged/moss.js'
import { CARD_EXPOSURE } from './tree-bank.js'

/** A tree as its far card's photograph takes it (flora-bank.js bakeFloraCards): a copy of `geometry` with its ribbons turned to the camera and, on a mossy one, the moss halves in `hide` left out, at the species' CARD_GAIN. The caller disposes the copy. */
export function photoSubject(id, geometry, hide = 0) {
  const b = geometry.boundingBox, copy = facing(id, geometry, new THREE.Vector3(0, 0, 1), hide)
  return { id, geometry: copy, gain: CARD_GAIN[id] ?? 1, height: b.max.y, radius: Math.max(-b.min.x, b.max.x, -b.min.z, b.max.z) }
}

function facing(id, geometry, out, hide = 0) {
  const copy = turnLimbs(geometry.clone(), out)
  if (hide) copy.setIndex(shownIndex(geometry, hide))
  return copy
}

/** Drops what of `g` is under y = 0, where no ground hides it from a camera above: a corner under there slides up its edges to the ground. */
function cutAtGround(g) {
  const p = g.attributes.position, ix = [...g.index.array], kept = [], slid = new Map()
  for (let t = 0; t < ix.length; t += 3) {
    const tri = ix.slice(t, t + 3), above = tri.filter((i) => p.getY(i) >= 0)
    if (!above.length) continue
    kept.push(...tri)
    for (const i of tri) if (p.getY(i) < 0) for (const a of above) {
      const f = p.getY(a) / (p.getY(a) - p.getY(i)), s = slid.get(i) ?? [0, 0, 0]
      slid.set(i, [s[0] + p.getX(a) + (p.getX(i) - p.getX(a)) * f, s[1] + p.getZ(a) + (p.getZ(i) - p.getZ(a)) * f, s[2] + 1])
    }
  }
  for (const [i, [x, z, n]] of slid) p.setXYZ(i, x / n, 0, z / n)
  g.setIndex(kept)
}

const EDGE = 1.04 // the crown picture's frame over what it holds

/** Three pictures of what `subject(out)` builds with its ribbons turned toward the unit vector `out`: from the front, the right and CROWN_VIEW above the front, as SharedCards.addViews wants them, each `{ box, pixels }`. Each is framed to what it holds. */
function shootViews(renderer, atlas, subject, gain) {
  const exposure = CARD_EXPOSURE * gain
  const span = (g, f) => { const p = g.attributes.position; let lo = Infinity, hi = -Infinity; for (const i of g.index.array) { const v = f(p, i); lo = Math.min(lo, v); hi = Math.max(hi, v) } return [lo, hi] }
  const sides = [0, Math.PI / 2].map((azimuth) => {
    const [sx, sz] = [Math.sin(azimuth), Math.cos(azimuth)], g = subject(new THREE.Vector3(sx, 0, sz))
    const width = 2 * Math.max(...span(g, (p, i) => p.getX(i) * sz - p.getZ(i) * sx).map(Math.abs)), height = span(g, (p, i) => p.getY(i))[1]
    const e = impostorCardExtents({ width, height }), { pixels } = bakeImpostor(renderer, g, atlas, null, { width, height, azimuth, vertexColors: true, exposure })
    g.dispose()
    return { box: { cx: 0, cy: e.height / 2, hw: e.width / 2, hh: e.height / 2 }, pixels }
  })
  const [s, c] = [Math.sin(CROWN_VIEW), Math.cos(CROWN_VIEW)], g = subject(new THREE.Vector3(0, s, c)), p = g.attributes.position
  cutAtGround(g)
  const half = Math.max(...span(g, (q, i) => q.getX(i)).map(Math.abs)) * EDGE, [low, high] = span(g, (q, i) => q.getY(i) * c - q.getZ(i) * s), pad = ((EDGE - 1) * (high - low)) / 2, bottom = low - pad, top = high + pad
  const pixels = bakeImpostorView(renderer, g, atlas, { half, bottom, top, elevation: CROWN_VIEW, size: TEX_SIZE, vertexColors: true, bounce: BAKE_GROUND, exposure })
  g.dispose()
  return [...sides, { box: { cx: 0, cy: (bottom + top) / 2, hw: half, hh: (top - bottom) / 2 }, pixels }]
}

/** A tree's three pictures (shootViews), with the moss halves in `hide` left out. */
export const photoViews = (renderer, atlas, id, geometry, hide = 0) => shootViews(renderer, atlas, (out) => facing(id, geometry, out, hide), CARD_GAIN[id] ?? 1)

/** A clump's three pictures: `stems` each `{ id, geometry, x, z, scale, yaw }`, metres from its middle. */
export const photoClump = (renderer, atlas, stems) => shootViews(renderer, atlas, (out) => {
  const parts = stems.map(({ id, geometry, x, z, scale, yaw }) => {
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw)
    // The ribbons turn first: applyMatrix4 makes every normal unit length, which wipes the mark that tells one.
    const part = facing(id, geometry, out.clone().applyQuaternion(q.clone().invert())).applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, 0, z), q, new THREE.Vector3().setScalar(scale)))
    for (const own of ['aMoss', 'aSnow']) part.deleteAttribute(own) // only some trees carry them, and a merge takes what all have
    part.setAttribute('color', new THREE.BufferAttribute(part.attributes.color.array.map((v) => v * (CARD_GAIN[id] ?? 1)), 3))
    return part
  })
  const merged = mergeGeometries(parts, false)
  if (!merged) throw new Error('tree-photo: a clump\'s trees did not merge (attribute mismatch)')
  for (const g of parts) g.dispose()
  return merged
}, 1)

/** `ids` as a clump stands: overlapping crowns in a ring `radius` metres out, no two of a size. `scale(id)` is the size a tree is planted at on average. */
export function clumpStems(ids, radius, scale, seed) {
  const rand = mulberry32(seed), turn = rand() * Math.PI * 2
  return ids.map((id, k) => {
    const a = turn + ((k + (rand() - 0.5) * 0.5) / ids.length) * Math.PI * 2, r = radius * (0.65 + 0.35 * rand())
    return { id, x: Math.cos(a) * r, z: Math.sin(a) * r, scale: scale(id) * (0.78 + (0.44 * ((k * 2) % ids.length)) / Math.max(1, ids.length - 1)), yaw: rand() * Math.PI * 2 }
  })
}
