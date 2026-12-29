// The world's wrecks and towns' props drawn (design/05-rendering.md "What the runtime draws"): the opening wreck (world.places.wreck), every sited one (world.wrecks), laid by v2/layers/wrecks.js, and any other groups of pieces (world/town-props.js lays a town's). A group within TOWN_BANDS.near of its edge draws whole, every piece's one mesh merged into one mesh per map side and cut (solid, cutout) on town-props.js's material, each side with its own map array so the 512 px shipwreck never raises the 256 px cargo's; past it each piece is a spun card in the shared pool out to propCull(size). A group leaving the merge stays in it until its cards have dissolved in; the merge is redone at most once a frame.

import THREE from '../../three-instance.js'
import { WRECK_KIT, layoutOpeningWreck, layoutWreck } from '../../v2/layers/wrecks.js'
import { createPropMaterial } from '../../material.js'
import { propCull } from '../../v2/render/gen-props.js'
import { TOWN_PROPS, loadProp, mapArray } from '../../v2/render/town-props.js'
import { TOWN_BANDS } from '../../v2/render/town-bands.js'
import { CardRung } from '../../v2/render/card-rung.js'
import { cardPicture } from '../../v2/render/shared-cards.js'
import { photograph } from '../../props/card-cache.js'
import { sharedCardsFor } from './card-pool.js'
import { glowCentre, glowFrame, glowMask, glowPhase, propGlow } from './prop-glow.js'

// Metres within which a wreck is seated again on the ground as it stands: a far one is seated on the base pitch the far terrain is drawn at, and the pager has the fine tiles in long before this.
const SEAT = 200

const spec = (id) => WRECK_KIT[id] ?? TOWN_PROPS[id]

// The geometry moved to rest on y = 0, centred in x, z; as { geometry, map, foliage, tint, foot }.
function settle(geometry, { map, foliage, tint }) {
  geometry.computeBoundingBox()
  const b = geometry.boundingBox
  geometry.translate(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2)
  geometry.computeBoundingBox()
  geometry.computeBoundingSphere()
  const box = geometry.boundingBox
  return { geometry, map, foliage, tint, foot: { hx: box.max.x, hz: box.max.z, h: box.max.y } }
}

/** A piece kind's mesh with its long axis on local +x, as the layout lays it. */
async function loadPiece(id) {
  const { geometry, ...rest } = await loadProp(id, spec(id))
  const b = geometry.boundingBox
  if (b.max.z - b.min.z > b.max.x - b.min.x) geometry.rotateY(Math.PI / 2)
  return settle(geometry, rest)
}

// Per card pool: each kind's picture by `${id}@${roll}` (every piece lies unrolled today, so `@0`), so the wrecks and the towns share a crate's.
const pictures = new WeakMap()

/** The spun picture of `piece` (kind `key`) in `cards`, photographed on first ask. */
function pictureOf(cards, renderer, key, piece) {
  if (!pictures.has(cards)) pictures.set(cards, new Map())
  const known = pictures.get(cards)
  if (known.has(key)) return known.get(key)
  const bounds = { halfX: piece.foot.hx, halfZ: piece.foot.hz, height: piece.foot.h }
  const i = cards.addPicture(cardPicture('spun', bounds))
  photograph(`prop/${key}`, () => cards.bake(renderer, i, piece.geometry, piece.map, bounds, 'spun'))
  known.set(key, i)
  return i
}

/** Every piece kind the world can lay, photographed into the shared pool with no world behind it: what the deploy's card bake records (debug/bake-cards.js). */
export async function bakePropCards({ scene, renderer }) {
  const ids = [...new Set([...Object.keys(WRECK_KIT), ...Object.keys(TOWN_PROPS)])]
  const flat = Object.fromEntries(await Promise.all(ids.map(async (id) => [id, await loadPiece(id)])))
  const cards = sharedCardsFor(scene)
  for (const id of ids) pictureOf(cards, renderer, `${id}@0`, flat[id])
}

export class Wrecks {
  /** The opening wreck at `opening` ({ x, z, nx, nz }, the cove) and `sites` (world.wrecks), seated on `ground.surface` with `ground.waterLevel` telling the opening's tideline. */
  static async create(scene, { opening: spawn, sites, ground, renderer }) {
    const wet = (x, z) => {
      const level = ground.waterLevel(x, z)
      return level !== null && ground.surface(x, z) < level + 0.3
    }
    const surface = (x, z) => ground.surface(x, z)
    const ids = [...new Set([...Object.keys(WRECK_KIT), 'crate', 'barrel', 'rope-coil', 'grain-sack', 'treasure-chest'])]
    const flat = Object.fromEntries(await Promise.all(ids.map(async (id) => [id, await loadPiece(id)])))
    const half = Object.fromEntries(ids.map((id) => [id, flat[id].foot]))
    const open = layoutOpeningWreck(spawn, { half, wet })
    const wrecks = [{ id: 'opening', x: spawn.x, z: spawn.z, pieces: open.pieces }, ...sites.map((s) => ({ id: s.id, x: s.x, z: s.z, pieces: layoutWreck(s, { half, surface }).pieces }))]
    return Wrecks.assemble(scene, { ground, renderer, name: 'wrecks', wrecks, flat, anchors: open.anchors })
  }

  /** Any groups of pieces ({ id, x, z, pieces: [{ id, x, z, yaw, roll, sink, r, scale?, on? }] }) drawn the same way, the kinds being WRECK_KIT or TOWN_PROPS ids; world/town-props.js lays a town's. A piece may be `scale`d, and stand `on` the top of an earlier piece of its group, by its index. */
  static async groups(scene, { ground, renderer, groups, name = 'props' }) {
    const ids = [...new Set(groups.flatMap((g) => g.pieces.map((p) => p.id)))]
    const flat = Object.fromEntries(await Promise.all(ids.map(async (id) => [id, await loadPiece(id)])))
    return Wrecks.assemble(scene, { ground, renderer, name, wrecks: groups, flat, anchors: null })
  }

  static assemble(scene, { ground, renderer, name, wrecks, flat, anchors }) {
    const kinds = new Map()
    for (const w of wrecks) for (const p of w.pieces) {
      const key = `${p.id}@${p.roll}`
      if (!kinds.has(key)) kinds.set(key, { key, id: p.id, roll: p.roll })
    }
    for (const k of kinds.values()) k.piece = flat[k.id]
    return new Wrecks(scene, { ground, renderer, name, wrecks, kinds, anchors })
  }

  constructor(scene, { ground, renderer, name, wrecks, kinds, anchors }) {
    if (!renderer) throw new Error('Wrecks: the far cards need the renderer to photograph them')
    this.anchors = anchors
    this.ground = ground
    this.group = new THREE.Group()
    this.group.name = name
    const index = new Map()
    const list = [...kinds.values()]
    const cards = sharedCardsFor(scene)
    // Per kind: its map's side, its layer in that side's map array, whether it is a cutout, its tint as a vertex and card colour, and its card picture; a map shared by kinds is one layer.
    const sides = new Map()
    for (const k of list) {
      index.set(k.key, index.size)
      const { map, foliage, tint } = k.piece
      if (!map.image) throw new Error(`Wrecks: ${k.id}'s map has no image to copy`)
      k.side = map.image.width
      if (!sides.has(k.side)) sides.set(k.side, new Map())
      const atlas = sides.get(k.side)
      const seen = atlas.get(map)
      if (seen && seen.opaque === foliage) throw new Error(`Wrecks: ${k.id} shares a map with a kind cut differently`)
      if (!seen) atlas.set(map, { map, opaque: !foliage, glow: spec(k.id).glow?.map === true, layer: atlas.size })
      k.layer = atlas.get(map).layer
      k.tint = new THREE.Color(tint)
      k.color = [k.tint.r, k.tint.g, k.tint.b]
      k.picture = pictureOf(cards, renderer, k.key, k.piece)
      k.glow = spec(k.id).glow ?? null
    }
    this.kinds = list
    // Per side: its map array (a crafted atlas is 2:1 and is stretched square) and, per cut, a material (a solid piece is closed and culls its back faces; a cutout shows both) and the merged mesh in the scene, or null while that half is empty.
    this.sides = new Map([...sides].map(([side, atlas]) => {
      const array = mapArray([...atlas.values()], side)
      const materials = [false, true].map((cut) => createPropMaterial(array, { vertexColors: true, side: cut ? THREE.DoubleSide : THREE.FrontSide }))
      const glows = list.some((k) => k.side === side && k.glow !== null)
      return [side, { array, materials, meshes: [null, null], glow: glows ? materials.map(propGlow) : null }]
    }))
    this._dirty = false
    // Every group: { id, x, z, reach, cull, seated, near, merged, pieces }, `seated` once seated on the ground as it stands within SEAT, `near` within TOWN_BANDS.near of its edge, `merged` while its pieces are in the merged mesh. Every piece: { id, x, y, z, yaw, roll, sink, scale, on, kind, size, foot, matrix } and CardRung's card fields.
    this.wrecks = wrecks.map((w) => {
      const pieces = w.pieces.map((p, k) => {
        const scale = p.scale ?? 1, on = p.on ?? null
        if (on !== null && !(on < k)) throw new Error(`Wrecks: ${w.id}'s piece ${k} stands on ${on}, which is not an earlier piece`)
        if (scale !== 1 && spec(p.id).glow !== undefined) throw new Error(`Wrecks: ${p.id} glows, and its glow is not scaled`)
        return { ...p, scale, on, y: 0, kind: index.get(`${p.id}@${p.roll}`), size: spec(p.id).size * scale, foot: list[index.get(`${p.id}@${p.roll}`)].piece.foot, matrix: new THREE.Matrix4(), card: -1, cardAt: -1, cardSeen: 0 }
      })
      const reach = Math.max(...pieces.map((p) => Math.hypot(p.x - w.x, p.z - w.z) + p.r))
      const wreck = { id: w.id, x: w.x, z: w.z, reach, cull: Math.max(...pieces.map((p) => propCull(p.size))), seated: false, near: false, merged: false, pieces }
      this._seat(wreck)
      return wreck
    })
    this.pieces = this.wrecks.flatMap((w) => w.pieces)
    this.glowing = this.pieces.filter((p) => list[p.kind].glow !== null)
    for (const p of this.glowing) {
      p.glow = list[p.kind].glow
      p.phase = glowPhase(p.x, p.z)
      const [x, y, z] = glowCentre(p.glow, list[p.kind].piece.foot.h), c = Math.cos(p.yaw), sn = Math.sin(p.yaw)
      p.light = [x * c + z * sn, y, -x * sn + z * c]
    }
    this.glowUniforms = [...this.sides.values()].flatMap((e) => e.glow ?? [])
    this.rung = new CardRung(cards, name, this.pieces.length, `${name}-card`)
    scene.add(this.group)
  }

  // Each of the wreck's pieces on the lowest ground under its box, or on the top of the piece it stands on, settled its `sink` into it.
  _seat(wreck) {
    for (const p of wreck.pieces) {
      if (p.on !== null) {
        const below = wreck.pieces[p.on]
        p.y = below.y + below.foot.h * below.scale - p.sink
      } else {
        const hx = p.foot.hx * p.scale, hz = p.foot.hz * p.scale
        const c = Math.cos(p.yaw), s = -Math.sin(p.yaw)
        let y = Infinity
        for (const [u, w] of [[0, 0], [-hx, -hz], [hx, -hz], [-hx, hz], [hx, hz]]) y = Math.min(y, this.ground.surface(p.x + c * u - s * w, p.z + s * u + c * w))
        p.y = y - p.sink
      }
      p.matrix.makeScale(p.scale, p.scale, p.scale).setPosition(p.x, p.y, p.z)
    }
  }

  get stats() {
    return { wrecks: this.wrecks.length, pieces: this.pieces.length, near: this.wrecks.filter((w) => w.near).length, merged: this.wrecks.filter((w) => w.merged).reduce((n, w) => n + w.pieces.length, 0), cards: this.rung.held.size, calls: [...this.sides.values()].reduce((n, e) => n + e.meshes.filter((m) => m !== null).length, 0) }
  }

  setShown(on) {
    this.group.visible = on
  }

  /** The groups near (x, z) merged, the far ones' pieces carded out to propCull, a wreck seated again as it comes within SEAT. Every frame; re-merges only when a group joined or left the merge. */
  update(x, z) {
    this.rung.begin()
    for (const w of this.wrecks) {
      const d = Math.hypot(w.x - x, w.z - z)
      if (!w.seated && d < SEAT) {
        w.seated = true
        this._seat(w)
        this._dirty = true
      }
      const edge = d - w.reach
      w.near = edge < TOWN_BANDS.near + (w.near ? TOWN_BANDS.hysteresis : 0)
      let merge = w.near
      if (!w.near && edge < w.cull) {
        for (const p of w.pieces) {
          if (Math.hypot(p.x - x, p.z - z) > propCull(p.size)) continue
          const k = this.kinds[p.kind]
          if (!this.rung.on(p, k.picture, p.matrix, k.tint) || !this.rung.whole(p)) merge = true
        }
      }
      if (merge === w.merged) continue
      w.merged = merge
      this._dirty = true
    }
    this.rung.end()
    if (this._dirty) this._merge()
  }

  /** The glowing pieces' swell at `t` seconds and `dayness` (clock.js daynessOfElev); returns the torch slots for those nearest (x, z), for lighting.setTorches. */
  glow(t, dayness, x, z) {
    return glowFrame(this.glowUniforms, this.glowing, t, dayness, x, z)
  }

  // Every merged group's pieces as one geometry per map side and cut, in world coordinates, in createPropMaterial's attributes: the mesh's own uv as uvProj, its map's layer as texLayer, its tint as colour.
  _merge() {
    this._dirty = false
    const shown = this.wrecks.filter((w) => w.merged).flatMap((w) => w.pieces)
    for (const [side, entry] of this.sides) for (const cut of [false, true]) {
      const old = entry.meshes[cut ? 1 : 0]
      if (old !== null) { this.group.remove(old); old.geometry.dispose() }
      const list = shown.filter((p) => this.kinds[p.kind].side === side && this.kinds[p.kind].piece.foliage === cut)
      if (!list.length) { entry.meshes[cut ? 1 : 0] = null; continue }
      let verts = 0, idx = 0
      for (const p of list) {
        const g = this.kinds[p.kind].piece.geometry
        verts += g.getAttribute('position').count
        idx += g.index.count
      }
      const pos = new Float32Array(verts * 3), nrm = new Float32Array(verts * 3), uv = new Float32Array(verts * 2)
      const layer = new Float32Array(verts), color = new Float32Array(verts * 3)
      const glow = entry.glow === null ? null : new Float32Array(verts * 3), glowColor = entry.glow === null ? null : new Float32Array(verts * 3)
      const ib = verts > 65535 ? new Uint32Array(idx) : new Uint16Array(idx)
      let v = 0, o = 0
      for (const p of list) {
        const kind = this.kinds[p.kind]
        const g = kind.piece.geometry
        const P = g.getAttribute('position').array, N = g.getAttribute('normal').array, I = g.index.array
        const c = Math.cos(p.yaw) * p.scale, sn = Math.sin(p.yaw) * p.scale
        const n = P.length / 3
        for (let k = 0; k < n; k++) {
          const j = k * 3, w = (v + k) * 3
          pos[w] = p.x + P[j] * c + P[j + 2] * sn
          pos[w + 1] = p.y + P[j + 1] * p.scale
          pos[w + 2] = p.z - P[j] * sn + P[j + 2] * c
          nrm[w] = (N[j] * c + N[j + 2] * sn) / p.scale
          nrm[w + 1] = N[j + 1]
          nrm[w + 2] = (-N[j] * sn + N[j + 2] * c) / p.scale
          color.set(kind.color, w)
          if (glow !== null && kind.glow !== null) {
            glow[w] = kind.glow.map ? 1 : glowMask(P[j], P[j + 1], P[j + 2], kind.glow, kind.piece.foot.h)
            glow[w + 1] = p.phase
            glow[w + 2] = kind.glow.map ? 2 : kind.glow.leaves ? 0 : 1
            glowColor.set(kind.glow.color, w)
          }
        }
        uv.set(g.getAttribute('uv').array, v * 2)
        layer.fill(kind.layer, v, v + n)
        for (let k = 0; k < I.length; k++) ib[o + k] = I[k] + v
        v += n
        o += I.length
      }
      const geo = new THREE.BufferGeometry()
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
      geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3))
      geo.setAttribute('uvProj', new THREE.BufferAttribute(uv, 2))
      geo.setAttribute('texLayer', new THREE.BufferAttribute(layer, 1))
      geo.setAttribute('color', new THREE.BufferAttribute(color, 3))
      if (glow !== null) {
        geo.setAttribute('propGlow', new THREE.BufferAttribute(glow, 3))
        geo.setAttribute('propGlowColor', new THREE.BufferAttribute(glowColor, 3))
      }
      geo.setIndex(new THREE.BufferAttribute(ib, 1))
      geo.computeBoundingSphere()
      const mesh = new THREE.Mesh(geo, entry.materials[cut ? 1 : 0])
      mesh.name = `${this.group.name}-${side}${cut ? '-cut' : ''}`
      this.group.add(mesh)
      entry.meshes[cut ? 1 : 0] = mesh
    }
  }

  dispose() {
    this.group.removeFromParent()
    this.rung.dispose()
    for (const e of this.sides.values()) {
      for (const m of e.meshes) if (m !== null) m.geometry.dispose()
      for (const m of e.materials) m.dispose()
      e.array.dispose()
    }
  }
}
