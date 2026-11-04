// The Vault door and the portals (design/pocket/systems/v5-client.md §C Vault and Portals). Old Ones architecture is angular dark-gray stone with glowing runes and cracks, not metal (00-requirements.md Portals, C16): faceted geometry with per-facet vertex shade, a generated grain map and a generated rune/crack emissive map, all deterministic. Two draws for the door (frame, slab) and two per portal (ring, pane).

/** The hook for a portal's looped hum; the sound itself is not built. */
export const silentHum = { start() {}, stop() {} }

const DIAMOND_R = 2.4 // half-diagonal of a portal, metres
const BAR = 0.45 // width of the diamond's frame
const DEPTH = 0.5
const TEX = 256 // texels a side of the grain and rune maps
const TILE_M = 8 // metres of stone one map tile spans
const RUNE_GLOW = 0x5fd4ff
const HUM_S = 4 // seconds per pulse of the inert hum

/** Deterministic 0..1 from integers. */
const hash = (a, b = 0, c = 0) => {
  let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(c | 0, 1274126177)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

/** One short rune band and a few cracks as a 0..1 mask, TEX x TEX, tiling; most of the tile is bare stone. */
function runeMask() {
  const core = new Float32Array(TEX * TEX)
  const plot = (x, y, v, w) => {
    for (let dy = 0; dy < w; dy++) for (let dx = 0; dx < w; dx++) {
      const i = (((y + dy) % TEX + TEX) % TEX) * TEX + (((x + dx) % TEX + TEX) % TEX)
      core[i] = Math.max(core[i], v)
    }
  }
  const line = (x0, y0, x1, y1, v, w) => {
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1)
    for (let s = 0; s <= n; s++) plot(Math.round(x0 + ((x1 - x0) * s) / n), Math.round(y0 + ((y1 - y0) * s) / n), v, w)
  }
  // A band of glyphs, each a stem plus angular strokes on a 3 x 4 lattice; some slots stay blank.
  const BAND_Y = 96, SLOT = 21
  for (let k = 2; k < 8; k++) {
    if (hash(k, 1) < 0.2) continue
    const ox = k * SLOT + 3, at = (c, r) => [ox + c * 6, BAND_Y + r * 6]
    const stem = Math.floor(hash(k, 2) * 3)
    line(...at(stem, 0), ...at(stem, 3), 1, 2)
    for (let s = 0, n = 2 + Math.floor(hash(k, 3) * 3); s < n; s++) {
      const c0 = Math.floor(hash(k, 4, s) * 3), r0 = Math.floor(hash(k, 5, s) * 4)
      const c1 = Math.min(2, Math.max(0, c0 + Math.floor(hash(k, 6, s) * 3) - 1)), r1 = Math.min(3, Math.max(0, r0 + 1 + Math.floor(hash(k, 7, s) * 2)))
      line(...at(c0, r0), ...at(c1, r1), 1, 2)
    }
  }
  // Jagged cracks, fading at their ends.
  for (const [seed, x0, y0, len] of [[11, 30, 150, 90], [12, 200, 20, 70], [13, 140, 210, 40]]) {
    let x = x0
    for (let s = 0; s < len; s++) {
      const nx = x + (hash(seed, s) < 0.5 ? -1 : 1) * (hash(seed, s, 1) < 0.3 ? 2 : 1)
      line(x, y0 + s, nx, y0 + s + 1, 0.85 * Math.min(1, s / 6, (len - s) / 10), 1)
      x = nx
    }
  }
  // A halo two texels wide, so the glow reads beyond the groove.
  const out = new Float32Array(core)
  for (let y = 0; y < TEX; y++) for (let x = 0; x < TEX; x++) {
    let m = 0
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) m = Math.max(m, core[((y + dy + TEX) % TEX) * TEX + ((x + dx + TEX) % TEX)] * (Math.abs(dx) + Math.abs(dy) <= 2 ? 0.35 : 0.15))
    out[y * TEX + x] = Math.max(core[y * TEX + x], m)
  }
  return { core, glow: out }
}

/** `{ grain, runes }`: the stone's albedo map (blocky gray, grooves darker) and its emissive map. */
export function stoneTextures(THREE) {
  const { core, glow } = runeMask()
  const grain = new Uint8Array(TEX * TEX * 4), runes = new Uint8Array(TEX * TEX * 4)
  for (let y = 0; y < TEX; y++) for (let x = 0; x < TEX; x++) {
    const i = y * TEX + x
    const g = (0.78 + 0.14 * hash(x >> 3, y >> 3, 7) + 0.08 * hash(x, y, 8)) * (1 - 0.5 * core[i])
    grain.set([g * 255, g * 255, g * 255, 255], i * 4)
    runes.set([glow[i] * 255, glow[i] * 255, glow[i] * 255, 255], i * 4)
  }
  const tex = (data) => {
    const t = new THREE.DataTexture(data, TEX, TEX)
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.magFilter = THREE.LinearFilter
    t.minFilter = THREE.LinearMipmapLinearFilter
    t.generateMipmaps = true
    t.colorSpace = THREE.SRGBColorSpace
    t.needsUpdate = true
    return t
  }
  return { grain: tex(grain), runes: tex(runes) }
}

/** Old Ones stone: dark gray, rough, never metal, runes glowing through `emissiveMap`. */
export const oldOnesStone = (THREE, tex) => new THREE.MeshStandardMaterial({ color: 0x62656b, map: tex.grain, vertexColors: true, emissive: RUNE_GLOW, emissiveMap: tex.runes, emissiveIntensity: 1, metalness: 0, roughness: 0.92, flatShading: true })

/** Concatenates non-indexed copies of `parts` into one position-only geometry. */
function merge(THREE, parts) {
  const flat = parts.map((g) => (g.index === null ? g : g.toNonIndexed()).getAttribute('position').array)
  const pos = new Float32Array(flat.reduce((n, a) => n + a.length, 0))
  flat.reduce((o, a) => (pos.set(a, o), o + a.length), 0)
  for (const g of parts) g.dispose()
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  return g
}

// Chips each corner by up to `jitterM` (equal positions move together, so seams stay shut), shades each plane its own gray, and box-projects UVs in metres shifted by `[du, dv]`, which places the rune band.
function weather(THREE, parts, jitterM, [du, dv] = [0, 0]) {
  const g = merge(THREE, parts)
  const p = g.getAttribute('position').array
  const q = (v) => Math.round(v * 1000)
  for (let i = 0; i < p.length; i += 3) {
    const [a, b, c] = [q(p[i]), q(p[i + 1]), q(p[i + 2])]
    for (let k = 0; k < 3; k++) p[i + k] += (hash(a, b, c + k * 7919) - 0.5) * 2 * jitterM
  }
  const n = p.length / 9
  const uv = new Float32Array(n * 6), col = new Float32Array(n * 9)
  const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), N = new THREE.Vector3()
  for (let t = 0; t < n; t++) {
    A.fromArray(p, t * 9); B.fromArray(p, t * 9 + 3); C.fromArray(p, t * 9 + 6)
    N.subVectors(C, B).cross(B.clone().sub(A)).normalize()
    const ax = Math.abs(N.x), ay = Math.abs(N.y), az = Math.abs(N.z)
    const shade = 0.8 + 0.2 * hash(Math.round(N.x * 20), Math.round(N.y * 20) * 41 + Math.round(N.z * 20), Math.round(N.dot(A) * 4))
    for (let v = 0; v < 3; v++) {
      const [x, y, z] = [p[t * 9 + v * 3], p[t * 9 + v * 3 + 1], p[t * 9 + v * 3 + 2]]
      const [u, w] = ay >= ax && ay >= az ? [x, z] : ax >= az ? [z, y] : [x, y]
      uv.set([(u + du) / TILE_M, (w + dv) / TILE_M], t * 6 + v * 2)
      col.set([shade, shade, shade], t * 9 + v * 3)
    }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  g.setAttribute('color', new THREE.BufferAttribute(col, 3))
  g.computeVertexNormals()
  return g
}

const diamond = (r) => [[0, r], [r, 0], [0, -r], [-r, 0]]
const outline = (shape, pts) => pts.forEach(([x, y], i) => (i === 0 ? shape.moveTo(x, y) : shape.lineTo(x, y)))

function diamondRing(THREE) {
  const shape = new THREE.Shape()
  outline(shape, diamond(DIAMOND_R))
  const hole = new THREE.Path()
  outline(hole, diamond(DIAMOND_R - BAR * Math.SQRT2))
  shape.holes.push(hole)
  const g = new THREE.ExtrudeGeometry(shape, { depth: DEPTH, bevelEnabled: true, bevelSegments: 1, bevelSize: 0.08, bevelThickness: 0.1 })
  g.translate(0, 0, -DEPTH / 2)
  return weather(THREE, [g], 0.03, [3.3, 1.9]) // the band across the upper arms
}

// Reaches halfway into the ring, so no sliver of sky shows past its edge from an angle.
function diamondPane(THREE) {
  const shape = new THREE.Shape()
  outline(shape, diamond(DIAMOND_R - BAR * Math.SQRT1_2))
  return new THREE.ShapeGeometry(shape)
}

// Two tapered pylons, an overhanging lintel and a triangular pediment as one geometry; the slab apart, since it sinks.
function vaultDoor(THREE, stone) {
  const box = (w, h, d, x, y, z, taper = 1) => {
    const g = new THREE.BoxGeometry(w, h, d)
    const p = g.getAttribute('position')
    for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) p.setXYZ(i, p.getX(i) * taper, p.getY(i), p.getZ(i) * taper)
    return g.translate(x, y, z)
  }
  const ped = new THREE.Shape()
  outline(ped, [[-7, 0], [7, 0], [0, 2.8]])
  const pediment = new THREE.ExtrudeGeometry(ped, { depth: 3, bevelEnabled: false }).translate(0, 14, -1.5)
  const frame = new THREE.Mesh(weather(THREE, [box(2.4, 12, 3.2, -5.2, 6, 0, 0.8), box(2.4, 12, 3.2, 5.2, 6, 0, 0.8), box(14, 2, 3.6, 0, 13, 0), pediment], 0.08, [1.5, -0.5]), stone)
  frame.name = 'frame'
  const slab = new THREE.Mesh(weather(THREE, [new THREE.BoxGeometry(8, 12, 1.2)], 0.05, [3.3, 4]), stone)
  slab.name = 'slab'
  slab.position.set(0, 6, 0)
  const g = new THREE.Group()
  g.name = 'vault-door'
  g.add(frame, slab)
  g.userData.slab = slab
  return g
}

/**
 * Adds the Vault door (when `world.places.vault` is not null) and one diamond doorway per `places.portals` to `scene`, each facing its room's centre (the way in from the exits).
 * `open` is `{ vault: () => boolean, portals: () => boolean }` (installVault's vaultOpen and portalsOpen); `hum` is silentHum's shape.
 * Returns `{ group, vault, portals: Map id -> Group, stone: { door, portal }, update(dt, x, z), dispose() }` with (x, z) her position. Inert, a portal's runes and dark pane pulse slowly (the hum); open, the runes burn steady and the pane glows. A portal farther than `drawM` is hidden; the door's slab sinks into the ground when open.
 */
export function mountLandmarks({ THREE, scene, world, open, hum = silentHum, drawM = Infinity }) {
  const group = new THREE.Group()
  group.name = 'landmarks'
  const tex = stoneTextures(THREE)
  const stone = { door: oldOnesStone(THREE, tex), portal: oldOnesStone(THREE, tex) }
  const ring = diamondRing(THREE), paneGeo = diamondPane(THREE)
  const inertPane = new THREE.MeshBasicMaterial({ color: 0x050507, side: THREE.DoubleSide })
  const openPane = new THREE.MeshBasicMaterial({ color: 0x8fd8ff, side: THREE.DoubleSide, transparent: true, opacity: 0.55 })
  const DARK = new THREE.Color(0x040507), HUMMING = new THREE.Color(0x0c2633)

  const { vault } = world.places
  let door = null
  if (vault !== null) {
    door = vaultDoor(THREE, stone.door)
    door.position.set(vault.x, vault.y, vault.z)
    door.rotation.y = vault.yaw
    group.add(door)
  }
  const portals = new Map()
  for (const p of world.places.portals) {
    const g = new THREE.Group()
    g.name = `portal-${p.id}`
    const r = new THREE.Mesh(ring, stone.portal)
    r.name = 'ring'
    const pane = new THREE.Mesh(paneGeo, inertPane)
    pane.name = 'pane'
    g.add(r, pane)
    g.position.set(p.x, p.y + DIAMOND_R, p.z)
    const box = world.roomBounds.find((b) => b.room === p.room)
    if (box === undefined) throw new Error(`mountLandmarks: portal ${p.id} room ${p.room} has no bounds`)
    g.rotation.y = Math.atan2((box.x0 + box.x1) / 2 - p.x, (box.z0 + box.z1) / 2 - p.z)
    group.add(g)
    portals.set(p.id, g)
    hum.start(p.id, p.x, p.y, p.z)
  }
  scene.add(group)

  let t = 0
  return {
    group, vault: door, portals, stone,
    update(dt, x, z) {
      t += dt
      const on = open.portals()
      for (const g of portals.values()) {
        g.getObjectByName('pane').material = on ? openPane : inertPane
        g.visible = Math.hypot(g.position.x - x, g.position.z - z) <= drawM
      }
      const pulse = 0.5 - 0.5 * Math.cos((2 * Math.PI * t) / HUM_S)
      stone.portal.emissiveIntensity = on ? 1.6 : 0.55 + 0.6 * pulse
      inertPane.color.lerpColors(DARK, HUMMING, pulse)
      openPane.opacity = 0.45 + 0.15 * Math.sin(t * 2)
      if (door !== null) door.userData.slab.position.y = open.vault() ? -6 : 6
    },
    dispose() {
      scene.remove(group)
      for (const p of portals.keys()) hum.stop(p)
      if (door !== null) door.traverse((o) => { if (o.geometry !== undefined) o.geometry.dispose() })
      ring.dispose(); paneGeo.dispose(); inertPane.dispose(); openPane.dispose()
      stone.door.dispose(); stone.portal.dispose(); tex.grain.dispose(); tex.runes.dispose()
    },
  }
}
