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

/** Five pictures of what `subject(out)` builds with its ribbons turned toward the unit vector `out`: from the front, the right, CROWN_VIEW above each of those and straight above, as SharedCards.addViews wants them, each `{ box, pixels }`. Each is framed to what it holds. */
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
  const above = [[0, CROWN_VIEW], [Math.PI / 2, CROWN_VIEW], [0, Math.PI / 2 - 1e-3]].map(([azimuth, elevation]) => {
    const [s, c, sx, sz] = [Math.sin(elevation), Math.cos(elevation), Math.sin(azimuth), Math.cos(azimuth)], g = subject(new THREE.Vector3(sx * c, s, sz * c))
    cutAtGround(g)
    const half = Math.max(...span(g, (p, i) => p.getX(i) * sz - p.getZ(i) * sx).map(Math.abs)) * EDGE, [low, high] = span(g, (p, i) => p.getY(i) * c - (p.getX(i) * sx + p.getZ(i) * sz) * s), pad = ((EDGE - 1) * (high - low)) / 2, bottom = low - pad, top = high + pad
    const pixels = bakeImpostorView(renderer, g, atlas, { half, bottom, top, elevation, azimuth, size: TEX_SIZE, vertexColors: true, bounce: BAKE_GROUND, exposure })
    g.dispose()
    return { box: { cx: 0, cy: (bottom + top) / 2, hw: half, hh: (top - bottom) / 2 }, pixels }
  })
  return [...sides, ...above]
}

/** A tree's five pictures (shootViews), with the moss halves in `hide` left out. */
export const photoViews = (renderer, atlas, id, geometry, hide = 0) => shootViews(renderer, atlas, (out) => facing(id, geometry, out, hide), CARD_GAIN[id] ?? 1)

/** A clump's five pictures: `stems` (clumpStems) each with its `geometry` and the moss halves it hides, metres from its middle. */
export const photoClump = (renderer, atlas, stems) => shootViews(renderer, atlas, (out) => {
  const parts = stems.map(({ id, geometry, hide, x, z, scale, yaw }) => {
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw)
    // The ribbons turn first: applyMatrix4 makes every normal unit length, which wipes the mark that tells one.
    const part = facing(id, geometry, out.clone().applyQuaternion(q.clone().invert()), hide).applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, 0, z), q, new THREE.Vector3().setScalar(scale)))
    // A merge takes only what every part carries, and a clump's trees are all snowy or none.
    part.deleteAttribute('aMoss')
    part.setAttribute('color', new THREE.BufferAttribute(part.attributes.color.array.map((v) => v * (CARD_GAIN[id] ?? 1)), 3))
    return part
  })
  const merged = mergeGeometries(parts, false)
  if (!merged) throw new Error('tree-photo: a clump\'s trees did not merge (attribute mismatch)')
  for (const g of parts) g.dispose()
  return merged
}, 1)

/** `ids` as a clump's picture stands them: `{ id, x, z, r, scale, yaw }` spread evenly over an ellipse that is `u` by `v` mean crowns with its crowns, long along x, no two neighbours of a size. `size(id)` gives the `scale` a tree is planted at on average and its `crown` there, in metres. */
export function clumpStems(ids, { u, v }, size, seed) {
  const rand = mulberry32(seed), n = ids.length, crown = ids.reduce((s, id) => s + size(id).crown, 0) / n, spots = []
  for (let k = 0; k < n; k++) {
    let best = null
    for (let t = 0; t < 24; t++) {
      const a = rand() * Math.PI * 2, r = Math.sqrt(rand()), x = Math.cos(a) * r * (u - 0.5), z = Math.sin(a) * r * (v - 0.5), far = Math.min(9, ...spots.map((s) => Math.hypot(s.x - x, s.z - z)))
      if (!best || far > best.far) best = { x, z, far }
    }
    spots.push(best)
  }
  // Stretched to reach the ellipse's ends.
  const fit = (f, half) => { const lo = Math.min(...spots.map((s) => s[f])), hi = Math.max(...spots.map((s) => s[f])); for (const s of spots) s[f] = hi > lo ? ((s[f] - lo) / (hi - lo) * 2 - 1) * half * crown : 0 }
  fit('x', u - 0.5); fit('z', v - 0.5)
  return ids.map((id, k) => { const { scale, crown: c } = size(id), of = 0.78 + (0.44 * ((k * 2) % n)) / Math.max(1, n - 1); return { id, x: spots[k].x, z: spots[k].z, r: (c * of) / 2, scale: scale * of, yaw: rand() * Math.PI * 2 } })
}
