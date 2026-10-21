/**
 * Procedural trees built from primitives and the flora tiles (design/pocket/flora/species.md, "First
 * mesh pass"): a lofted trunk, a generated crown (flora-foliage.js) or frond scoops, and hanging
 * vine cards that turn about their own vertical axis to face the camera in the vertex shader. All
 * in metres, base at the origin. Runs in the browser; the review page is tmp/flora-review.html.
 */

import * as THREE from 'three'
import { cornerOcclusion } from './flora-paint.js'
import { foliageBlob } from './flora-foliage.js'

function mulberry32(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l] }

/**
 * A tube through `spine` points, each ring's radius `radius(i, angle)`. Rings are framed by parallel
 * transport so they don't twist; u wraps a whole number of tiles round the mean girth, so the seam
 * closes, and v is arc length, so the tile's vertical runs along the tube.
 */
function tube(spine, radius, { sides, tileMetres }) {
  let girth = 0
  for (let i = 0; i < spine.length; i++) girth += 2 * Math.PI * radius(i, 0)
  const repeats = Math.max(1, Math.round(girth / spine.length / tileMetres))
  const pos = [], nrm = [], uv = [], idx = []
  let side = [1, 0, 0], along = 0
  for (let i = 0; i < spine.length; i++) {
    const t = norm(sub(spine[Math.min(i + 1, spine.length - 1)], spine[Math.max(i - 1, 0)]))
    side = norm(sub(side, t.map((x) => x * (side[0] * t[0] + side[1] * t[1] + side[2] * t[2]))))
    const up = cross(t, side)
    if (i > 0) along += Math.hypot(...sub(spine[i], spine[i - 1]))
    for (let j = 0; j <= sides; j++) {
      const a = (j / sides) * 2 * Math.PI, r = radius(i, a)
      const d = [0, 1, 2].map((k) => Math.cos(a) * side[k] + Math.sin(a) * up[k])
      pos.push(...spine[i].map((x, k) => x + d[k] * r))
      nrm.push(...d)
      uv.push((j / sides) * repeats, along / tileMetres)
    }
  }
  for (let i = 0; i < spine.length - 1; i++) for (let j = 0; j < sides; j++) {
    const a = i * (sides + 1) + j, b = a + sides + 1
    idx.push(a, a + 1, b, a + 1, b + 1, b)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setIndex(idx)
  return g
}

/** A generated crown: foliageBlob round `points`, planar UVs off each face's dominant axis. */
function crown(points, tris, shape, tileMetres) {
  const blob = foliageBlob(Float32Array.from(points), { from: 0, cover: 0, ...shape }).mesh(tris)
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(blob.positions, 3))
  g.setIndex(new THREE.BufferAttribute(blob.indices, 1))
  g.computeVertexNormals()
  const flat = g.toNonIndexed()
  const p = flat.attributes.position.array, uv = new Float32Array((p.length / 3) * 2)
  for (let f = 0; f < p.length / 9; f++) {
    const n = norm(cross(sub(p.slice(f * 9 + 3, f * 9 + 6), p.slice(f * 9, f * 9 + 3)), sub(p.slice(f * 9 + 6, f * 9 + 9), p.slice(f * 9, f * 9 + 3))))
    const ax = Math.abs(n[0]) >= Math.abs(n[1]) && Math.abs(n[0]) >= Math.abs(n[2]) ? 0 : Math.abs(n[1]) >= Math.abs(n[2]) ? 1 : 2
    const [a, b] = ax === 0 ? [2, 1] : ax === 1 ? [0, 2] : [0, 1]
    for (let j = 0; j < 3; j++) { uv[(f * 3 + j) * 2] = p[(f * 3 + j) * 3 + a] / tileMetres; uv[(f * 3 + j) * 2 + 1] = p[(f * 3 + j) * 3 + b] / tileMetres }
  }
  flat.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  return flat
}

/**
 * Parts (non-indexed geometries, one per material slot) to one mesh with a group per slot, shaded
 * by voxel occlusion over all of them together, so the trunk darkens where the crown overhangs it.
 */
function assemble(parts, { depth = 1.5, floor = 0.15 } = {}) {
  const flat = parts.map((p) => (p.geometry.index ? p.geometry.toNonIndexed() : p.geometry))
  const count = flat.reduce((s, g) => s + g.attributes.position.count, 0)
  const pos = new Float32Array(count * 3), nrm = new Float32Array(count * 3), uv = new Float32Array(count * 2)
  const out = new THREE.BufferGeometry()
  let at = 0
  flat.forEach((g, slot) => {
    const n = g.attributes.position.count
    pos.set(g.attributes.position.array, at * 3)
    nrm.set(g.attributes.normal.array, at * 3)
    uv.set(g.attributes.uv.array, at * 2)
    out.addGroup(at, n, slot)
    at += n
  })
  const ao = cornerOcclusion(pos, nrm)
  const col = new Float32Array(count * 3)
  let v = 0
  flat.forEach((g, slot) => {
    for (let i = 0; i < g.attributes.position.count; i++, v++) col.fill(parts[slot].tone * Math.max(floor, ao[v] ** depth), v * 3, v * 3 + 3)
  })
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  out.setAttribute('normal', new THREE.BufferAttribute(nrm, 3))
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  out.setAttribute('color', new THREE.BufferAttribute(col, 3))
  const mats = parts.map((p) => {
    p.map.wrapS = p.map.wrapT = THREE.RepeatWrapping
    p.map.colorSpace = THREE.SRGBColorSpace
    return new THREE.MeshStandardMaterial({ map: p.map, vertexColors: true, roughness: 0.9, side: p.doubleSided ? THREE.DoubleSide : THREE.FrontSide })
  })
  return new THREE.Mesh(out, mats)
}

/**
 * Vertical cards that yaw about their own axis to face the camera, all in one mesh. Each corner's
 * position is on the card's centre line and `offset` is its signed half width, which the vertex
 * shader lays along the horizontal perpendicular to the view. The rest of the tree is untouched.
 */
function hangingCards(cards, map, tileMetres) {
  const pos = [], off = [], uv = [], idx = []
  for (const { top, length, width } of cards) {
    const base = pos.length / 3
    const bottom = [top[0], top[1] - length, top[2]]
    for (const [p, v] of [[top, 0], [bottom, length / tileMetres]]) for (const s of [-1, 1]) {
      pos.push(...p)
      off.push((s * width) / 2)
      uv.push(s < 0 ? 0 : width / tileMetres, v)
    }
    idx.push(base, base + 2, base + 1, base + 1, base + 2, base + 3)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('offset', new THREE.Float32BufferAttribute(off, 1))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(pos.length).fill(0), 3))
  g.setIndex(idx)
  map.wrapS = map.wrapT = THREE.RepeatWrapping
  map.colorSpace = THREE.SRGBColorSpace
  const mat = new THREE.MeshStandardMaterial({ map, roughness: 0.9, color: 0xb8b8b8, side: THREE.DoubleSide })
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float offset;')
      // The model matrix is rotation and uniform scale, so its transpose carries world directions back to model space.
      .replace('#include <beginnormal_vertex>', `
        vec3 toCam = cameraPosition - (modelMatrix * vec4(position, 1.0)).xyz;
        vec3 faceW = normalize(vec3(toCam.x, 0.0, toCam.z));
        vec3 objectNormal = normalize(transpose(mat3(modelMatrix)) * faceW);`)
      .replace('#include <begin_vertex>', `
        vec3 rightM = normalize(transpose(mat3(modelMatrix)) * vec3(faceW.z, 0.0, -faceW.x));
        vec3 transformed = position + rightM * offset;`)
  }
  return new THREE.Mesh(g, mat)
}

const tris = (mesh) => (mesh.geometry.index ? mesh.geometry.index.count : mesh.geometry.attributes.position.count) / 3

/**
 * Strangler fig: a crooked hourglass trunk, a broad folded crown, and vine cards hanging from the
 * crown's underside to the ground.
 */
export function strangler({ bark, leaf, vine, seed = 3, crownTris = 2000, vines = 9, heightM = 20, barkTile = 2.5, leafTile = 3, vineTile = 1.5, crownShape = {} }) {
  const rand = mulberry32(seed)
  const top = heightM * 0.6, rings = 10, sides = 10
  const lean = [(rand() - 0.5) * 1.2, (rand() - 0.5) * 1.2]
  const spine = Array.from({ length: rings }, (_, i) => {
    const t = i / (rings - 1)
    return [lean[0] * t + (rand() - 0.5) * 0.7, t * top, lean[1] * t + (rand() - 0.5) * 0.7]
  })
  // Hourglass: a flared foot, a waist under half way, swelling again into the crown; lumps per ring and angle.
  const bumps = Array.from({ length: rings }, () => [rand() * 6.28, rand() * 6.28, 0.12 + rand() * 0.12])
  const radius = (i, a) => {
    const t = i / (rings - 1)
    const r = 1.6 + 2.0 * Math.exp(-t * 8) + 1.2 * Math.max(0, t - 0.45) ** 1.5 * 3
    const [p1, p2, amp] = bumps[i]
    return r * (1 + amp * Math.sin(2 * a + p1) + amp * 0.6 * Math.sin(3 * a + p2))
  }
  const trunk = tube(spine, radius, { sides, tileMetres: barkTile })

  // The crown wraps a cloud of points filling a dome over the trunk top.
  const pts = [...spine[rings - 1]]
  const centre = [spine[rings - 1][0], heightM * 0.68, spine[rings - 1][2]], reach = heightM * 0.33
  for (let i = 0; i < 60; i++) {
    const a = rand() * 6.28, d = Math.sqrt(rand()) * reach
    pts.push(centre[0] + Math.cos(a) * d, centre[1] + rand() * heightM * 0.2 * Math.sqrt(1 - (d / reach) ** 2), centre[2] + Math.sin(a) * d)
  }
  const leaves = crown(pts, crownTris, { radius: 2.2, fold: 1.1, foldScale: 3, round: 0.7, cell: 0.5, ...crownShape }, leafTile)

  // Each vine drops from the crown's underside, found as the lowest crown vertex near its foot.
  const lp = leaves.attributes.position.array
  const underside = (x, z) => {
    let y = Infinity
    for (let i = 0; i < lp.length; i += 3) if (Math.hypot(lp[i] - x, lp[i + 2] - z) < 0.8) y = Math.min(y, lp[i + 1])
    return y
  }
  const cards = []
  for (let tries = 0; cards.length < vines && tries < vines * 20; tries++) {
    const a = rand() * 6.28, d = reach * (0.25 + rand() * 0.55)
    const x = centre[0] + Math.cos(a) * d, z = centre[2] + Math.sin(a) * d, y = underside(x, z)
    if (!Number.isFinite(y)) continue
    // Most reach the ground and root there; a few still hang free.
    const length = (y + 0.3) * (rand() < 0.7 ? 1 : 0.4 + rand() * 0.4)
    cards.push({ top: [x, y + 0.3, z], length, width: 0.25 + rand() * 0.25 })
  }

  const body = assemble([{ geometry: trunk, map: bark, tone: 0.85 }, { geometry: leaves, map: leaf, tone: 1, doubleSided: true }])
  const hang = hangingCards(cards, vine, vineTile)
  const group = new THREE.Group()
  group.add(body, hang)
  return { object: group, tris: { trunk: tris({ geometry: trunk }), crown: tris({ geometry: leaves }), vines: tris(hang) } }
}

/**
 * Palm: a curved tapering trunk and a crown of frond scoops. Each frond is 12 triangles, six either
 * side of its midrib, tapering to the midrib at stem and tip, its edges lifted into a scoop; the
 * frond tile's midrib runs down the middle of u.
 */
export function palm({ bark, frond, seed = 5, heightM = 10, fronds = 18, barkTile = 1.2, frondTile = 1.5 }) {
  const rand = mulberry32(seed)
  const rings = 12, top = heightM * 0.82, bend = heightM * 0.12, yaw = rand() * 6.28
  const spine = Array.from({ length: rings }, (_, i) => {
    const t = i / (rings - 1), x = bend * t * t
    return [Math.cos(yaw) * x, t * top, Math.sin(yaw) * x]
  })
  const trunk = tube(spine, (i) => { const t = i / (rings - 1); return heightM * (0.018 + 0.02 * Math.exp(-t * 10) - 0.004 * t) }, { sides: 8, tileMetres: barkTile })

  const head = spine[rings - 1]
  const pos = [], uv = [], idx = []
  for (let f = 0; f < fronds; f++) {
    const a = (f / fronds) * 6.28 + yaw + (rand() - 0.5) * 0.3
    // Young fronds stand up, old ones droop; the order round the crown mixes them.
    const age = ((f * 7) % fronds) / fronds
    const elev = 0.95 - age * 0.9 + (rand() - 0.5) * 0.2
    const L = heightM * (0.5 + rand() * 0.1), W = L * 0.1, droop = L * (0.55 + age * 0.5)
    const dir = [Math.cos(a) * Math.cos(elev), Math.sin(elev), Math.sin(a) * Math.cos(elev)]
    const lateral = norm([-Math.sin(a), 0, Math.cos(a)])
    const at = (t) => [0, 1, 2].map((k) => head[k] + dir[k] * L * t - (k === 1 ? droop * t * t : 0))
    const base = pos.length / 3
    // Midrib S0..S4, then each side's three edge points at t = 0.25, 0.5, 0.75.
    const ts = [0, 0.25, 0.5, 0.75, 1]
    for (const t of ts) { pos.push(...at(t)); uv.push(0.5, (t * L) / frondTile) }
    for (const s of [-1, 1]) for (const t of ts.slice(1, 4)) {
      const w = W * Math.sin(Math.PI * t) ** 0.8
      const p = at(t)
      pos.push(p[0] + lateral[0] * s * w, p[1] + w * 0.35, p[2] + lateral[2] * s * w)
      uv.push(s < 0 ? 0 : 1, (t * L) / frondTile)
    }
    for (const [s, e] of [[-1, base + 5], [1, base + 8]]) {
      // Edge polyline shares the midrib's ends: S0, E1, E2, E3, S4.
      const E = [base, e, e + 1, e + 2, base + 4]
      for (let i = 0; i < 4; i++) {
        const q = [base + i, base + i + 1, E[i + 1], E[i]]
        const tri = (x, y, z) => (s < 0 ? idx.push(x, y, z) : idx.push(x, z, y))
        if (i > 0) tri(q[0], q[1], q[3])
        if (i < 3) tri(q[1], q[2], q[3])
      }
    }
  }
  const leaves = new THREE.BufferGeometry()
  leaves.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  leaves.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  leaves.setIndex(idx)
  leaves.computeVertexNormals()
  const body = assemble([{ geometry: trunk, map: bark, tone: 0.9 }, { geometry: leaves, map: frond, tone: 1, doubleSided: true }], { depth: 0.8 })
  const group = new THREE.Group()
  group.add(body)
  return { object: group, tris: { trunk: tris({ geometry: trunk }), fronds: idx.length / 3 } }
}
