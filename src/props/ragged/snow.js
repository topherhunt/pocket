import THREE from '../../three-instance.js'
import { LAYER } from '../../textures.js'

// Snow lying on a ragged tree: on every leaf sheet a band along its outer hem, where open sky reaches it. `snowed` lays it as geometry, a lip oversailing the hem; `whitened` marks it per vertex, for the material's `snow` to paint on upper faces.

/** The part number of a snow vertex (kit.js Tree.part). */
export const SNOW = 4
// Metres: how high the snow lies on the hem and inside its band, how high at the band's own edge, and how far it oversails the hem.
const DEEP = 0.04, THIN = 0.008, OUT = 0.035
// How much of its surroundings' sky a point needs to be snowed, and how flat it must be (its normal's rise).
const OPEN = 0.4, FLAT = 0.25
const ROUND = [[0, 0], ...Array.from({ length: 8 }, (_, i) => [Math.cos(i * Math.PI / 4) * 0.15, Math.sin(i * Math.PI / 4) * 0.15])]

/** Where snow lies on `tree` (Tree.finish's geometry): its leaf triangles, wound to face up, and their corners by place, each with a `lie` above 0 where it is snowed. */
function lying(tree) {
  const P = tree.attributes.position, at = tree.index.array, { part } = tree.userData, leaf = [], sheet = new Map()
  const point = (i) => new THREE.Vector3().fromBufferAttribute(P, i), key = (i) => [0, 1, 2].map((k) => Math.round(P.array[i * 3 + k] * 1e4)).join()
  const root = (k) => { while (sheet.get(k) !== k) k = sheet.get(k); return k }
  for (let t = 0; t < at.length; t += 3) if (part[at[t]] === 2) {
    const ids = [at[t], at[t + 1], at[t + 2]]
    let [a, b, c] = ids.map(point)
    const n = b.clone().sub(a).cross(c.clone().sub(a))
    if (n.y < 0) { n.negate(); ids.reverse(); [a, c] = [c, a] }
    const ks = ids.map(key)
    for (const k of ks) if (!sheet.has(k)) sheet.set(k, k)
    for (const k of ks) sheet.set(root(k), root(ks[0]))
    leaf.push({ t, ids, ks, a, b, c, n, area: (b.x - a.x) * (c.z - a.z) - (c.x - a.x) * (b.z - a.z) })
  }
  // The height of triangle `f` over (x, z), or -Infinity beside it.
  const over = (f, x, z) => {
    if (Math.abs(f.area) < 1e-6) return -Infinity
    const v = ((x - f.a.x) * (f.c.z - f.a.z) - (f.c.x - f.a.x) * (z - f.a.z)) / f.area, w = ((f.b.x - f.a.x) * (z - f.a.z) - (x - f.a.x) * (f.b.z - f.a.z)) / f.area
    return v < 0 || w < 0 || v + w > 1 ? -Infinity : f.a.y + v * (f.b.y - f.a.y) + w * (f.c.y - f.a.y)
  }

  // One corner a place: its sheet, its smooth normal, whether it is on the hem, and which way is off the sheet there.
  const corners = new Map(), sides = new Map(), sheets = new Map()
  for (const f of leaf) {
    const mid = f.a.clone().add(f.b).add(f.c).divideScalar(3)
    f.ks.forEach((k, j) => {
      if (!corners.has(k)) corners.set(k, { p: point(f.ids[j]), sheet: root(k), n: new THREE.Vector3(), off: new THREE.Vector3(), hem: false })
      const c = corners.get(k)
      c.n.add(f.n); c.off.add(c.p.clone().sub(mid).setY(0).normalize())
      const side = [k, f.ks[(j + 1) % 3]].sort().join('|'); sides.set(side, (sides.get(side) ?? 0) + 1)
    })
  }
  for (const [side, count] of sides) if (count === 1) for (const k of side.split('|')) corners.get(k).hem = true
  for (const c of corners.values()) {
    const r = Math.hypot(c.p.x, c.p.z), s = sheets.get(c.sheet) ?? { near: r, far: r, top: c.p.y }
    sheets.set(c.sheet, { near: Math.min(s.near, r), far: Math.max(s.far, r), top: Math.max(s.top, c.p.y) })
  }
  const crest = Math.max(...[...sheets.values()].map((s) => s.top))
  // `lie` is above 0 where snow lies: on the outer part of a sheet and all over the topmost one.
  for (const c of corners.values()) {
    const s = sheets.get(c.sheet), jitter = Math.abs(Math.sin(c.p.x * 91.7 + c.p.y * 37.3 + c.p.z * 53.9) * 4375.5) % 1
    const sky = ROUND.filter(([x, z]) => !leaf.some((f) => root(f.ks[0]) !== c.sheet && over(f, c.p.x + x, c.p.z + z) > c.p.y + 0.05)).length / ROUND.length
    c.n.normalize()
    const outer = (Math.hypot(c.p.x, c.p.z) - s.near) / (s.far - s.near) + (c.hem ? 0.3 : 0) - 0.62 + 0.3 * (jitter - 0.5)
    c.lie = s.top === crest ? 1 : Math.min(outer, sky - OPEN, c.n.y - FLAT)
  }

  return { leaf, corners }
}

/** `tree` with snow on it as triangles. */
export function snowed(tree) {
  const { leaf, corners } = lying(tree), at = tree.index.array, { part } = tree.userData
  const n0 = tree.attributes.position.count, add = { position: [], normal: [], uvProj: [], color: [], texLayer: [] }, index = [], made = new Map()
  const vertex = (name, p, n, edge) => {
    if (!made.has(name)) {
      made.set(name, n0 + made.size)
      const tint = edge ? [0.66, 0.75, 0.88] : [0.93, 0.97, 1]
      add.position.push(...p.toArray()); add.normal.push(...n.toArray()); add.uvProj.push(p.x, p.z); add.color.push(...tint); add.texLayer.push(LAYER.SNOW)
    }
    return made.get(name)
  }
  const whole = (k) => { const c = corners.get(k), p = c.p.clone(); p.y += DEEP; if (c.hem && c.off.lengthSq() > 1e-6) p.addScaledVector(c.off.clone().normalize(), OUT); return vertex(k, p, c.n, false) }
  const cut = (k, l) => {
    const [i, j] = [k, l].sort(), a = corners.get(i), b = corners.get(j), t = a.lie / (a.lie - b.lie), p = a.p.clone().lerp(b.p, t)
    p.y += THIN
    return vertex(`${i}|${j}`, p, a.n.clone().lerp(b.n, t).normalize(), true)
  }
  for (const { ks } of leaf) {
    const ring = ks.flatMap((k, j) => {
      const l = ks[(j + 1) % 3], here = corners.get(k).lie > 0, next = corners.get(l).lie > 0
      return [...(here ? [whole(k)] : []), ...(here !== next ? [cut(k, l)] : [])]
    })
    for (let i = 2; i < ring.length; i++) index.push(ring[0], ring[i - 1], ring[i])
  }

  const g = new THREE.BufferGeometry()
  for (const [name, more] of Object.entries(add)) { const old = tree.attributes[name]; g.setAttribute(name, new THREE.Float32BufferAttribute([...old.array, ...more], old.itemSize)) }
  g.setIndex([...at, ...index])
  g.computeBoundingBox(); g.computeBoundingSphere()
  g.userData = { ...tree.userData, part: [...part, ...Array(made.size).fill(SNOW)] }
  tree.dispose()
  return g
}

// How fast the whitening fades across the edge of the snow, per unit of `lie`.
const FADE = 1.6

/** `tree` with its snow as `aSnow`, 0 bare to 1 deep and 0.5 at the edge, and every leaf triangle's front its upper side. No triangle is added. */
export function whitened(tree) {
  const { leaf, corners } = lying(tree), snow = new Float32Array(tree.attributes.position.count), index = [...tree.index.array]
  for (const { t, ids, ks } of leaf) ids.forEach((i, j) => { index[t + j] = i; snow[i] = Math.min(1, Math.max(0, 0.5 + FADE * corners.get(ks[j]).lie)) })
  tree.setAttribute('aSnow', new THREE.BufferAttribute(snow, 1))
  tree.setIndex(index)
  return tree
}

/** `facade` (facade.js) with the snow an eye on +Z sees on `tree`, a `whitened` LOD0 in the same frame, which it disposes of. */
export function whitenedFacade(facade, tree) {
  const P = tree.attributes.position, S = tree.attributes.aSnow, at = tree.index.array, { part } = tree.userData, F = facade.attributes.position
  // The snow showing at (x, y): the nearest leaf's, or none where that leaf shows its underside; null beside the tree.
  const seen = (x, y) => {
    let near = -Infinity, snow = null
    for (let t = 0; t < at.length; t += 3) {
      const [a, b, c] = [at[t], at[t + 1], at[t + 2]]
      if (part[a] !== 2) continue
      const ax = P.getX(a), ay = P.getY(a), ux = P.getX(b) - ax, uy = P.getY(b) - ay, vx = P.getX(c) - ax, vy = P.getY(c) - ay, area = ux * vy - uy * vx
      if (Math.abs(area) < 1e-6) continue
      const v = ((x - ax) * vy - (y - ay) * vx) / area, w = (ux * (y - ay) - uy * (x - ax)) / area
      if (v < 0 || w < 0 || v + w > 1) continue
      const mix = (of) => of(a) * (1 - v - w) + of(b) * v + of(c) * w, z = mix((i) => P.getZ(i))
      if (z > near) { near = z; snow = area > 0 ? mix((i) => S.getX(i)) : 0 }
    }
    return snow
  }
  const crown = facade.attributes.texLayer.getX(0), snow = Float32Array.from({ length: F.count }, (_, i) => {
    if (facade.attributes.texLayer.getX(i) !== crown) return 0
    const near = ROUND.map(([x, y]) => seen(F.getX(i) + x, F.getY(i) + y)).filter((k) => k !== null)
    return near.length ? near.reduce((sum, k) => sum + k, 0) / near.length : 0
  })
  tree.dispose()
  const index = [...facade.index.array]
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = index.slice(t, t + 3)
    if ((F.getX(b) - F.getX(a)) * (F.getY(c) - F.getY(a)) < (F.getY(b) - F.getY(a)) * (F.getX(c) - F.getX(a))) { index[t + 1] = c; index[t + 2] = b }
  }
  facade.setIndex(index)
  facade.setAttribute('aSnow', new THREE.BufferAttribute(snow, 1))
  return facade
}
