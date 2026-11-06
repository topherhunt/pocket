// The debug overlay (design/pocket/systems/v5-client.md §C Debug): on the built world, each room's border and its pathability graph, drawn through the terrain so they read from the air. Built from world.json on first show; while hidden it is not in the scene graph's draw list and costs nothing per frame.
//
// Layers (each its own toggle, each one draw call): borders (world.roomBounds[].loops, hued by room), graph (walk.edges by kind), nodes (walk.nodes by kind), places (towns, settlements, ruins, hermitages, labyrinths, mouths, the Vault, portals, the wreck, the hut and docks) and guardians (their bodies and doors). Nodes and places draw as points with pillars up to the sky.

export const LAYERS = ['borders', 'graph', 'nodes', 'places', 'guardians']

const LIFT_M = 1.5 // lines and points ride this far over the ground they name
const PILLAR_M = 60
const EDGE = { path: 0x6bd36b, bridge: 0xf2d24a, ladder: 0xf29a3d, rope: 0xf29a3d, drop: 0xe0524d, hidden: 0x8a8a8a, door: 0xd24ad2 }
const NODE = { glade: 0xa8f0a8, exit: 0xffffff, door: 0xd24ad2, feature: 0x5aa8ff, lair: 0xff5a5a }
const PLACE = { towns: 0xffd24a, settlements: 0xffa84a, ruins: 0xb0b0b0, hermitages: 0xc9a0ff, labyrinths: 0x9a6bff, forts: 0xc05040, mouths: 0x7a5a3a, portals: 0x4affee, vault: 0x4affee, wreck: 0xffffff, hut: 0xffffff, docks: 0x4aa8ff }
const GUARDIAN = 0xff3030
const GUARDIAN_DOOR = 0xff9a30

function hue(THREE, k, n) {
  return new THREE.Color().setHSL(k / n, 0.85, 0.62)
}

/** `world` is world.json. The result: { group, setLayer(name, on), layers(), show(on), shown, stats }. */
export function createOverlay({ THREE, scene, world }) {
  const group = new THREE.Group()
  group.name = 'qa-debug-overlay'
  group.visible = false
  scene.add(group)
  const parts = new Map() // layer -> object
  const want = new Map(LAYERS.map((l) => [l, true]))
  let shown = false
  const stats = { draws: 0, segments: 0, points: 0 }

  const material = (more) => ({ depthTest: false, depthWrite: false, transparent: true, fog: false, ...more })
  const lines = (name, pos, col) => {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
    g.computeBoundingSphere()
    const o = new THREE.LineSegments(g, new THREE.LineBasicMaterial(material({ vertexColors: true })))
    Object.assign(o, { name: `qa-debug-${name}`, renderOrder: 900, frustumCulled: false })
    stats.segments += pos.length / 6
    return o
  }
  const points = (name, pos, col, size) => {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
    const o = new THREE.Points(g, new THREE.PointsMaterial(material({ vertexColors: true, size, sizeAttenuation: false })))
    Object.assign(o, { name: `qa-debug-${name}`, renderOrder: 901, frustumCulled: false })
    stats.points += pos.length / 3
    return o
  }
  const rgb = (c) => {
    if (c === undefined) throw new Error('overlay: a kind has no colour; add it to the tables at the top')
    return [(c >> 16 & 255) / 255, (c >> 8 & 255) / 255, (c & 255) / 255]
  }

  // Line vertices and colours for a set of marks, each a pillar from the ground up and a point on it.
  const marks = (name, list, size) => {
    const lp = [], lc = [], pp = [], pc = []
    for (const m of list) {
      const c = rgb(m.c), h = m.h ?? PILLAR_M
      lp.push(m.x, m.y + LIFT_M, m.z, m.x, m.y + LIFT_M + h, m.z)
      lc.push(...c, ...c)
      pp.push(m.x, m.y + LIFT_M, m.z)
      pc.push(...c)
    }
    return [lines(`${name}-pillars`, lp, lc), points(name, pp, pc, size)]
  }

  const build = {
    borders() {
      const pos = [], col = []
      const n = world.roomBounds.length
      world.roomBounds.forEach((b, k) => {
        if (b.loops.length === 0) throw new Error(`overlay: room ${b.room} has no border loop; re-bake the world`)
        const c = hue(THREE, k, n)
        for (const loop of b.loops) {
          for (let i = 0; i < loop.length; i += 3) {
            const j = (i + 3) % loop.length
            pos.push(loop[i], loop[i + 1] + LIFT_M, loop[i + 2], loop[j], loop[j + 1] + LIFT_M, loop[j + 2])
            col.push(c.r, c.g, c.b, c.r, c.g, c.b)
          }
        }
      })
      return [lines('borders', pos, col)]
    },
    graph() {
      const at = new Map(world.walk.nodes.map((nd) => [nd.id, nd]))
      const pos = [], col = []
      for (const e of world.walk.edges) {
        const a = at.get(e.a), b = at.get(e.b), c = rgb(EDGE[e.kind])
        pos.push(a.x, a.y + LIFT_M, a.z, b.x, b.y + LIFT_M, b.z)
        col.push(...c, ...c)
      }
      return [lines('graph', pos, col)]
    },
    nodes() {
      return marks('nodes', world.walk.nodes.map((nd) => ({ x: nd.x, y: nd.y, z: nd.z, c: NODE[nd.kind], h: nd.kind === 'glade' ? 8 : 20 })), 4)
    },
    places() {
      const P = world.places, list = []
      for (const k of ['towns', 'settlements', 'ruins', 'hermitages', 'labyrinths', 'forts', 'mouths', 'portals']) for (const q of P[k]) list.push({ x: q.x, y: q.y, z: q.z, c: PLACE[k], h: k === 'towns' ? 120 : PILLAR_M })
      if (P.vault !== null) list.push({ x: P.vault.x, y: P.vault.y, z: P.vault.z, c: PLACE.vault, h: 120 })
      for (const k of ['wreck', 'hut']) list.push({ x: P[k].x, y: P[k].y, z: P[k].z, c: PLACE[k], h: 80 })
      for (const d of world.docks) list.push({ x: d.x, y: d.y, z: d.z, c: PLACE.docks, h: 30 })
      return marks('places', list, 9)
    },
    guardians() {
      const list = []
      for (const g of world.places.guardians) {
        list.push({ x: g.x, y: g.y, z: g.z, c: GUARDIAN, h: 100 })
        list.push({ x: g.door.x, y: g.door.y, z: g.door.z, c: GUARDIAN_DOOR, h: 40 })
      }
      return marks('guardians', list, 9)
    },
  }

  const sync = () => {
    for (const l of LAYERS) {
      const on = shown && want.get(l)
      if (on && !parts.has(l)) {
        const objs = build[l]()
        const g = new THREE.Group()
        g.name = `qa-debug-layer-${l}`
        for (const o of objs) g.add(o)
        parts.set(l, g)
        group.add(g)
      }
      if (parts.has(l)) parts.get(l).visible = on
    }
    group.visible = shown
    stats.draws = [...parts].reduce((n, [l, g]) => n + (shown && want.get(l) ? g.children.length : 0), 0)
  }

  return {
    group,
    stats,
    get shown() { return shown },
    show(on) { shown = on; sync() },
    setLayer(name, on) {
      if (!want.has(name)) throw new Error(`overlay: no layer ${name}`)
      want.set(name, on)
      sync()
    },
    layers: () => LAYERS.map((l) => ({ name: l, on: want.get(l) })),
    dispose() {
      scene.remove(group)
      group.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose() })
    },
  }
}
