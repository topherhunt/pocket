// The Vault door and the portals (design/pocket/systems/v5-client.md §C Vault and Portals). Old Ones architecture is angular dark-gray stone with glowing runes and cracks, not metal (00-requirements.md Portals, C16): faceted geometry with per-facet vertex shade, a generated grain map and a generated rune/crack emissive map, all deterministic. Two draws for the door (frame, slab) and two per portal (ring, pane).

import { sealOf } from '../play/portals.js'

/** The hook for a portal's looped hum; the sound itself is not built. */
export const silentHum = { start() {}, stop() {} }

const DIAMOND_R = 2.4 // half-diagonal of a portal, metres
const BAR = 0.45 // width of the diamond's frame
const DEPTH = 0.5
const TEX = 256 // texels a side of the grain and rune maps
const TILE_M = 8 // metres of stone one map tile spans
/** The glow of each element's rune, on portals and in the travelspace. */
export const RUNE_COLOR = { Fire: 0xff6a2a, Water: 0x3a9bff, Flora: 0x5fe05f, Stone: 0xd2a45e, Wind: 0xd8f0ff, Frost: 0x8ff0ff, Venom: 0xb15cff, Gloom: 0x8a6bd0, Sinew: 0xff5c8a }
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

// The door: two leaves, each a quadrangle rising from its outer edge to the peak along the split, hinged at the outer edge.
const LEAF = { w: 5.5, outer: 9, peak: 14, thick: 0.8 }
/** The six plates stand on the corners of a flat-topped hexagon round the middle of the split, so none crosses it: `r` metres from its centre `y` metres up, each `size` square. Slots run anticlockwise from the upper left, three to a leaf. */
export const PLATES = { r: 3.1, y: 5.9, size: 2.7 }
/** Slot `k`'s plate as [metres right of the split, metres up]. */
export const plateAt = (k) => { const a = (2 + k) * Math.PI / 3; return [PLATES.r * Math.cos(a), PLATES.y + PLATES.r * Math.sin(a)] }
const SWING_OPEN_RAD = 1.9
const SWING_RAD_S = 0.6
const GLOW_S = 2.4

// One quad per plate per face. A picture's texels are stored top row first, so its top is v = 0; it shows the creature facing right, so the right leaf's are mirrored and all six face the split.
function plateGeometry(THREE, plates, firstSlot, side) {
  const pos = [], uv = [], slot = [], layer = [], index = []
  plates.forEach((p, k) => {
    const [wx, y] = plateAt(firstSlot + k), x = wx + side * LEAF.w
    for (const face of [1, -1]) {
      const n = pos.length / 3
      const z = face * (LEAF.thick / 2 + 0.02)
      for (const [u, v] of [[0, 1], [1, 1], [1, 0], [0, 0]]) {
        pos.push(x + (u - 0.5) * PLATES.size * face, y + (0.5 - v) * PLATES.size, z)
        uv.push(side * face > 0 ? u : 1 - u, v); slot.push(firstSlot + k); layer.push(p.layer)
      }
      index.push(n, n + 1, n + 2, n, n + 2, n + 3)
    }
  })
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setAttribute('aSlot', new THREE.Float32BufferAttribute(slot, 1))
  g.setAttribute('aLayer', new THREE.Float32BufferAttribute(layer, 1))
  g.setIndex(index)
  return g
}

// The far cards themselves, read from the shared pool's stack: a black silhouette until the slot's glow is set, then the creature in pulsing green.
function plateMaterial(THREE, pics) {
  return new THREE.ShaderMaterial({
    uniforms: { uPics: { value: pics }, uGlow: { value: new Float32Array(6) }, uPulse: { value: 0 } },
    vertexShader: `
      attribute float aSlot;
      attribute float aLayer;
      uniform float uGlow[6];
      varying vec2 vUv;
      varying float vLayer;
      varying float vGlow;
      void main() {
        vUv = uv;
        vLayer = aLayer;
        vGlow = uGlow[int(aSlot + 0.5)];
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform sampler2DArray uPics;
      uniform float uPulse;
      varying vec2 vUv;
      varying float vLayer;
      varying float vGlow;
      void main() {
        vec4 t = texture(uPics, vec3(vUv, floor(vLayer + 0.5)));
        if (t.a < 0.5) discard;
        vec3 green = vec3(0.2, 1.0, 0.42) * (0.45 + 1.1 * uPulse) * (0.45 + dot(t.rgb, vec3(0.5, 0.8, 0.3)));
        gl_FragColor = vec4(mix(vec3(0.0), green, vGlow), 1.0);
        #include <colorspace_fragment>
      }`,
  })
}

// `plates` is the six { biome, layer }, three to a leaf.
function vaultDoor(THREE, stone, plates, pics) {
  const material = plateMaterial(THREE, pics)
  const leaf = (side, firstSlot) => {
    const shape = new THREE.Shape()
    outline(shape, side > 0 ? [[0, 0], [LEAF.w, 0], [LEAF.w, LEAF.peak], [0, LEAF.outer]] : [[0, 0], [0, LEAF.outer], [-LEAF.w, LEAF.peak], [-LEAF.w, 0]])
    const body = new THREE.ExtrudeGeometry(shape, { depth: LEAF.thick, bevelEnabled: false }).translate(0, 0, -LEAF.thick / 2)
    const pivot = new THREE.Group()
    pivot.name = `leaf-${side > 0 ? 'left' : 'right'}`
    pivot.position.x = -side * LEAF.w
    const mesh = new THREE.Mesh(weather(THREE, [body], 0.05, [1.5 * side, -0.5]), stone)
    const cards = new THREE.Mesh(plateGeometry(THREE, plates.slice(firstSlot, firstSlot + 3), firstSlot, side), material)
    cards.name = 'pane'
    pivot.add(mesh, cards)
    return pivot
  }
  const g = new THREE.Group()
  g.name = 'vault-door'
  const leaves = [leaf(1, 0), leaf(-1, 3)]
  g.add(...leaves)
  g.userData.leaves = leaves
  g.userData.plates = material
  return g
}

/**
 * Adds the Vault door (when `world.places.vault` is not null) and one diamond doorway per `places.portals` to `scene`, each facing its room's centre (the way in from the exits).
 * `open` is `{ vault: () => boolean, portal: (id) => boolean }` (installVault's vaultOpen; whether portal `id` is in progress.portals); each portal's runes and pane take the colour of its seal's element (`RUNE_COLOR`); `door` is `{ plates: [{ biome, layer }], pics, touched: () => Set of biomes }`, the six far cards as layers of the array texture `pics`; `hum` is silentHum's shape.
 * Returns `{ group, vault, portals: Map id -> Group, stone: { door, portal, each: Map id -> the portal's own stone }, update(dt, x, z), dispose() }` with (x, z) her position. Shut, a portal's runes and dark pane pulse dimly (the hum); open, its runes burn steady and its pane glows, each portal on its own. A portal farther than `drawM` is hidden; the door's leaves swing back when open.
 */
export function mountLandmarks({ THREE, scene, world, open, door: plated, hum = silentHum, drawM = Infinity }) {
  const group = new THREE.Group()
  group.name = 'landmarks'
  const tex = stoneTextures(THREE)
  const stone = { door: oldOnesStone(THREE, tex), portal: oldOnesStone(THREE, tex), each: new Map() }
  const ring = diamondRing(THREE), paneGeo = diamondPane(THREE)
  const inertPane = new THREE.MeshBasicMaterial({ color: 0x050507, side: THREE.DoubleSide })
  const openPanes = new Map()
  const DARK = new THREE.Color(0x040507), HUMMING = new THREE.Color(0x0c2633)

  const { vault } = world.places
  let door = null
  if (vault !== null) {
    door = vaultDoor(THREE, stone.door, plated.plates, plated.pics)
    door.position.set(vault.x, vault.y, vault.z)
    door.rotation.y = vault.yaw
    group.add(door)
  }
  const portals = new Map()
  for (const p of world.places.portals) {
    const g = new THREE.Group()
    g.name = `portal-${p.id}`
    const tint = RUNE_COLOR[sealOf(p).element]
    const own = stone.portal.clone()
    own.emissive.setHex(tint)
    stone.each.set(p.id, own)
    openPanes.set(p.id, new THREE.MeshBasicMaterial({ color: tint, side: THREE.DoubleSide, transparent: true, opacity: 0.55 }))
    const r = new THREE.Mesh(ring, own)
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
      const pulse = 0.5 - 0.5 * Math.cos((2 * Math.PI * t) / HUM_S)
      for (const [id, g] of portals) {
        const on = open.portal(id)
        g.getObjectByName('pane').material = on ? openPanes.get(id) : inertPane
        stone.each.get(id).emissiveIntensity = on ? 1.6 : 0.12 + 0.4 * pulse
        g.visible = Math.hypot(g.position.x - x, g.position.z - z) <= drawM
      }
      inertPane.color.lerpColors(DARK, HUMMING, pulse)
      for (const m of openPanes.values()) m.opacity = 0.45 + 0.15 * Math.sin(t * 2)
      if (door !== null) {
        const [left, right] = door.userData.leaves
        left.rotation.y = open.vault() ? Math.min(SWING_OPEN_RAD, left.rotation.y + SWING_RAD_S * dt) : 0
        right.rotation.y = -left.rotation.y
        const { uGlow, uPulse } = door.userData.plates.uniforms
        const touched = plated.touched()
        plated.plates.forEach((p, i) => { uGlow.value[i] = touched.has(p.biome) ? 1 : 0 })
        uPulse.value = 0.5 - 0.5 * Math.cos((2 * Math.PI * t) / GLOW_S)
      }
    },
    dispose() {
      scene.remove(group)
      for (const p of portals.keys()) hum.stop(p)
      if (door !== null) {
        door.traverse((o) => { if (o.geometry !== undefined) o.geometry.dispose() })
        door.userData.plates.dispose()
      }
      ring.dispose(); paneGeo.dispose(); inertPane.dispose()
      for (const m of openPanes.values()) m.dispose()
      for (const m of stone.each.values()) m.dispose()
      stone.door.dispose(); stone.portal.dispose(); tex.grain.dispose(); tex.runes.dispose()
    },
  }
}
