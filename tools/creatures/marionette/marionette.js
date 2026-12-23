// The marionette far creature (design/pocket/wildlife/far-creatures.md): every species is rows of a table read by ONE InstancedMesh of loose quads.
import * as THREE from 'three'
import { FADE_FRAGMENT, IGN_GLSL } from '/src/material.js'

export const QUADS = 32 // in the shared mesh; a species' unused ones collapse
const COLS = 8
const ROUND = 1, END = 2, FLAT = 3, ANGLED = 4, HEAD = 5
const SS = 4
const BUMP = 2 // a picture's directions are kept at 1/BUMP of its width

const v3 = (a) => new THREE.Vector3(...a)
const { clamp } = THREE.MathUtils

// ---- which bones make which part ------------------------------------------------------------

/** `[{ name, joints, A, jA, B, jB, kind, order, ends }]` from a rig's own groupings: the rule is the same for every body, and no body plan is named. A rig with `parts` names its own, `[{ name, joints, to, ... }]`, `to` the joint each runs to (null: a head). With `whole` the limbs of no group stay in one piece, which a body too rich for the shared mesh falls back on. */
export function partsOf(rig, whole = false) {
  const J = rig.joints
  const ix = new Map(J.map((j, i) => [j.name, i]))
  const at = (n) => v3(J[ix.get(n)].at)
  const kids = (n) => J.filter((j) => j.parent === ix.get(n)).map((j) => j.name)
  const used = new Set()
  const parts = []
  const add = (name, joints, B, jB, opt = {}) => {
    joints.forEach((n) => used.add(n))
    const last = joints.at(-1)
    if (!B) B = J[ix.get(last)].tip ? v3(J[ix.get(last)].tip) : kids(last).length ? at(kids(last)[0]) : null
    const A = at(joints[0])
    if (!B || B.distanceTo(A) < 1e-3) B = joints.length > 1 ? at(last) : A.clone().add(new THREE.Vector3(0.05, 0, 0))
    parts.push({ name, joints: joints.map((n) => ix.get(n)), A, jA: ix.get(joints[0]), B, jB: ix.get(jB ?? last), kind: 'round', order: 1, ends: false, ...opt })
  }
  // A chain in pieces, `cuts` the index each piece starts at.
  const chain = (name, c, cuts, opt, shareEdge = false) => cuts.forEach((s, i) => {
    const e = cuts[i + 1] ?? c.length
    add(`${name}${i}`, c.slice(s, e), e < c.length ? at(c[e]) : null, shareEdge && e < c.length ? c[e] : null, opt)
  })
  if (rig.parts) {
    for (const { name, joints, to, ...opt } of rig.parts) add(name, joints, to && at(to), to && joints.includes(to) ? to : null, opt)
    const stray = J.find((j) => !used.has(j.name))
    if (stray) throw new Error(`joint ${stray.name} is in no part`)
    return parts
  }
  const { spine, head, tail, legs, wings, arms, ripple } = rig
  if (spine.length) add('torso', spine, head.length ? at(head[0]) : null, null, { order: 1, ends: true, core: true })
  // Rigs often hang the face on the last neck bone, so a head of three bones or more takes that one too.
  const cutAt = head.length > 2 ? head.length - 2 : head.length - 1
  if (cutAt > 0) add('neck', head.slice(0, cutAt), at(head[cutAt]), null, { order: 2, kind: 'turns' })
  // Antlers and crests would make a head look flat; it always turns.
  if (head.length) add('head', head.slice(cutAt), null, null, { order: 3, ends: true, kind: 'head' })
  // With no spine the tail is the body.
  if (tail.length) chain('tail', tail, spine.length ? (tail.length > 2 ? [0, Math.ceil(tail.length / 2)] : [0]) : tail.map((_, i) => i), { order: spine.length ? 0 : 1, ends: !spine.length, core: !spine.length })
  legs.forEach((c, i) => chain(`leg${i}.`, c, c.length === 4 && legs.length >= 6 ? [0, 2] : c.length > 1 ? [0, 1] : [0], { order: 1.5 }))
  arms.forEach((c, i) => chain(`arm${i}.`, c, c.length > 1 ? [0, 1] : [0], { order: 2 }))
  wings.forEach((c, i) => chain(`wing${i}.`, c, wings.length > 4 && c.length > 1 ? [0, 1] : c.map((_, k) => k), { kind: 'flat', order: 0.5, limb: `wing${i}` }, true))
  // A row of many little legs, a joint each, moves as a few flat panels, each on its middle leg's bone. A jointed leg among them is a limb, below.
  for (const s of ['.L', '.R']) {
    const row = ripple.filter((n) => n.endsWith(s) && !ripple.includes(J[J[ix.get(n)].parent]?.name) && J[ix.get(n)].tip)
    const n = Math.round(row.length / 3.5)
    for (let k = 0; k < n; k++) {
      const g = row.slice(Math.round((k * row.length) / n), Math.round(((k + 1) * row.length) / n))
      const mid = g[g.length >> 1]
      add(`legs${k}${s}`, g, v3(J[ix.get(mid)].tip), mid, { kind: 'flat', order: 1.5, A: at(mid), jA: ix.get(mid) })
    }
  }
  // Bones the rig put in no group: each chain of them is a limb, a lone one a body lump.
  for (const j of J) {
    if (used.has(j.name)) continue
    const c = [j.name]
    for (let n = kids(j.name); n.length === 1 && !used.has(n[0]); n = kids(n[0])) c.push(n[0])
    chain(`${j.name}.`, c, c.length > 1 && !whole ? [0, 1] : [0], { order: 1.2, ends: c.length === 1, core: c.length === 1 })
  }
  // A part takes a quad, and one more for its ends.
  if (!whole && parts.length + parts.filter((p) => p.ends).length > QUADS) return partsOf(rig, true)
  return parts
}

/** Smallest principal axis of the points, and the ratio of the smallest spread to the middle one. */
function flatness(P, verts) {
  const c = new THREE.Vector3(), p = new THREE.Vector3()
  for (const v of verts) c.add(p.fromArray(P, v * 3))
  c.divideScalar(verts.length)
  const m = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], V = [[1, 0, 0], [0, 1, 0], [0, 0, 1]]
  for (const v of verts) { const d = p.fromArray(P, v * 3).sub(c).toArray(); for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) m[a][b] += d[a] * d[b] / verts.length }
  for (let it = 0; it < 24; it++) for (const [a, b] of [[0, 1], [0, 2], [1, 2]]) {
    if (Math.abs(m[a][b]) < 1e-14) continue
    const th = 0.5 * Math.atan2(2 * m[a][b], m[a][a] - m[b][b]), co = Math.cos(th), si = Math.sin(th)
    for (let k = 0; k < 3; k++) { const x = m[k][a], y = m[k][b]; m[k][a] = co * x + si * y; m[k][b] = co * y - si * x }
    for (let k = 0; k < 3; k++) { const x = m[a][k], y = m[b][k]; m[a][k] = co * x + si * y; m[b][k] = co * y - si * x }
    for (let k = 0; k < 3; k++) { const x = V[k][a], y = V[k][b]; V[k][a] = co * x + si * y; V[k][b] = co * y - si * x }
  }
  const e = [0, 1, 2].map((i) => ({ s: Math.sqrt(Math.max(m[i][i], 0)), v: new THREE.Vector3(V[0][i], V[1][i], V[2][i]) })).sort((x, y) => x.s - y.s)
  return { normal: e[0].v.normalize(), ratio: e[0].s / Math.max(e[1].s, 1e-6) }
}

// ---- the photographs -----------------------------------------------------------------------------

/** `material` coloured from layer `uLayer.value` of the array `uSkins.value`, or from its varying `vLook`. */
export function wearSkins(material, texture, varying = null) {
  const before = material.onBeforeCompile, key = material.customProgramCacheKey?.() ?? ''
  const uniforms = { uSkins: { value: texture }, uLayer: { value: 0 } }
  material.onBeforeCompile = (s, r) => {
    before.call(material, s, r)
    Object.assign(s.uniforms, uniforms)
    if (varying) s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aLook;\nflat varying float vLook;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLook = aLook;')
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform highp sampler2DArray uSkins;\n${varying ? 'flat varying float vLook;' : 'uniform float uLayer;'}`)
      .replace('#include <map_fragment>', `diffuseColor *= texture( uSkins, vec3( vMapUv, ${varying ? 'vLook' : 'uLayer'} ) );`)
  }
  material.customProgramCacheKey = () => `${key}-skins-${Boolean(varying)}`
  return uniforms
}

const LINEAR = Float32Array.from({ length: 256 }, (_, i) => new THREE.Color().setRGB(i / 255, 0, 0, THREE.SRGBColorSpace).r)
const _c = new THREE.Color()
const toByte = (v) => Math.round(_c.setRGB(v, 0, 0).getRGB(_c, THREE.SRGBColorSpace).r * 255)

/** Grow the filled texels of an n x n picture over its empty ones, and fill what is still empty with `rest`. */
function spread(out, have, n, rest) {
  for (let pass = 0; pass < 6; pass++) {
    const add = []
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      if (have[y * n + x]) continue
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const X = x + dx, Y = y + dy
        if (X < 0 || Y < 0 || X >= n || Y >= n || !have[Y * n + X]) continue
        add.push([y * n + x, Y * n + X]); break
      }
    }
    for (const [to, from] of add) out.set(out.subarray(from * 4, from * 4 + 3), to * 4)
    for (const [to] of add) have[to] = 1
  }
  for (let i = 0; i < n * n; i++) if (!have[i]) out.set(rest, i * 4)
  return out
}

class Studio {
  constructor(renderer, atlas, px) {
    this.r = renderer
    this.px = px
    this.layers = []
    this.rt = new THREE.WebGLRenderTarget(px * SS, px * SS, { colorSpace: THREE.SRGBColorSpace, generateMipmaps: false })
    this.scene = new THREE.Scene()
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ map: atlas, side: THREE.DoubleSide, toneMapped: false }))
    this.mesh.frustumCulled = false
    this.scene.add(this.mesh)
    this.plain = this.mesh.material
    this.skinned = new THREE.MeshBasicMaterial({ map: atlas, side: THREE.DoubleSide, toneMapped: false })
    this.skins = wearSkins(this.skinned, null)
    this.facing = new THREE.MeshNormalMaterial({ side: THREE.DoubleSide })
    this.facingRt = new THREE.WebGLRenderTarget(px * SS, px * SS, { generateMipmaps: false })
    this.bumps = []
    this.takes = []
    this.raw = new Uint8Array((px * SS) ** 2 * 4)
  }

  /** Everything `build` photographs, once for each of the body's looks in turn: every look's block of pictures is laid out alike, so an instance picks its look by an offset. Returns the block's length. */
  eachLook(skins, build) {
    const first = this.layers.length
    this.takes = []
    this.mesh.material = skins ? this.skinned : this.plain
    if (skins) { this.skins.uSkins.value = skins.texture; this.skins.uLayer.value = skins.looks[0].layer }
    build()
    const block = this.layers.length - first, takes = this.takes.slice()
    for (const { layer } of skins?.looks.slice(1) ?? []) {
      this.skins.uLayer.value = layer
      for (const take of takes) this.shoot(...take)
    }
    return block
  }

  /** One picture of `geometry` looking along -n with `up` upward, about origin `o`: pushes a layer, returns its rectangle [t0, t1, s0, s1] along up and right. */
  shoot(geometry, o, n, up, rect = null) {
    const right = new THREE.Vector3().crossVectors(up, n)
    const P = geometry.attributes.position.array, idx = geometry.index.array, p = new THREE.Vector3()
    if (!rect) {
      rect = [Infinity, -Infinity, Infinity, -Infinity]
      for (const v of idx) {
        p.fromArray(P, v * 3).sub(o)
        const t = p.dot(up), s = p.dot(right)
        rect[0] = Math.min(rect[0], t); rect[1] = Math.max(rect[1], t); rect[2] = Math.min(rect[2], s); rect[3] = Math.max(rect[3], s)
      }
      const pad = 0.03 * Math.max(rect[1] - rect[0], rect[3] - rect[2])
      rect = [rect[0] - pad, rect[1] + pad, rect[2] - pad, rect[3] + pad]
    }
    // Square texels: the rectangle sits centred in the tile, and the shader reads only its share.
    const half = Math.max(rect[1] - rect[0], rect[3] - rect[2]) / 2
    const ct = (rect[0] + rect[1]) / 2, cs = (rect[2] + rect[3]) / 2
    const cam = new THREE.OrthographicCamera(-half, half, half, -half, 0.01, 40)
    cam.position.copy(o).addScaledVector(up, ct).addScaledVector(right, cs).addScaledVector(n, 20)
    cam.matrixAutoUpdate = false
    cam.matrix.makeBasis(right, up, n).setPosition(cam.position)
    cam.updateMatrixWorld(true)
    this.mesh.geometry = geometry
    this.#photograph(this.rt, cam)
    this.layers.push(this.#shrink())
    const worn = this.mesh.material
    this.mesh.material = this.facing
    this.#photograph(this.facingRt, cam)
    this.mesh.material = worn
    this.bumps.push(this.#shrinkFacing())
    this.takes.push([geometry, o, n, up, rect])
    return rect
  }

  #photograph(rt, cam) {
    const { r, px } = this, c0 = r.getClearColor(new THREE.Color()), a0 = r.getClearAlpha()
    r.setRenderTarget(rt)
    r.setClearColor(0, 0)
    r.clear()
    r.render(this.scene, cam)
    r.readRenderTargetPixels(rt, 0, 0, px * SS, px * SS, this.raw)
    r.setRenderTarget(null)
    r.setClearColor(c0, a0)
  }

  /** The surface directions in the picture's own frame (right, up, toward the viewer), box-filtered. */
  #shrinkFacing() {
    const { px, raw } = this, n = px / BUMP, step = SS * BUMP, big = px * SS, out = new Uint8Array(n * n * 4), have = new Uint8Array(n * n)
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const sum = [0, 0, 0]
      let a = 0
      for (let j = 0; j < step; j++) for (let i = 0; i < step; i++) { const k = ((y * step + j) * big + x * step + i) * 4; if (raw[k + 3] > 127) { for (let c = 0; c < 3; c++) sum[c] += raw[k + c]; a++ } }
      if (a) { for (let c = 0; c < 3; c++) out[(y * n + x) * 4 + c] = Math.round(sum[c] / a); have[y * n + x] = 1 }
    }
    return spread(out, have, n, [128, 128, 255])
  }

  /** Box-filter the supersampled shot in linear light, colour by coverage, then spread colour over every clear texel so mips never darken. */
  #shrink() {
    const { px, raw } = this, out = new Uint8Array(px * px * 4), big = px * SS
    const have = new Uint8Array(px * px)
    let ar = 0, ag = 0, ab = 0, an = 0
    for (let y = 0; y < px; y++) for (let x = 0; x < px; x++) {
      let r = 0, g = 0, b = 0, a = 0
      for (let j = 0; j < SS; j++) for (let i = 0; i < SS; i++) { const k = ((y * SS + j) * big + x * SS + i) * 4; if (raw[k + 3] > 127) { r += LINEAR[raw[k]]; g += LINEAR[raw[k + 1]]; b += LINEAR[raw[k + 2]]; a++ } }
      const o = (y * px + x) * 4
      if (a) { out[o] = toByte(r / a); out[o + 1] = toByte(g / a); out[o + 2] = toByte(b / a); have[y * px + x] = 1; ar += r; ag += g; ab += b; an += a }
      out[o + 3] = Math.min(1, (a / (SS * SS)) * 1.5) * 255 // a stem half a texel wide must survive the alpha test
    }
    return spread(out, have, px, an ? [toByte(ar / an), toByte(ag / an), toByte(ab / an)] : [0, 0, 0])
  }

  /** `[colours, directions]`, a layer a picture. */
  textures(renderer) {
    const { px, layers } = this
    const max = renderer.capabilities.isWebGL2 ? renderer.getContext().getParameter(renderer.getContext().MAX_ARRAY_TEXTURE_LAYERS) : 0
    if (layers.length > max) throw new Error(`${layers.length} pictures, this device holds ${max}`)
    this.rt.dispose()
    this.facingRt.dispose()
    return [this.#array(layers, px, THREE.SRGBColorSpace), this.#array(this.bumps, px / BUMP, THREE.NoColorSpace)]
  }

  #array(layers, px, colorSpace) {
    const data = new Uint8Array(layers.length * px * px * 4)
    layers.forEach((l, i) => data.set(l, i * px * px * 4))
    const t = new THREE.DataArrayTexture(data, px, px, layers.length)
    t.colorSpace = colorSpace
    t.minFilter = THREE.LinearMipmapLinearFilter
    t.magFilter = THREE.LinearFilter
    t.generateMipmaps = true
    t.anisotropy = 4
    t.needsUpdate = true
    return t
  }
}

const orth = (v, a) => v.clone().addScaledVector(a, -v.dot(a)).normalize()

/** Build one species: returns `{ rows, info }`, rows an array of Float32 table rows. */
function buildSpecies(studio, { body, rig, geometry: g }, flatRatio) {
  const P = g.attributes.position.array, W = g.attributes.aWeight.array, JT = g.attributes.aJoint.array, idx = g.index.array
  const n = P.length / 3
  const parts = partsOf(rig)
  const partOf = new Int16Array(rig.joints.length).fill(-1)
  parts.forEach((p, i) => p.joints.forEach((j) => { partOf[j] = i }))
  const share = parts.map(() => new Float32Array(n))
  const main = new Int16Array(n)
  for (let v = 0; v < n; v++) {
    for (let k = 0; k < 4; k++) if (W[v * 4 + k]) share[partOf[JT[v * 4 + k]]][v] += W[v * 4 + k] / 255
    main[v] = parts.reduce((b, _, i) => (share[i][v] > share[b][v] ? i : b), 0)
  }
  const rows = [], info = [], first = studio.layers.length
  const row = (A, jA, B, jB, ref, mode, rects, layer, len, bias, solo) => {
    const r = new Float32Array(COLS * 4)
    r.set([A.x, A.y, A.z, jA, B.x, B.y, B.z, jB, ref.x, ref.y, ref.z, mode])
    rects.forEach((q, i) => r.set(q, 12 + i * 4))
    r.set([layer, len, bias, solo ? -body.sizeM : body.sizeM], 28) // negative: end and side pictures take turns
    rows.push(r)
  }
  const cut = parts.map((_, i) => {
    const tri = []
    for (let t = 0; t < idx.length; t += 3) {
      const vs = [idx[t], idx[t + 1], idx[t + 2]]
      // The core keeps what it shares with its limbs, so no hole opens where one was cut away; a limb takes only its own, or its scraps would hide the core.
      if (vs.some((v) => main[v] === i || (parts[i].core && share[i][v] > 0.08))) tri.push(...vs)
    }
    return { tri, ...(tri.length ? flatness(P, [...new Set(tri)]) : { ratio: 1 }) }
  })
  parts.forEach((p, i) => {
    const { tri, normal, ratio } = cut[i]
    if (!tri.length) return
    // A wing is flat as a whole; a curtain of tentacles in the same rig slot is not, and turns.
    const flat = p.limb ? parts.some((o, k) => o.limb === p.limb && cut[k].ratio < 0.4) : p.kind === 'flat' ? ratio < 0.6 : p.kind === 'round' && ratio < flatRatio
    const part = new THREE.BufferGeometry()
    part.setAttribute('position', g.attributes.position)
    part.setAttribute('normal', g.attributes.normal)
    part.setAttribute('uv', g.attributes.uv)
    part.setIndex(tri)
    let a = p.B.clone().sub(p.A)
    if (flat) { const q = a.clone().addScaledVector(normal, -a.dot(normal)); if (q.length() > 0.2 * a.length()) a = q }
    const len = p.B.distanceTo(p.A)
    a.normalize()
    // Depth only: a turning part hides what is behind its front surface, not behind its middle.
    const off = new THREE.Vector3(), c = new THREE.Vector3(), own = [...new Set(tri)]
    for (const v of own) c.add(off.fromArray(P, v * 3))
    c.divideScalar(own.length)
    const ax = p.kind === 'head' ? new THREE.Vector3(0, 1, 0) : a
    const radii = own.map((v) => { off.fromArray(P, v * 3).sub(c); return off.addScaledVector(ax, -off.dot(ax)).length() }).sort((x, y) => x - y)
    const radius = radii[Math.floor(radii.length * (p.kind === 'head' ? 0.75 : 0.5))]
    // Capped on a limb: a jelly's curtain is as wide as its bell, and the far one would come through the front.
    const bias = p.order * 0.004 * body.sizeM + (flat ? 0 : p.limb ? Math.min(radius, 0.05 * body.sizeM) : radius)
    if (flat) {
      const nn = orth(normal, a)
      const layer = studio.layers.length
      const rects = [studio.shoot(part, p.A, nn, a), studio.shoot(part, p.A, nn.clone().negate(), a)]
      row(p.A, p.jA, p.A.clone().add(a), p.jB, nn, FLAT, rects, layer, 1, bias)
      info.push(`${p.name} flat ${ratio.toFixed(2)}`)
      return
    }
    if (p.kind === 'head') {
      // A head turns about its own upright, not its snout, from 8 sides, with its top and underside for steep views.
      const up = new THREE.Vector3(0, 1, 0), fwd = new THREE.Vector3(1, 0, 0), q = new THREE.Vector3(), rect = [Infinity, -Infinity, 0, 0]
      const o = new THREE.Vector3(), lo = new THREE.Vector3(Infinity, Infinity, Infinity), hi = lo.clone().negate()
      for (const v of own) { q.fromArray(P, v * 3); lo.min(q); hi.max(q) }
      o.addVectors(lo, hi).multiplyScalar(0.5)
      for (const v of own) { q.fromArray(P, v * 3).sub(o); rect[0] = Math.min(rect[0], q.y); rect[1] = Math.max(rect[1], q.y); rect[3] = Math.max(rect[3], Math.hypot(q.x, q.z)) }
      rect[2] = -rect[3]
      let layer = studio.layers.length
      const across = new THREE.Vector3().crossVectors(up, fwd)
      for (let k = 0; k < 8; k++) studio.shoot(part, o, fwd.clone().multiplyScalar(Math.cos((k * Math.PI) / 4)).addScaledVector(across, Math.sin((k * Math.PI) / 4)), up, rect)
      const top = o.clone().add(up)
      row(o, p.jA, top, p.jA, fwd, HEAD, [rect], layer, 1, bias, true)
      layer = studio.layers.length
      const e = [studio.shoot(part, o, up, fwd), studio.shoot(part, o, up.clone().negate(), fwd)]
      row(o, p.jA, top, p.jA, fwd, END, [...e, [-0.5, -0.5, 0, 0]], layer, 1, bias, true)
      info.push(`${p.name} 8 sides`, `${p.name} top`)
      return
    }
    const ref = Math.abs(a.z) < 0.9 ? orth(new THREE.Vector3(0, 0, 1), a) : orth(new THREE.Vector3(1, 0, 0), a)
    const ref2 = new THREE.Vector3().crossVectors(a, ref)
    let layer = studio.layers.length
    const rects = [ref, ref2, ref.clone().negate(), ref2.clone().negate()].map((d) => studio.shoot(part, p.A, d, a))
    row(p.A, p.jA, p.B, p.jB, ref, ROUND, rects, layer, len, bias)
    info.push(`${p.name} round ${ratio.toFixed(2)}`)
    if (!p.ends) return
    const up = Math.abs(a.y) < 0.8 ? orth(new THREE.Vector3(0, 1, 0), a) : orth(new THREE.Vector3(1, 0, 0), a)
    layer = studio.layers.length
    const e = [studio.shoot(part, p.A, a, up), studio.shoot(part, p.A, a.clone().negate(), up)]
    row(p.A, p.jA, p.B, p.jB, up, END, [...e, [rects[0][0], rects[0][1], 0, 0]], layer, len, bias)
    info.push(`${p.name} end`)
  })
  if (rows.length > QUADS) throw new Error(`${rows.length} quads, the shared mesh has ${QUADS}: ${info.join(', ')}`)
  return { rows, info, parts: parts.length, tiles: studio.layers.slice(first) }
}

/** The angled still card, in the same pool: one quad, the idle pose photographed from 8 headings. */
function buildAngled(studio, posed, body) {
  posed.computeBoundingBox()
  const b = posed.boundingBox, r = Math.max(Math.hypot(b.max.x, b.max.z), Math.hypot(b.min.x, b.min.z))
  const o = new THREE.Vector3(0, 0, 0), layer = studio.layers.length
  const rect = [b.min.y - 0.02, b.max.y + 0.02, -r, r]
  for (let k = 0; k < 8; k++) { const h = (k * Math.PI) / 4; studio.shoot(posed, o, new THREE.Vector3(Math.cos(h), 0, Math.sin(h)), new THREE.Vector3(0, 1, 0), rect) }
  const q = new Float32Array(COLS * 4)
  q.set([0, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0, ANGLED, ...rect], 0)
  q.set([layer, 1, 0, body.sizeM], 28)
  return { rows: [q], info: ['8 angles'], parts: 1 }
}

// ---- the one pool ---------------------------------------------------------------------------------

const VERT = /* glsl */ `
  uniform highp sampler2D uPose;
  uniform highp sampler2D uTable;
  attribute vec4 aInstA;
  attribute vec3 aKind; // the table's block of rows, the first picture of the look it wears, and its dissolve
  flat varying float vPropFade;
  varying vec2 vMUv;
  flat varying float vMLayer;
  flat varying vec3 vMUp;
  flat varying vec3 vMOut;
  vec4 mTexel( float i ) { int n = int( i ); int w = textureSize( uPose, 0 ).x; return texelFetch( uPose, ivec2( n % w, n / w ), 0 ); }
  vec3 mRot( vec4 q, vec3 v ) { vec3 t = 2.0 * cross( q.xyz, v ); return v + q.w * t + cross( q.xyz, t ); }
  // The bone's pose this moment: aInstA = ( first texel, frames (negative: plays once), frame position, joints ).
  void mBone( float j, out vec4 q, out vec3 t ) {
    float frames = abs( aInstA.y ), f0 = floor( aInstA.z );
    float f1 = aInstA.y > 0.0 ? mod( f0 + 1.0, frames ) : min( f0 + 1.0, frames - 1.0 );
    float u = aInstA.z - f0, b0 = aInstA.x + f0 * aInstA.w * 2.0 + j * 2.0, b1 = aInstA.x + f1 * aInstA.w * 2.0 + j * 2.0;
    vec4 qa = mTexel( b0 ), qb = mTexel( b1 );
    q = normalize( mix( qa, dot( qa, qb ) < 0.0 ? - qb : qb, u ) );
    t = mix( mTexel( b0 + 1.0 ).xyz, mTexel( b1 + 1.0 ).xyz, u );
  }
  vec4 mRow( int c ) { return texelFetch( uTable, ivec2( c, int( aKind.x + 0.5 ) * ${QUADS} + int( position.z + 0.5 ) ), 0 ); }
`
const BODY = /* glsl */ `
  vec3 mFront = vec3( 0.0 );
  vec3 mP = vec3( 0.0 );
  vPropFade = aKind.z;
  vMUv = vec2( 0.0 ); vMLayer = 0.0; vMUp = vec3( 0.0 ); vMOut = vec3( 0.0 );
  vec4 m0 = mRow( 0 ), m1 = mRow( 1 ), m2 = mRow( 2 ), m7 = mRow( 7 );
  vec2 c = position.xy; // 0..1 across and along
  if ( m2.w > 0.5 ) {
    mat3 im = mat3( instanceMatrix );
    vec3 eye = ( cameraPosition - instanceMatrix[ 3 ].xyz ) * im / dot( im[ 0 ], im[ 0 ] ); // hers, in the creature's own frame
    vec4 qA, qB; vec3 tA, tB;
    mBone( m0.w, qA, tA );
    mBone( m1.w, qB, tB );
    vec3 A = mRot( qA, m0.xyz ) + tA, B = mRot( qB, m1.xyz ) + tB;
    vec4 r; vec3 n, up, right; float view = 0.0;
    if ( m2.w < 1.5 || m2.w > 4.5 ) { // ROUND: runs down its bone, spun about it to face her
      vec3 ax = B - A; float len = length( ax ); ax /= max( len, 1e-5 );
      vec3 e = eye - 0.5 * ( A + B );
      vec3 r0 = mRot( qA, m2.xyz ); r0 = normalize( r0 - ax * dot( r0, ax ) );
      vec3 r1 = cross( ax, r0 );
      n = normalize( e - ax * dot( e, ax ) );
      vec2 az = vec2( dot( n, r0 ), dot( n, r1 ) );
      view = abs( az.x ) >= abs( az.y ) ? ( az.x > 0.0 ? 0.0 : 2.0 ) : ( az.y > 0.0 ? 1.0 : 3.0 );
      if ( m2.w > 4.5 ) { view = mod( floor( atan( az.y, az.x ) / 0.78539816 + 0.5 ) + 8.0, 8.0 ); r = mRow( 3 ); }
      else r = mRow( 3 + int( view ) );
      up = ax; right = cross( up, n );
      mP = A + up * mix( r.x, r.y, c.y ) * len / m7.y + right * mix( r.z, r.w, c.x );
      if ( m7.w < 0.0 && abs( dot( normalize( e ), ax ) ) > 0.75 ) mP = A;
    } else if ( m2.w < 2.5 ) { // END: the part seen end-on, square to its bone, which narrows to nothing from the side
      vec3 ax = normalize( B - A );
      vec3 e = normalize( eye - 0.5 * ( A + B ) );
      float f = dot( e, ax ); view = f >= 0.0 ? 0.0 : 1.0;
      n = f >= 0.0 ? ax : - ax;
      up = mRot( qA, m2.xyz ); up = normalize( up - ax * dot( up, ax ) ); right = cross( up, n );
      r = mRow( 3 + int( view ) );
      vec4 ln = mRow( 5 );
      mP = A + ax * mix( ln.x, ln.y, 0.5 + 0.3 * f ) + up * mix( r.x, r.y, c.y ) + right * mix( r.z, r.w, c.x );
      if ( abs( f ) < ( m7.w < 0.0 ? 0.75 : 0.35 ) ) mP = A;
    } else if ( m2.w < 3.5 ) { // FLAT: stays at its bones' own angle, each edge on its own bone
      vec3 nA = mRot( qA, m2.xyz );
      view = dot( eye - A, nA ) >= 0.0 ? 0.0 : 1.0;
      r = mRow( 3 + int( view ) );
      vec3 up0 = m1.xyz - m0.xyz, n0 = view < 0.5 ? m2.xyz : - m2.xyz;
      vec3 rest = m0.xyz + up0 * mix( r.x, r.y, c.y ) + cross( up0, n0 ) * mix( r.z, r.w, c.x );
      mP = c.y < 0.5 ? mRot( qA, rest ) + tA : mRot( qB, rest ) + tB;
      n = view < 0.5 ? nA : - nA; up = mRot( qA, up0 );
    } else { // ANGLED: the whole creature, still, from the nearest of 8 headings
      float h = atan( eye.z, eye.x ) / 0.78539816;
      view = mod( floor( h + 0.5 ) + 8.0, 8.0 );
      n = normalize( vec3( eye.x, 0.0, eye.z ) ); up = vec3( 0.0, 1.0, 0.0 ); right = cross( up, n );
      r = mRow( 3 );
      mP = up * mix( r.x, r.y, c.y ) + right * mix( r.z, r.w, c.x );
    }
    // The frame the picture's directions are in, as the quad stands now.
    vMUp = normalize( normalMatrix * im * up );
    vMOut = normalize( normalMatrix * im * n );
    mFront = mP + normalize( eye - mP ) * m7.z;
    vec2 sz = vec2( r.w - r.z, r.y - r.x );
    vMUv = 0.5 + ( c - 0.5 ) * sz / max( sz.x, sz.y );
    vMLayer = m7.x + view + aKind.y;
  }
`

/** Dither a material by its flat varying `vPropFade`, 1 for solid. Below 1 its size is the share of pixels kept; f and f - 1 keep opposite pixels, so the two halves of a swap cover each once (FADE_FRAGMENT, src/material.js). */
export const dissolves = (fragmentShader) => fragmentShader.replace('#include <common>', `#include <common>\nflat varying float vPropFade;\n${IGN_GLSL}`).replace('#include <alphatest_fragment>', `#include <alphatest_fragment>\n${FADE_FRAGMENT}`)

/** Upload only the first `n` instances of an attribute. */
export function sendFirst(attribute, n) {
  attribute.clearUpdateRanges()
  attribute.addUpdateRange(0, n * attribute.itemSize)
  attribute.needsUpdate = true
}

/** Every source's marionette (kind = its index) and angled card (kind = index + count), one InstancedMesh. A source is `{ body, rig, geometry, skins, posed() }`, `skins` null for a body coloured from `atlas`; without `angled` the cards and `posed` are left out. */
export class Marionettes {
  constructor(renderer, { sources, atlas, pose, px = 64, max = 400, flatRatio = 0.3, angled = true }) {
    const studio = new Studio(renderer, atlas, px)
    const shootAll = (build) => sources.map((s) => { let kind; const block = studio.eachLook(s.skins, () => { kind = build(s) }); return { ...kind, block } })
    this.kinds = shootAll((s) => buildSpecies(studio, s, flatRatio))
    this.pictures = studio.layers.length
    if (angled) this.kinds.push(...shootAll((s) => buildAngled(studio, s.posed(), s.body)))
    const table = new Float32Array(this.kinds.length * QUADS * COLS * 4)
    this.kinds.forEach((k, i) => k.rows.forEach((r, q) => table.set(r, (i * QUADS + q) * COLS * 4)))
    const T = new THREE.DataTexture(table, COLS, this.kinds.length * QUADS, THREE.RGBAFormat, THREE.FloatType)
    T.needsUpdate = true
    const g = new THREE.BufferGeometry(), pos = [], ix = []
    for (let q = 0; q < QUADS; q++) { pos.push(0, 0, q, 1, 0, q, 1, 1, q, 0, 1, q); const b = q * 4; ix.push(b, b + 1, b + 2, b, b + 2, b + 3) }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3))
    g.setIndex(ix)
    this.a = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage)
    this.k = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage)
    g.setAttribute('aInstA', this.a)
    g.setAttribute('aKind', this.k)
    const material = new THREE.MeshLambertMaterial({ alphaTest: 0.42, side: THREE.DoubleSide })
    const [pics, bumps] = studio.textures(renderer)
    material.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { uPose: { value: pose }, uTable: { value: T }, uPics: { value: pics }, uBumps: { value: bumps } })
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${VERT}`).replace('#include <skinbase_vertex>', BODY).replace('#include <skinning_vertex>', 'transformed = mP;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvec4 mF = projectionMatrix * modelViewMatrix * instanceMatrix * vec4( mFront, 1.0 );\ngl_Position.z = mF.z / mF.w * gl_Position.w;')
      s.fragmentShader = dissolves(s.fragmentShader)
        .replace('#include <common>', '#include <common>\nuniform highp sampler2DArray uPics;\nuniform mediump sampler2DArray uBumps;\nvarying vec2 vMUv;\nflat varying float vMLayer;\nflat varying vec3 vMUp;\nflat varying vec3 vMOut;')
        .replace('#include <map_fragment>', 'diffuseColor *= texture( uPics, vec3( vMUv, vMLayer ) );')
        .replace('#include <normal_fragment_begin>', 'vec3 mB = texture( uBumps, vec3( vMUv, vMLayer ) ).xyz * 2.0 - 1.0;\nvec3 normal = normalize( cross( vMUp, vMOut ) * mB.x + vMUp * mB.y + vMOut * mB.z );\nvec3 nonPerturbedNormal = normal;')
    }
    this.mesh = new THREE.InstancedMesh(g, material, max)
    this.mesh.frustumCulled = false
    this.mesh.count = 0
    this.n = 0
  }
  begin() { this.n = 0 }
  put(kind, matrix, clip, look = 0, fade = 1) {
    const i = this.n++
    if (i >= this.mesh.instanceMatrix.count) throw new Error('marionette pool is full')
    this.mesh.setMatrixAt(i, matrix)
    this.a.setXYZW(i, clip.start, clip.frames, clip.at, clip.joints)
    this.k.setXYZ(i, kind, look * this.kinds[kind].block, fade)
  }
  end() {
    this.mesh.count = this.n
    this.mesh.visible = this.n > 0
    for (const a of [this.mesh.instanceMatrix, this.a, this.k]) sendFirst(a, this.n)
  }
}
