// The palisade post (DESIGN.md §41): a pine trunk 0.3 m across and 4 m out of the ground, its top shaved to a point. Three-only, pure of the world: the labyrinths' walls (v2/render/palisades.js) and /gen-palisade both build it here.
//
// ATTRIBUTES: { position, normal, uvProj, texLayer, color }, non-indexed, for createPropMaterial({ vertexColors: true }). The shaft wears BARK_PINE and is smooth shaded; the shaved facets wear TIMBER_BEAM, smooth shaded too.
import THREE from '../three-instance.js'
import { mulberry32 } from '../sim/mathx.js'
import { LAYER } from '../textures.js'

export const POST = {
  // Metres. `radius` is the most the jitter ever reaches: a post's silhouette never passes it, so posts set 2 * radius apart touch at worst.
  radius: 0.15,
  height: 4,
  // Below the ground line, so a post on a slope does not show daylight under its downhill side.
  bury: 0.4,
  // The shaved point: the bark ends this far under the apex, each facet's top edge staggered by `stagger` of it.
  tip: 0.42,
  stagger: 0.35,
  // Radial jitter as a share of the radius, all inward (labyrinths.js POST_FACE is the mean it leaves), and the ring centres' wander off the axis in metres.
  rough: 0.07,
  bow: 0.006,
  // World metres one texture tile covers (deadwood.js texMetres).
  texMetres: 0.86,
  // The rows of TIMBER_BEAM's tile the point samples across a facet: its lightest band, clear of the dark seam between its two logs (rows 56-100 of 128).
  tipBand: [0.07, 0.37],
}

// Display brightness against the plain prop and card: the mesh is darkened and the card (photographed off the mesh) lightened by card / mesh in its sRGB bytes. The vertex colours are linear, hence the 2.2.
export const POST_TONE = { mesh: 0.8, card: 1.2 }
const MESH_GAIN = POST_TONE.mesh ** 2.2

/** Lift a bake of a post (bakeImpostor's sRGB RGBA bytes) from the mesh's tone to the card's, in place. */
export function tonePostCard(pixels) {
  const k = POST_TONE.card / POST_TONE.mesh
  for (let i = 0; i < pixels.length; i += 4) {
    pixels[i] = Math.min(255, pixels[i] * k)
    pixels[i + 1] = Math.min(255, pixels[i + 1] * k)
    pixels[i + 2] = Math.min(255, pixels[i + 2] * k)
  }
  return pixels
}

// LOD0 and LOD1 (the user's spec): sides round, shaft segments up to the tip.
export const POST_LODS = [{ sides: 9, segments: 5 }, { sides: 7, segments: 1 }]

const TAU = Math.PI * 2

/**
 * One post at `lod` (0 or 1), standing on y = 0 with its apex at POST.height. `seed` picks the roughness; both LODs off one seed share the ring heights and the apex, so a swap moves no silhouette edge but the facets'.
 */
export function buildPalisadePost({ lod = 0, seed = 1 } = {}) {
  const spec = POST_LODS[lod]
  if (!spec) throw new Error(`buildPalisadePost: lod is 0 or 1, not ${lod}`)
  const { sides, segments } = spec
  const rand = mulberry32(seed * 7919 + 13)
  const top = POST.height - POST.tip
  const apex = [(rand() - 0.5) * POST.bow * 2, POST.height, (rand() - 0.5) * POST.bow * 2]
  // Rough-hewn on LOD0 alone; LOD1's seven sides are already coarse past the distance it is drawn at.
  const rough = lod === 0 ? POST.rough : POST.rough * 0.4
  const rings = []
  for (let s = 0; s <= segments; s++) {
    const y = -POST.bury + ((top + POST.bury) * s) / segments
    const cx = s === 0 ? 0 : (rand() - 0.5) * POST.bow * 2
    const cz = s === 0 ? 0 : (rand() - 0.5) * POST.bow * 2
    const ring = []
    for (let k = 0; k < sides; k++) {
      const a = (k / sides) * TAU
      const r = POST.radius * (1 - rough * rand())
      // The top ring is the bark's edge, staggered per side so the cut line reads as hand work.
      const yy = s === segments ? y - POST.tip * POST.stagger * rand() : y
      ring.push({ p: [cx + Math.cos(a) * r, yy, cz + Math.sin(a) * r], n: [Math.cos(a), 0, Math.sin(a)], a })
    }
    rings.push(ring)
  }

  const pos = [], nrm = [], uv = [], layer = [], col = []
  const uRepeat = Math.max(1, Math.round((TAU * POST.radius) / POST.texMetres))
  const put = (p, n, u, v, l, shade) => {
    pos.push(p[0], p[1], p[2])
    nrm.push(n[0], n[1], n[2])
    uv.push(u, v)
    layer.push(l)
    col.push(shade * MESH_GAIN, shade * MESH_GAIN, shade * MESH_GAIN * 0.97)
  }
  const shade = () => 0.86 + 0.14 * rand()
  for (let s = 0; s < segments; s++) {
    const lo = rings[s], hi = rings[s + 1]
    for (let k = 0; k < sides; k++) {
      const k1 = (k + 1) % sides
      const u0 = (k / sides) * uRepeat, u1 = ((k + 1) / sides) * uRepeat
      const c = shade()
      const v = (q) => q.p[1] / POST.texMetres
      // Wound so the face's normal points out of the post.
      put(lo[k].p, lo[k].n, u0, v(lo[k]), LAYER.BARK_PINE, c)
      put(hi[k].p, hi[k].n, u0, v(hi[k]), LAYER.BARK_PINE, c)
      put(hi[k1].p, hi[k1].n, u1, v(hi[k1]), LAYER.BARK_PINE, c)
      put(lo[k].p, lo[k].n, u0, v(lo[k]), LAYER.BARK_PINE, c)
      put(hi[k1].p, hi[k1].n, u1, v(hi[k1]), LAYER.BARK_PINE, c)
      put(lo[k1].p, lo[k1].n, u1, v(lo[k1]), LAYER.BARK_PINE, c)
    }
  }
  // The shaved point: one facet per side from the bark's edge to the apex, smooth shaded -- each edge vertex wears the mean of its two facets' normals, the apex each facet's own. The tile's grain runs along u, so u climbs the facet and v crosses it inside `tipBand`.
  const e1 = new THREE.Vector3(), e2 = new THREE.Vector3()
  const ring = rings[segments]
  const [v0, v1] = POST.tipBand
  const facet = ring.map((r, k) => {
    const a = r.p, b = ring[(k + 1) % sides].p
    e1.set(apex[0] - a[0], apex[1] - a[1], apex[2] - a[2])
    e2.set(b[0] - a[0], b[1] - a[1], b[2] - a[2])
    return new THREE.Vector3().crossVectors(e1, e2).normalize()
  })
  const edge = facet.map((f, k) => {
    const n = f.clone().add(facet[(k - 1 + sides) % sides]).normalize()
    return [n.x, n.y, n.z]
  })
  // Shade per edge vertex too, so no facet steps in tone either.
  const tone = ring.map(() => 1.05 + 0.1 * rand())
  for (let k = 0; k < sides; k++) {
    const k1 = (k + 1) % sides, f = facet[k]
    put(ring[k].p, edge[k], ring[k].p[1] / POST.texMetres, v0, LAYER.TIMBER_BEAM, tone[k])
    put(apex, [f.x, f.y, f.z], apex[1] / POST.texMetres, (v0 + v1) / 2, LAYER.TIMBER_BEAM, 1.1)
    put(ring[k1].p, edge[k1], ring[k1].p[1] / POST.texMetres, v1, LAYER.TIMBER_BEAM, tone[k1])
  }

  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3))
  g.setAttribute('uvProj', new THREE.Float32BufferAttribute(uv, 2))
  g.setAttribute('texLayer', new THREE.Float32BufferAttribute(layer, 1))
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  g.computeBoundingBox()
  g.computeBoundingSphere()
  return g
}

/** The frame a post's card is photographed in (impostor.js bakeImpostor): as wide as the post and as tall. */
export const POST_CARD_FRAME = { width: POST.radius * 2, height: POST.height }

// The torch at the labyrinth's gate: a stake with a pitch-wrapped head, its flame standing on `height`. The beacon in the middle is the same stake taller.
export const TORCH_POLE = { height: 1.75, radius: 0.045, head: 0.28, headRadius: 0.075, bury: 0.3 }

/** One torch pole `height` tall on y = 0, in the post's attributes: a bark stake, its head dark with pitch. */
export function buildTorchPole(height = TORCH_POLE.height) {
  const T = TORCH_POLE
  const fat = Math.sqrt(height / T.height)
  return propGeometry([
    [new THREE.CylinderGeometry(T.radius * 0.8 * fat, T.radius * fat, height - T.head + T.bury, 7, 1, true), [0, (height - T.head - T.bury) / 2, 0], LAYER.BARK, 0.8],
    [new THREE.CylinderGeometry(T.headRadius, T.headRadius * 0.85, T.head, 7, 1, false), [0, height - T.head / 2, 0], LAYER.TIMBER_BEAM, 0.18],
  ])
}

/** A watchtower's deck `half` square, its top on y = 0: planks along x over two joists, each plank its own shade. */
export function buildTowerDeck(half, seed = 1) {
  const rand = mulberry32(seed * 104729 + 7)
  const planks = 6, gap = 0.012, thick = 0.06
  const w = (2 * half - gap * (planks - 1)) / planks
  const parts = []
  for (let i = 0; i < planks; i++) {
    const z = -half + w / 2 + i * (w + gap)
    parts.push([new THREE.BoxGeometry(2 * half + (rand() - 0.5) * 0.06, thick, w), [(rand() - 0.5) * 0.03, -thick / 2, z], LAYER.TIMBER_HEWN, 0.75 + 0.25 * rand()])
  }
  for (const x of [-half * 0.55, half * 0.55]) parts.push([new THREE.BoxGeometry(0.1, 0.12, 2 * half), [x, -thick - 0.06, 0], LAYER.TIMBER_BEAM, 0.7])
  return propGeometry(parts)
}

/** A ladder `height` tall on y = 0 in the x-y plane, its rails `half` either side of x = 0, a rung every `RUNG` metres. */
export const RUNG = 0.3
export function buildLadder(height, half) {
  const parts = []
  for (const x of [-half, half]) parts.push([new THREE.CylinderGeometry(0.03, 0.035, height, 6, 1, false), [x, height / 2, 0], LAYER.TIMBER_BEAM, 0.85])
  for (let y = RUNG; y < height - 0.05; y += RUNG) parts.push([new THREE.CylinderGeometry(0.022, 0.022, 2 * half, 5, 1, false).rotateZ(Math.PI / 2), [0, y, 0], LAYER.TIMBER_BEAM, 0.95])
  return propGeometry(parts)
}

/** A scaffold bay's plank deck `half` square, its top on y = 0, like buildTowerDeck but with a hatch cut at its +x edge: `hatch` = [near, far] metres in from that edge and `hatchHalf` either side of its middle. */
export function buildHatchDeck(half, hatch, hatchHalf, seed = 1) {
  const rand = mulberry32(seed * 104729 + 11)
  const thick = 0.06
  const slab = (x0, x1, z0, z1) => [new THREE.BoxGeometry(x1 - x0 - 0.012, thick, z1 - z0 - 0.012), [(x0 + x1) / 2, -thick / 2, (z0 + z1) / 2], LAYER.TIMBER_HEWN, 0.75 + 0.25 * rand()]
  const x1 = half - hatch[1], x2 = half - hatch[0]
  return propGeometry([
    slab(-half, x1, -half, half),
    slab(x1, x2, hatchHalf, half),
    slab(x1, x2, -half, -hatchHalf),
    slab(x2, half, -half, half),
    [new THREE.BoxGeometry(0.1, 0.12, 2 * half), [-half * 0.55, -thick - 0.06, 0], LAYER.TIMBER_BEAM, 0.7],
  ])
}

/** A coil of rope on y = 0: three stacked turns `radius` across. */
export const ROPE = { radius: 0.16, tube: 0.035, hang: 0.02 }
export function buildRopeCoil() {
  const parts = []
  for (let i = 0; i < 3; i++) parts.push([new THREE.TorusGeometry(ROPE.radius, ROPE.tube, 5, 12).rotateX(Math.PI / 2), [0, ROPE.tube + i * ROPE.tube * 1.7, 0], LAYER.TIMBER_BEAM, 1.15])
  return propGeometry(parts)
}

/** A rope one metre long hanging from y = 1 to y = 0, to be scaled to its drop. */
export function buildRopeHang() {
  return propGeometry([[new THREE.CylinderGeometry(ROPE.hang, ROPE.hang, 1, 5, 1, true), [0, 0.5, 0], LAYER.TIMBER_BEAM, 1.15]])
}

/** The scaffold nets' alpha mask: `size` px square, one cell of diamond mesh with a rope border, `cell` px across; solid where the rope runs. Repeats. */
export const NET = { size: 32, rope: 3 }
export function buildNetTexture() {
  const { size, rope } = NET
  const data = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const d1 = Math.abs(((x + y) % (size / 2)) - size / 4), d2 = Math.abs((((x - y) % (size / 2)) + size / 2) % (size / 2) - size / 4)
      const border = x < rope - 1 || y < rope - 1
      const on = border || Math.min(size / 4 - d1, size / 4 - d2) < rope / 2
      const k = (y * size + x) * 4
      data[k] = 150
      data[k + 1] = 120
      data[k + 2] = 80
      data[k + 3] = on ? 255 : 0
    }
  }
  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.magFilter = THREE.NearestFilter
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.needsUpdate = true
  return texture
}

/** The altar's plinth `half` square and `height` tall on y = 0: a footing, a shaft and a capstone of rubble masonry. */
export function buildPlinth(half, height) {
  return propGeometry([
    [new THREE.BoxGeometry(2 * half * 1.15, 0.16, 2 * half * 1.15), [0, 0.08 - 0.1, 0], LAYER.STONE, 0.8],
    [new THREE.BoxGeometry(2 * half * 0.9, height - 0.28, 2 * half * 0.9), [0, (height - 0.28) / 2 + 0.06, 0], LAYER.STONE, 0.95],
    [new THREE.BoxGeometry(2 * half, 0.12, 2 * half), [0, height - 0.06, 0], LAYER.STONE, 1.05],
  ])
}

/** The altar's chest, its long side along x and its front +z, standing on y = 0: a hewn box with two stone straps, its lid shut or thrown back on the rear edge over an empty hold. */
export const CHEST = { width: 0.5, depth: 0.3, body: 0.2, lid: 0.1 }
export function buildTreasureChest(open) {
  const { width: W, depth: D, body: B, lid: L } = CHEST
  const parts = [[new THREE.BoxGeometry(W, B, D), [0, B / 2, 0], LAYER.TIMBER_HEWN, 0.85]]
  if (open) {
    parts.push([new THREE.BoxGeometry(W - 0.06, 0.02, D - 0.06), [0, B - 0.01, 0], LAYER.BARK, 0.25])
    parts.push([new THREE.BoxGeometry(W, L, D).translate(0, L / 2, D / 2).rotateX(-1.8), [0, B, -D / 2], LAYER.TIMBER_HEWN, 0.8])
  } else {
    parts.push([new THREE.BoxGeometry(W, L, D), [0, B + L / 2, 0], LAYER.TIMBER_HEWN, 1])
    for (const x of [-0.16, 0.16]) parts.push([new THREE.BoxGeometry(0.05, B + L, D + 0.02), [x, (B + L) / 2, 0], LAYER.STONE, 0.55])
  }
  return propGeometry(parts)
}

/** A cut gem, an octahedron `size` tall: the held form of looted treasure, tinted by instance colour. */
export function buildGem(size = 0.12) {
  return propGeometry([[new THREE.OctahedronGeometry(size / 2).scale(0.8, 1, 0.8), [0, 0, 0], LAYER.STONE, 1.1]])
}

/** Parts [geometry, offset, layer, shade] into one geometry in the post's attributes, each face's uvProj its own plane's metres over texMetres. Disposes the parts. */
function propGeometry(parts) {
  const pos = [], nrm = [], uv = [], layer = [], col = []
  for (const [g0, [ox, oy, oz], l, shade] of parts) {
    const g = g0.toNonIndexed()
    g.translate(ox, oy, oz)
    const p = g.getAttribute('position'), n = g.getAttribute('normal')
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i)
      const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i))
      pos.push(x, y, z)
      nrm.push(n.getX(i), n.getY(i), n.getZ(i))
      if (ay >= ax && ay >= az) uv.push(x / POST.texMetres, z / POST.texMetres)
      else if (ax >= az) uv.push(z / POST.texMetres, y / POST.texMetres)
      else uv.push(x / POST.texMetres, y / POST.texMetres)
      layer.push(l)
      col.push(shade, shade * 0.95, shade * 0.9)
    }
    g0.dispose()
    g.dispose()
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3))
  g.setAttribute('uvProj', new THREE.Float32BufferAttribute(uv, 2))
  g.setAttribute('texLayer', new THREE.Float32BufferAttribute(layer, 1))
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  g.computeBoundingSphere()
  return g
}
