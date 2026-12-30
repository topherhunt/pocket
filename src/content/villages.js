// The human villages drawn (laid out by scripts/lib/village-layout.mjs, baked to public/world-v19/towns.json): a village's buildings are one merged mesh, footings and all, which draws those within NEAR of her, and each of the rest is a card in the shared pool; its props are world/wrecks.js's and the roads' signposts signposts.js's. Design: design/pocket/27-placing-content.md.
import THREE from '../three-instance.js'
import { createPropMaterial } from '../material.js'
import { photograph } from '../props/card-cache.js'
import { buildingCard } from '../v2/render/building-card.js'
import { CardRung } from '../v2/render/card-rung.js'
import { loadCritterGlb } from '../v2/render/critters.js'
import { ladderGeometries } from '../v2/render/gen-props.js'
import { CROWN_VIEW, cardPicture } from '../v2/render/shared-cards.js'
import { mapArray } from '../v2/render/town-props.js'
import { Wrecks } from '../game/world/wrecks.js'
import { Signposts } from './signposts.js'

const NEAR = 60, FAR = 1500, HYSTERESIS = 4 // metres to a house: its mesh within, and its card out to; and how much further a mesh stays than it comes
const PREBUILD = 300, EVICT = 420 // metres to a village's edge: its mesh is made within, and let go past
const PX = 512
// What fills the drop under a house: a stone footing, or in the swamp a deck on posts. The colour multiplies its map.
const FOOTING = { forest: ['rock.webp', 0xb8b4a8], jungle: ['rock.webp', 0xa8ac98], snow: ['rock.webp', 0xb4bcc8], canyon: ['rock.webp', 0xc88a62], desert: ['rock.webp', 0xdcc090], swamp: ['ground-wood.png', 0x8c9a82] }
const STILTS = new Set(['swamp'])
const LOW = 0.5, OUT = 0.12, OVER = 0.12, UNDER = 0.6 // m: the slice of a house its footing follows; how far that stands out, up its wall and into the ground
const DECK = { out: 0.5, thick: 0.18, post: 0.13, apart: 2.2 }
const TILE = 2 // metres one repeat of a footing's map covers

/** The convex hull of points `[x, z]`, in order round it, pushed out by `by` metres. */
export function hullOf(points, by) {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]), turn = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
  const half = (list) => { const h = []; for (const q of list) { while (h.length > 1 && turn(h.at(-2), h.at(-1), q) <= 1e-9) h.pop(); h.push(q) } h.pop(); return h }
  const ring = [...half(p), ...half([...p].reverse())]
  // Vertices closer than 0.4 m add triangles, not shape.
  const few = ring.filter((q, i) => i === 0 || Math.hypot(q[0] - ring[i - 1][0], q[1] - ring[i - 1][1]) > 0.4), n = few.length
  if (n < 3) throw new Error('villages: a house has no footprint')
  return few.map((q, i) => {
    const a = few[(i + n - 1) % n], b = few[(i + 1) % n], out = (s, t) => { const l = Math.hypot(t[0] - s[0], t[1] - s[1]); return [(t[1] - s[1]) / l, -(t[0] - s[0]) / l] }, [ax, az] = out(a, q), [bx, bz] = out(q, b), l = Math.hypot(ax + bx, az + bz)
    return [q[0] + ((ax + bx) / l) * by, q[1] + ((az + bz) / l) * by]
  })
}

/** Triangles gathered in a house's own frame, flat ones only: `{ pos, nrm, uv, idx }`. */
class Solid {
  pos = []; nrm = []; uv = []; idx = []
  quad(a, b, c, d, n, [u0, u1, v0, v1]) {
    const k = this.pos.length / 3
    this.pos.push(...a, ...b, ...c, ...d)
    for (let i = 0; i < 4; i++) this.nrm.push(...n)
    this.uv.push(u0, v0, u1, v0, u1, v1, u0, v1)
    this.idx.push(k, k + 1, k + 2, k, k + 2, k + 3)
  }

  /** Walls round `ring` from y0 up to y1, and its flat top. */
  prism(ring, y0, y1) {
    let along = 0
    ring.forEach((a, i) => {
      const b = ring[(i + 1) % ring.length], l = Math.hypot(b[0] - a[0], b[1] - a[1])
      this.quad([b[0], y0, b[1]], [a[0], y0, a[1]], [a[0], y1, a[1]], [b[0], y1, b[1]], [(b[1] - a[1]) / l, 0, -(b[0] - a[0]) / l], [(along + l) / TILE, along / TILE, -y0 / TILE, -y1 / TILE])
      along += l
    })
    const k = this.pos.length / 3
    for (const [x, z] of ring) { this.pos.push(x, y1, z); this.nrm.push(0, 1, 0); this.uv.push(x / TILE, z / TILE) }
    for (let i = 1; i < ring.length - 1; i++) this.idx.push(k, k + i + 1, k + i)
  }
}

/** What stands under a house whose ground falls `low` (<= 0) below its floor: `points` its lowest vertices `[x, z]`. */
export function footingOf(points, low, stilts) {
  const s = new Solid()
  if (!stilts) { s.prism(hullOf(points, OUT), low - UNDER, OVER); return s }
  const ring = hullOf(points, DECK.out)
  s.prism(ring, 0.04 - DECK.thick, 0.04)
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length], n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / DECK.apart)), r = DECK.post
    for (let k = 0; k < n; k++) { const x = (a[0] + ((b[0] - a[0]) * k) / n) * 0.95, z = (a[1] + ((b[1] - a[1]) * k) / n) * 0.95; s.prism([[x - r, z - r], [x + r, z - r], [x + r, z + r], [x - r, z + r]], low - UNDER, 0.04 - DECK.thick) }
  })
  return s
}

const picture = async (file) => {
  const map = await new THREE.TextureLoader().loadAsync(`/terrain/${file}`)
  map.flipY = false
  return map
}

export class Villages {
  /** `towns` towns.json's; `signs` roads.json's; `surface(x, z)` the drawn ground's height; `cards` the shared pool. Draws nothing until `update`. */
  static async create({ scene, renderer, cards, towns, signs, surface }) {
    const biomes = new Map()
    for (const biome of new Set(towns.map((t) => t.biome))) {
      const ids = [...new Set(towns.filter((t) => t.biome === biome).flatMap((t) => t.buildings.map((b) => b.id)))], front = Object.fromEntries(towns.flatMap((t) => t.buildings.map((b) => [b.id, b.front]))), kinds = new Map(), maps = []
      const picks = await Promise.all(ids.map((id) => loadCritterGlb(`gen-buildings/${id}.glb`)))
      ids.forEach((id, i) => {
        const geometry = ladderGeometries([picks[i]])[0], { map } = picks[i], tall = geometry.boundingBox.max.y, shots = [0, CROWN_VIEW].map((above) => buildingCard(geometry, front[id], above)), slot = cards.addHouse(...shots.map(({ bounds, drop }) => { const box = cardPicture('spun', bounds); return { ...box, cy: box.cy - drop } }))
        shots.forEach((shot, k) => {
          photograph(`building/${id}${k ? '/above' : ''}`, () => cards.bake(renderer, slot + k, shot.geometry, map, shot.bounds, 'spun'))
          // The map's alpha is its window mask, half where a window glows, which a card would read as its outline.
          const px = cards.pixels(slot + k)
          for (let a = 3; a < px.length; a += 4) px[a] = px[a] < 100 ? 0 : 255
          shot.geometry.dispose()
        })
        kinds.set(id, { geometry, layer: maps.length, tall, slot })
        maps.push({ map, opaque: true })
      })
      cards.upload()
      const [file, tint] = FOOTING[biome], under = await picture(file)
      maps.push({ map: under, opaque: true })
      const array = mapArray(maps, PX)
      array.wrapS = array.wrapT = THREE.RepeatWrapping
      for (const { map } of maps) map.dispose()
      const material = createPropMaterial(array, { vertexColors: true, side: THREE.FrontSide })
      material.userData.noDiscard = true
      material.alphaTest = 0
      biomes.set(biome, { kinds, material, footing: { layer: maps.length - 1, tint: new THREE.Color(tint).toArray() }, stilts: STILTS.has(biome) })
    }
    const props = await Wrecks.groups(scene, { ground: { surface }, renderer, name: 'village-props', groups: towns.map((t) => ({ id: t.id, x: t.x, z: t.z, pieces: t.props.map((p) => ({ ...p, roll: 0, sink: 0.02 })) })) })
    return new Villages(cards, towns, biomes, props, await Signposts.create({ signs, towns, surface }))
  }

  constructor(cards, towns, biomes, props, posts) {
    this.biomes = biomes
    this.props = props
    this.posts = posts
    this.group = new THREE.Group()
    this.group.name = 'villages'
    this.group.add(posts.group)
    this.towns = towns.map((t) => {
      const { kinds } = biomes.get(t.biome), reach = Math.max(...t.buildings.map((b) => Math.hypot(b.x - t.x, b.z - t.z) + Math.hypot(b.hx, b.hz)))
      const houses = t.buildings.map((b) => {
        const kind = kinds.get(b.id), size = b.height / kind.tall
        return { ...b, kind, size, matrix: new THREE.Matrix4().makeScale(b.mirrored ? -size : size, size, size).setPosition(b.x, b.y, b.z), card: -1, cardAt: -1, cardSeen: 0, near: false, drawn: false, from: 0, count: 0 }
      })
      return { ...t, reach, houses, mesh: null, index: null, building: null }
    })
    this.rung = new CardRung(cards, 'villages', this.towns.reduce((n, t) => n + t.houses.length, 0), 'villages-card')
    this.white = new THREE.Color(1, 1, 1)
    this.last = new THREE.Vector3(Infinity, 0, 0)
    this.busyUntil = 0
  }

  get materials() { return [...[...this.biomes.values()].map((b) => b.material), this.posts.material, ...[...this.props.sides.values()].flatMap((e) => e.materials)] }

  set visible(on) { this.group.visible = on; this.props.setShown(on) }

  /** Once a frame, `now` in ms: looks again only when she has moved a metre or something is still swapping, and adds one house a frame to a village being built. */
  update(head, now) {
    const building = this.towns.find((t) => t.building)
    if (building?.building.next().done) building.building = null
    if (this.last.distanceToSquared(head) > 1) { this.last.copy(head); this.busyUntil = now + 2000 }
    if (now > this.busyUntil && !building) return
    this.rung.begin()
    for (const t of this.towns) {
      const edge = Math.hypot(t.x - head.x, t.z - head.z) - t.reach
      if (!t.mesh && !t.building && edge < PREBUILD) t.building = this.#build(t)
      if (t.mesh && edge > EVICT) { this.group.remove(t.mesh); t.mesh.geometry.dispose(); t.mesh = t.index = null; for (const h of t.houses) h.drawn = false }
      if (edge > FAR) continue
      for (const h of t.houses) {
        const away = Math.hypot(h.x - head.x, h.z - head.z)
        h.near = away < NEAR + (h.near ? HYSTERESIS : 0)
        const mesh = h.near && t.mesh !== null, whole = mesh || away > FAR || (this.rung.on(h, h.kind.slot, h.matrix, this.white) && this.rung.whole(h))
        if (t.mesh) this.#draw(t, h, mesh || (h.drawn && !whole))
      }
      if (t.mesh) this.#span(t)
    }
    this.rung.end()
    this.props.update(head.x, head.z)
    this.posts.update(head)
  }

  /** Puts house `h`'s triangles in its village's mesh, or empties their place there. */
  #draw(t, h, on) {
    if (h.drawn === on) return
    h.drawn = on
    const index = t.mesh.geometry.index
    if (on) index.array.set(t.index.subarray(h.from, h.from + h.count), h.from)
    else index.array.fill(0, h.from, h.from + h.count)
    index.addUpdateRange(h.from, h.count)
    index.needsUpdate = true
  }

  /** Draws a village's mesh from its first house in it to its last. */
  #span(t) {
    const drawn = t.houses.filter((h) => h.drawn)
    t.mesh.visible = drawn.length > 0
    if (drawn.length) t.mesh.geometry.setDrawRange(drawn[0].from, drawn.at(-1).from + drawn.at(-1).count - drawn[0].from)
  }

  /** Merges a village's houses and footings into one mesh, a house a step, with none of them drawn. */
  *#build(t) {
    const { material, footing, stilts } = this.biomes.get(t.biome), parts = []
    for (const h of t.houses) {
      const g = h.kind.geometry, P = g.attributes.position.array, low = []
      for (let i = 0; i < P.length; i += 3) if (P[i + 1] * h.size < LOW) low.push([P[i] * h.size * (h.mirrored ? -1 : 1), P[i + 2] * h.size])
      parts.push({ h, pos: P, nrm: g.attributes.normal.array, uv: g.attributes.uv.array, idx: g.index.array, size: h.size, flip: h.mirrored, layer: h.kind.layer, tint: [1, 1, 1] }, { h, ...footingOf(low, h.low, stilts), size: 1, flip: false, layer: footing.layer, tint: footing.tint })
      if (parts.length % 8 === 0) yield
    }
    const verts = parts.reduce((n, p) => n + p.pos.length / 3, 0), pos = new Float32Array(verts * 3), nrm = new Float32Array(verts * 3), uv = new Float32Array(verts * 2), layer = new Float32Array(verts), color = new Float32Array(verts * 3), index = new Uint32Array(parts.reduce((n, p) => n + p.idx.length, 0))
    let v = 0, o = 0
    for (const p of parts) {
      const c = Math.cos(p.h.yaw), s = Math.sin(p.h.yaw), f = p.flip ? -1 : 1, n = p.pos.length / 3
      for (let i = 0; i < n * 3; i += 3) {
        const x = p.pos[i] * p.size * f, z = p.pos[i + 2] * p.size, a = p.nrm[i] * f, b = p.nrm[i + 2], w = v * 3 + i
        pos[w] = p.h.x + x * c + z * s; pos[w + 1] = p.h.y + p.pos[i + 1] * p.size; pos[w + 2] = p.h.z - x * s + z * c
        nrm[w] = a * c + b * s; nrm[w + 1] = p.nrm[i + 1]; nrm[w + 2] = -a * s + b * c
        color.set(p.tint, w)
      }
      uv.set(p.uv, v * 2)
      layer.fill(p.layer, v, v + n)
      for (let i = 0; i < p.idx.length; i += 3) { index[o + i] = v + p.idx[i]; index[o + i + 1] = v + p.idx[i + (p.flip ? 2 : 1)]; index[o + i + 2] = v + p.idx[i + (p.flip ? 1 : 2)] }
      v += n
      if (p.layer !== footing.layer) p.h.from = o
      o += p.idx.length
      p.h.count = o - p.h.from
      if (p.layer === footing.layer) yield
    }
    const geometry = new THREE.BufferGeometry()
    for (const [name, array, size] of [['position', pos, 3], ['normal', nrm, 3], ['uvProj', uv, 2], ['texLayer', layer, 1], ['color', color, 3]]) geometry.setAttribute(name, new THREE.BufferAttribute(array, size))
    geometry.setIndex(new THREE.BufferAttribute(new Uint32Array(index.length), 1))
    t.index = index
    geometry.computeBoundingSphere()
    t.mesh = new THREE.Mesh(geometry, material)
    t.mesh.name = t.id
    t.mesh.visible = false
    this.group.add(t.mesh)
  }

  get stats() {
    const drawn = this.towns.flatMap((t) => t.houses.filter((h) => h.drawn)), tris = (g) => (g?.index?.count ?? 0) / 3
    return { villages: this.towns.length, houses: this.towns.reduce((n, t) => n + t.houses.length, 0), near: this.towns.filter((t) => t.houses.some((h) => h.drawn)).map((t) => t.id), meshes: drawn.length, triangles: drawn.reduce((n, h) => n + h.count / 3, 0) + this.props.group.children.reduce((n, m) => n + tris(m.geometry), 0), cards: this.rung.held.size, props: this.props.stats }
  }
}
