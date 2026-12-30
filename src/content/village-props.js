// The human villages' props drawn: each its mesh within near(size) of her and a card in the shared pool past that, out to propCull(size). A village's are merged as its houses are, one mesh for each width of map they wear and each cut, solid or cutout. Design: design/pocket/27-placing-content.md "The villages".
import THREE from '../three-instance.js'
import { createPropMaterial } from '../material.js'
import { photograph } from '../props/card-cache.js'
import { CardRung } from '../v2/render/card-rung.js'
import { propCull } from '../v2/render/gen-props.js'
import { cardPicture } from '../v2/render/shared-cards.js'
import { TOWN_PROPS, loadProp, mapArray } from '../v2/render/town-props.js'
import { glowCentre, glowFrame, glowMask, glowPhase, propGlow } from '../game/world/prop-glow.js'
import { PartedMesh } from './parted-mesh.js'

const HYSTERESIS = 2, SINK = 0.02
const FLAT = /-(fence|wall|gate)$/ // kinds whose card stands as the piece does: turned to face her, a row of them would come apart
/** Metres a prop `size` m long is its mesh within. */
const near = (size) => 10 + 8 * size

/** A prop's mesh as the layout lays it: its long axis along x, stood on y = 0 at its middle. */
async function loadKind(id) {
  const { geometry, map, foliage, tint } = await loadProp(id), b = geometry.boundingBox
  if (b.max.z - b.min.z > b.max.x - b.min.x) { geometry.rotateY(Math.PI / 2); geometry.computeBoundingBox() }
  const { min, max } = geometry.boundingBox
  geometry.translate(-(min.x + max.x) / 2, -min.y, -(min.z + max.z) / 2)
  geometry.computeBoundingBox()
  geometry.computeBoundingSphere()
  return { id, geometry, map, foliage, tint: new THREE.Color(tint), size: TOWN_PROPS[id].size, glow: TOWN_PROPS[id].glow ?? null, hx: geometry.boundingBox.max.x, hz: geometry.boundingBox.max.z, tall: geometry.boundingBox.max.y }
}

export class VillageProps {
  /** `towns` towns.json's; `surface(x, z)` the drawn ground's height; `cards` the shared pool, uploaded by the caller. */
  static async create({ renderer, cards, towns, surface }) {
    const ids = [...new Set(towns.flatMap((t) => t.props.map((p) => p.id)))], kinds = new Map((await Promise.all(ids.map(loadKind))).map((k) => [k.id, k])), sheets = new Map()
    for (const k of kinds.values()) {
      const bounds = { halfX: k.hx, halfZ: k.hz, height: k.tall }, side = k.map.image.width
      k.card = FLAT.test(k.id) ? 'fixed' : 'spun'
      k.picture = cards.addPicture(cardPicture(k.card, bounds))
      photograph(`prop/${k.id}@0${k.card === 'fixed' ? '/fixed' : ''}`, () => cards.bake(renderer, k.picture, k.geometry, k.map, bounds, k.card))
      if (!sheets.has(side)) sheets.set(side, { maps: [], glows: false })
      const sheet = sheets.get(side), known = sheet.maps.findIndex((m) => m.map === k.map)
      k.sheet = sheet
      k.layer = known < 0 ? sheet.maps.push({ map: k.map, opaque: !k.foliage, glow: k.glow?.map === true }) - 1 : known
      if (sheet.maps[k.layer].opaque === k.foliage) throw new Error(`village props: ${k.id} shares a map with a kind cut differently`)
      sheet.glows ||= k.glow !== null
    }
    for (const [side, sheet] of sheets) {
      const array = mapArray(sheet.maps, side)
      sheet.materials = [false, true].map((cut) => createPropMaterial(array, { vertexColors: true, side: cut ? THREE.DoubleSide : THREE.FrontSide }))
      sheet.glow = sheet.glows ? sheet.materials.map(propGlow) : []
    }
    return new VillageProps(cards, towns, kinds, [...sheets.values()], surface)
  }

  constructor(cards, towns, kinds, sheets, surface) {
    this.sheets = sheets
    this.group = new THREE.Group()
    this.group.name = 'village-props'
    this.towns = new Map(towns.map((t) => {
      const props = []
      for (const p of t.props) {
        const kind = kinds.get(p.id), under = p.on === undefined ? null : props[p.on], c = Math.cos(p.yaw), s = Math.sin(p.yaw)
        if (under === undefined) throw new Error(`village props: ${t.id}'s ${p.id} stands on nothing`)
        const y = under ? under.y + under.kind.tall : Math.min(...[[0, 0], [-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => surface(p.x + a * kind.hx * c + b * kind.hz * s, p.z - a * kind.hx * s + b * kind.hz * c)))
        const own = { x: p.x, y: y - SINK, z: p.z, yaw: p.yaw, kind, phase: glowPhase(p.x, p.z), near: false, drawn: false, from: 0, count: 0, mesh: null, card: -1, cardAt: -1, cardSeen: 0 }
        own.matrix = new THREE.Matrix4().makeRotationY(kind.card === 'fixed' ? p.yaw : 0).setPosition(own.x, own.y, own.z)
        if (kind.glow) { const [gx, gy, gz] = glowCentre(kind.glow, kind.tall); own.glow = kind.glow; own.light = [gx * c + gz * s, gy, -gx * s + gz * c] }
        props.push(own)
      }
      return [t.id, { id: t.id, props, meshes: [] }]
    }))
    const all = [...this.towns.values()].flatMap((t) => t.props)
    this.glowing = all.filter((p) => p.kind.glow)
    this.rung = new CardRung(cards, 'village-props', all.length, 'village-props-card')
  }

  get materials() { return this.sheets.flatMap((s) => s.materials) }

  /** Merges the props of village `id`, some a step, with none of them drawn. */
  *build(id) {
    const t = this.towns.get(id)
    for (const sheet of this.sheets) for (const cut of [false, true]) {
      const props = t.props.filter((p) => p.kind.sheet === sheet && p.kind.foliage === cut)
      if (!props.length) continue
      const verts = props.reduce((n, p) => n + p.kind.geometry.attributes.position.count, 0), of = (size) => new Float32Array(verts * size), pos = of(3), nrm = of(3), uv = of(2), layer = of(1), color = of(3), glow = of(sheet.glows ? 3 : 0), glowColor = of(sheet.glows ? 3 : 0)
      const index = new Uint32Array(props.reduce((n, p) => n + p.kind.geometry.index.count, 0))
      let v = 0, o = 0, k = 0
      for (const p of props) {
        const { geometry, glow: lit, tall } = p.kind, P = geometry.attributes.position.array, N = geometry.attributes.normal.array, I = geometry.index.array, c = Math.cos(p.yaw), s = Math.sin(p.yaw), n = P.length / 3
        for (let i = 0; i < n * 3; i += 3) {
          const w = v * 3 + i
          pos[w] = p.x + P[i] * c + P[i + 2] * s; pos[w + 1] = p.y + P[i + 1]; pos[w + 2] = p.z - P[i] * s + P[i + 2] * c
          nrm[w] = N[i] * c + N[i + 2] * s; nrm[w + 1] = N[i + 1]; nrm[w + 2] = -N[i] * s + N[i + 2] * c
          p.kind.tint.toArray(color, w)
          if (lit) { glow[w] = lit.map ? 1 : glowMask(P[i], P[i + 1], P[i + 2], lit, tall); glow[w + 1] = p.phase; glow[w + 2] = lit.map ? 2 : lit.leaves ? 0 : 1; glowColor.set(lit.color, w) }
        }
        uv.set(geometry.attributes.uv.array, v * 2)
        layer.fill(p.kind.layer, v, v + n)
        for (let i = 0; i < I.length; i++) index[o + i] = I[i] + v
        p.from = o
        p.count = I.length
        v += n
        o += I.length
        if (++k % 8 === 0) yield
      }
      const mesh = new PartedMesh(`${id}-props`, [['position', pos, 3], ['normal', nrm, 3], ['uvProj', uv, 2], ['texLayer', layer, 1], ['color', color, 3], ...(sheet.glows ? [['propGlow', glow, 3], ['propGlowColor', glowColor, 3]] : [])], index, props, sheet.materials[cut ? 1 : 0])
      for (const p of props) p.mesh = mesh
      t.meshes.push(mesh)
      this.group.add(mesh.mesh)
      yield
    }
  }

  drop(id) {
    const t = this.towns.get(id)
    for (const m of t.meshes) m.dispose()
    t.meshes = []
    for (const p of t.props) p.mesh = null
  }

  /** Between begin() and end(), for each village not far off. */
  update(id, head) {
    const t = this.towns.get(id)
    for (const p of t.props) {
      const away = Math.hypot(p.x - head.x, p.z - head.z)
      p.near = away < near(p.kind.size) + (p.near ? HYSTERESIS : 0)
      const mesh = p.near && p.mesh !== null, whole = mesh || away > propCull(p.kind.size) || (this.rung.on(p, p.kind.picture, p.matrix, p.kind.tint) && this.rung.whole(p))
      if (p.mesh) p.mesh.draw(p, mesh || (p.drawn && !whole))
    }
  }
  begin() { this.rung.begin() }
  end() { this.rung.end() }

  /** The glowing props' swell at `t` seconds and `dayness`; returns the torch slots for those nearest (x, z), for lighting.setTorches. */
  glow(t, dayness, x, z) { return glowFrame(this.sheets.flatMap((s) => s.glow), this.glowing, t, dayness, x, z) }

  get stats() {
    const all = [...this.towns.values()], drawn = all.flatMap((t) => t.props.filter((p) => p.drawn))
    return { props: all.reduce((n, t) => n + t.props.length, 0), meshes: drawn.length, triangles: drawn.reduce((n, p) => n + p.count / 3, 0), cards: this.rung.held.size, calls: all.reduce((n, t) => n + t.meshes.filter((m) => m.mesh.visible).length, 0) }
  }
}
