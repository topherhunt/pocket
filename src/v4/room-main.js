// The room lab (v4-room.html): one room of the graph, meshed, with its paths, exits, landmark, feature, hidden spots and props, inside the macro backdrop (shrunk about the room by the room's own scale) with the room's cells cut out. Double-click to stand where you clicked.
import THREE from '../three-instance.js'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { SEED } from '../v2/config.js'
import { BIOMES } from '../v3/biomes.js'
import { loadMacro } from './macro.js'
import { planGraph } from './graph.js'
import { planRoom } from './room.js'
import { LOOK, meshRoom } from './room-mesh.js'
import { EDGE_COLOUR, LOCK_COLOUR } from './palette.js'

const params = new URLSearchParams(location.search)
const $ = (id) => document.getElementById(id)
const state = { seed: +(params.get('seed') ?? 1), rooms: +(params.get('rooms') ?? 90), room: params.get('room') === null ? null : +params.get('room') }
const show = { paths: true, trees: true, backdrop: true, markers: true }
for (const k of params.get('hide')?.split(',') ?? []) { if (!(k in show)) throw new Error(`hide: unknown layer ${k}`); show[k] = false }
const SKY = { forest: 0x9fb4c0, jungle: 0x8fa89a, swamp: 0x8c9488, snow: 0xc8d4e0, canyon: 0xd8b89a, desert: 0xe6d6b0 }

const stage = $('stage')
const renderer = new THREE.WebGLRenderer({ antialias: true })
renderer.setPixelRatio(Math.min(2, devicePixelRatio))
stage.append(renderer.domElement)
const scene = new THREE.Scene()
const camera = new THREE.PerspectiveCamera(60, 1, 0.3, 12000)
const controls = new OrbitControls(camera, renderer.domElement)
controls.enableDamping = true
scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x3a3020, 1.1))
const sun = new THREE.DirectionalLight(0xfff1dc, 1.6)
sun.position.set(...LOOK.sun)
scene.add(sun)

const macro = await loadMacro({ seed: SEED, get: (p) => fetch(p), root: `/world-v3/${SEED}` })
let graph = null, groups = {}, plan = null, standing = false

function resize() {
  const r = stage.getBoundingClientRect()
  renderer.setSize(r.width, r.height)
  camera.aspect = r.width / r.height
  camera.updateProjectionMatrix()
}
addEventListener('resize', resize)

const linear = (c) => c.map((v) => Math.pow(Math.max(0, v), 2.2))
function geometryOf(L) {
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(L.position, 3))
  const col = new Float32Array(L.colour.length)
  for (let i = 0; i < col.length; i++) col[i] = Math.pow(Math.max(0, L.colour[i]), 2.2)
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3))
  geo.setIndex(new THREE.BufferAttribute(L.index, 1))
  geo.computeVertexNormals()
  return geo
}

function label(text, colour = '#fff') {
  const c = document.createElement('canvas')
  const ctx = c.getContext('2d')
  ctx.font = 'bold 28px monospace'
  const lines = text.split('\n')
  c.width = Math.max(...lines.map((l) => ctx.measureText(l).width)) + 20
  c.height = lines.length * 34 + 12
  ctx.font = 'bold 28px monospace'
  ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fillRect(0, 0, c.width, c.height)
  ctx.fillStyle = colour
  lines.forEach((l, i) => ctx.fillText(l, 10, 34 + i * 34))
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false }))
  sp.scale.set(c.width / 5, c.height / 5, 1)
  sp.renderOrder = 10
  return sp
}

function clear() {
  for (const g of Object.values(groups)) {
    scene.remove(g)
    g.traverse((o) => { o.geometry?.dispose(); if (o.material) [o.material].flat().forEach((m) => { m.map?.dispose(); m.dispose() }) })
  }
  groups = {}
}

function backdrop(p) {
  const n = macro.n, s = p.scale, [cx, cz] = p.centre
  const pos = new Float32Array(n * n * 3), col = new Float32Array(n * n * 3)
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const k = j * n + i
    pos.set([cx + (macro.x(i) - cx) * s, p.base + (macro.height[k] - p.base) * s, cz + (macro.z(j) - cz) * s], k * 3)
    const c = macro.land[k] ? BIOMES[macro.biome[k]].map.map((v) => v / 255) : [0.55, 0.52, 0.45]
    col.set(linear(c.map((v) => v * 0.85)), k * 3)
  }
  const index = []
  for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
    const a = j * n + i, b = a + 1, c = a + n + 1, d = a + n
    if ([a, b, c, d].some((k) => graph.label[k] === p.id)) continue
    index.push(a, c, b, a, d, c)
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3))
  geo.setIndex(index)
  geo.computeVertexNormals()
  const g = new THREE.Group()
  g.add(new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true })))
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(30000, 30000), new THREE.MeshLambertMaterial({ color: 0x2f5f78 }))
  sea.rotation.x = -Math.PI / 2
  sea.position.y = p.base * (1 - s)
  g.add(sea)
  return g
}

function trees(p) {
  const g = new THREE.Group()
  const n = p.trees.length / 4
  if (!n) return g
  const conifer = p.biome === 'snow' || p.biome === 'forest'
  const H = p.treeHeight
  const trunk = new THREE.CylinderGeometry(0.12 * H * 0.15, 0.2 * H * 0.15, H * 0.45, 5).translate(0, H * 0.22, 0)
  const crown = (conifer ? new THREE.ConeGeometry(H * 0.28, H * 0.75, 6) : new THREE.IcosahedronGeometry(H * 0.33, 0)).translate(0, H * (conifer ? 0.6 : 0.65), 0)
  const crownColour = { forest: [0.12, 0.22, 0.1], jungle: [0.1, 0.25, 0.08], swamp: [0.2, 0.24, 0.12], snow: [0.2, 0.28, 0.22], canyon: [0.4, 0.42, 0.2], desert: [0.3, 0.42, 0.2] }[p.biome]
  const mt = new THREE.InstancedMesh(trunk, new THREE.MeshLambertMaterial({ color: 0x4a3626 }), n)
  const mc = new THREE.InstancedMesh(crown, new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true }), n)
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), v = new THREE.Vector3(), c = new THREE.Color()
  for (let t = 0; t < n; t++) {
    const [x, y, z, sc] = p.trees.subarray(t * 4, t * 4 + 4)
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), t * 2.4)
    m.compose(v.set(x, y - 0.2, z), q, s.set(sc, sc, sc))
    mt.setMatrixAt(t, m); mc.setMatrixAt(t, m)
    const k = Math.min(p.h - 1, Math.round((z - p.z0) / p.g)) * p.w + Math.min(p.w - 1, Math.round((x - p.x0) / p.g))
    const l = 1 - 0.5 * p.canopy[k]
    c.setRGB(...linear(crownColour.map((u) => u * l * (0.85 + 0.3 * ((t * 0.618) % 1)))))
    mc.setColorAt(t, c)
  }
  g.add(mt, mc)
  return g
}

function hedges(p) {
  const n = p.hedges.length / 4
  const mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshLambertMaterial({ color: new THREE.Color().setRGB(...linear([0.13, 0.24, 0.1])), flatShading: true }), Math.max(1, n))
  mesh.count = n
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), s = new THREE.Vector3()
  for (let t = 0; t < n; t++) {
    const [x, y, z, sc] = p.hedges.subarray(t * 4, t * 4 + 4)
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), t * 2.4)
    mesh.setMatrixAt(t, m.compose(v.set(x, y + 1.4 * sc, z), q, s.set(1.5 * sc, 1.9 * sc, 1.5 * sc)))
  }
  return mesh
}

function rocks(p) {
  const n = p.rocks.length / 4
  const mesh = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), new THREE.MeshLambertMaterial({ color: new THREE.Color().setRGB(...linear(LOOK.rock[p.biome])), flatShading: true }), Math.max(1, n))
  mesh.count = n
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), s = new THREE.Vector3()
  for (let t = 0; t < n; t++) {
    const [x, y, z, sc] = p.rocks.subarray(t * 4, t * 4 + 4)
    q.setFromEuler(new THREE.Euler(t, t * 1.7, t * 0.3))
    mesh.setMatrixAt(t, m.compose(v.set(x, y + sc * 0.3, z), q, s.set(sc * 1.3, sc * 0.8, sc)))
  }
  return mesh
}

function nodeY(p, x, z) {
  const k = Math.min(p.h - 1, Math.round((z - p.z0) / p.g)) * p.w + Math.min(p.w - 1, Math.round((x - p.x0) / p.g))
  return p.F[k]
}

function overlay(p) {
  const g = new THREE.Group()
  for (const path of p.paths) {
    const pts = path.pts.map(([x, z]) => new THREE.Vector3(x, nodeY(p, x, z) + 0.4, z))
    g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: path.spur ? 0x6dff7a : path.loop ? 0xffb050 : 0xffffff, depthTest: false, transparent: true, opacity: path.spur ? 0.45 : 0.7 })))
  }
  const dot = new THREE.SphereGeometry(1.2, 8, 6)
  const KIND = { exit: 0x4ad8ff, place: 0xffd84a, feature: 0xffd84a, cave: 0xc27bff, treasure: 0x6dff7a, lair: 0xff4a4a, way: 0xffffff }
  for (const nd of p.nodes) {
    const s = new THREE.Mesh(dot, new THREE.MeshBasicMaterial({ color: KIND[nd.kind], depthTest: false }))
    s.position.set(nd.at[0], nodeY(p, ...nd.at) + 1, nd.at[1])
    if (nd.glade) s.scale.setScalar(2)
    s.renderOrder = 5
    g.add(s)
  }
  return g
}

function markers(p) {
  const g = new THREE.Group()
  for (const ex of p.exits) {
    const [x, z] = ex.dir === 'up' ? ex.inner : ex.door
    const y = nodeY(p, x, z)
    const colour = EDGE_COLOUR[ex.kind]
    const post = new THREE.CylinderGeometry(0.35, 0.45, 5, 6).translate(0, 2.5, 0)
    const [ux, uz] = [ex.inner[0] - ex.door[0], ex.inner[1] - ex.door[1]]
    const ul = Math.hypot(ux, uz) || 1
    for (const side of [-1, 1]) {
      const m = new THREE.Mesh(post, new THREE.MeshLambertMaterial({ color: colour, emissive: colour, emissiveIntensity: 0.4 }))
      m.position.set(x + side * (-uz / ul) * 4, y, z + side * (ux / ul) * 4)
      g.add(m)
    }
    if (ex.lock !== null) {
      const lock = graph.locks[ex.lock]
      const bar = new THREE.Mesh(new THREE.BoxGeometry(8, 3, 0.6), new THREE.MeshLambertMaterial({ color: LOCK_COLOUR[lock.kind], transparent: true, opacity: 0.75 }))
      bar.position.set(x, y + 1.5, z)
      bar.rotation.y = Math.atan2(ux, uz)
      g.add(bar)
    }
    const lock = ex.lock !== null ? `\nlock ${graph.locks[ex.lock].order + 1}: ${graph.locks[ex.lock].what}` : ''
    const dir = ex.dir === 'down' ? ' (drop down)' : ex.dir === 'up' ? ' (you land here)' : ''
    const sp = label(`${ex.kind}${dir} -> room ${ex.to} (${graph.rooms[ex.to].biome}, L${graph.rooms[ex.to].level})${lock}`, colour)
    sp.position.set(x, y + 9, z)
    g.add(sp)
  }
  if (p.place) {
    const [x, z] = p.place.at, y = nodeY(p, x, z)
    const kind = p.place.kind
    if (kind === 'town' || kind === 'settlement') {
      const box = new THREE.BoxGeometry(6, 4, 8).translate(0, 2, 0)
      const roof = new THREE.ConeGeometry(5.5, 3, 4).rotateY(Math.PI / 4).translate(0, 5.5, 0)
      const count = kind === 'town' ? 9 : 5
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2, r = p.place.radius * 0.55
        const hx = x + Math.cos(a) * r, hz = z + Math.sin(a) * r
        const house = new THREE.Group()
        house.add(new THREE.Mesh(box, new THREE.MeshLambertMaterial({ color: 0xb59a74 })), new THREE.Mesh(roof, new THREE.MeshLambertMaterial({ color: 0x6b3b2a })))
        house.position.set(hx, nodeY(p, hx, hz), hz)
        house.rotation.y = -a
        g.add(house)
      }
    } else if (kind === 'wreck') {
      const hull = new THREE.Mesh(new THREE.BoxGeometry(5, 3, 16), new THREE.MeshLambertMaterial({ color: 0x5a4030 }))
      hull.position.set(x, y + 1, z); hull.rotation.set(0.3, 0.7, 0.2)
      g.add(hull)
    } else if (kind === 'vault') {
      const mono = new THREE.Mesh(new THREE.BoxGeometry(6, 18, 6), new THREE.MeshLambertMaterial({ color: 0x1a1a22 }))
      mono.position.set(x, y + 9, z)
      g.add(mono)
    }
    const sp = label(`${kind}${p.place.people ? ` (${p.place.people})` : ''}`, '#ffd84a')
    sp.position.set(x, y + 20, z)
    g.add(sp)
  }
  if (p.cave) {
    const [x, z] = p.cave.mouth
    const arch = new THREE.Mesh(new THREE.BoxGeometry(4, 4.5, 2), new THREE.MeshBasicMaterial({ color: 0x050308 }))
    arch.position.set(x, nodeY(p, x, z) + 2.2, z)
    arch.lookAt(p.cave.inner[0], arch.position.y, p.cave.inner[1])
    g.add(arch)
    const sp = label(`cave ${p.cave.id}`, '#c27bff')
    sp.position.set(x, arch.position.y + 8, z)
    g.add(sp)
  }
  if (p.feature) g.add(feature(p))
  for (const t of p.treasures) {
    const [x, z] = t.at, y = nodeY(p, x, z)
    if (t.what === 'chest') {
      const chest = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.9, 0.9), new THREE.MeshLambertMaterial({ color: 0x8a5a2a, emissive: 0x5a3a00, emissiveIntensity: 0.3 }))
      chest.position.set(x, y + 0.45, z)
      g.add(chest)
    } else {
      const nest = new THREE.Mesh(new THREE.TorusGeometry(1.1, 0.4, 6, 12).rotateX(Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0x8a7550 }))
      nest.position.set(x, y + 0.3, z)
      g.add(nest)
      for (let e = 0; e < 3; e++) {
        const egg = new THREE.Mesh(new THREE.SphereGeometry(0.35, 8, 6).scale(1, 1.3, 1), new THREE.MeshLambertMaterial({ color: 0xe8e0c8 }))
        egg.position.set(x + Math.cos(e * 2.1) * 0.4, y + 0.5, z + Math.sin(e * 2.1) * 0.4)
        g.add(egg)
      }
    }
    const sp = label(`treasure: ${t.what}`, '#6dff7a')
    sp.position.set(x, y + 6, z)
    g.add(sp)
  }
  if (p.lair) {
    const [x, z] = p.lair.at, y = nodeY(p, x, z)
    const mark = new THREE.Mesh(new THREE.IcosahedronGeometry(1.6, 0), new THREE.MeshLambertMaterial({ color: 0xc02020, emissive: 0x801010, emissiveIntensity: 0.5, flatShading: true }))
    mark.position.set(x, y + 2, z)
    g.add(mark)
    const sp = label('lair: hard fight', '#ff4a4a')
    sp.position.set(x, y + 8, z)
    g.add(sp)
  }
  const wood = new THREE.MeshLambertMaterial({ color: 0x7a5a3a })
  for (const b of p.bridges) {
    const a = new THREE.Vector3(...b.from), c = new THREE.Vector3(...b.to)
    const len = a.distanceTo(c)
    const deck = new THREE.Mesh(new THREE.BoxGeometry(b.width, 0.4, len), wood)
    deck.position.copy(a).add(c).multiplyScalar(0.5).add(new THREE.Vector3(0, 0.3, 0))
    deck.lookAt(c.x, c.y + 0.3, c.z)
    g.add(deck)
  }
  const fallMat = new THREE.MeshLambertMaterial({ color: 0xdcecff, transparent: true, opacity: 0.8, side: THREE.DoubleSide, emissive: 0x8aa8c0, emissiveIntensity: 0.3 })
  for (const f of p.falls) {
    const k = f.node
    const water = p.waterY[k]
    const top = f.kind === 'wall' ? p.Hh[k] + 0.5 : water
    const bottom = f.kind === 'wall' ? water : p.Hl[k]
    if (top - bottom < 1) continue
    const sheet = new THREE.Mesh(new THREE.PlaneGeometry(f.half * 2, top - bottom), fallMat)
    const [dx, dz] = f.dir
    sheet.position.set(f.at[0], (top + bottom) / 2, f.at[1])
    sheet.rotation.y = Math.atan2(dx, dz)
    g.add(sheet)
  }
  return g
}

/** A corridor's centrepiece: a giant tree, a great skeleton or a ring of standing stones (a lake is in the mesh). */
function feature(p) {
  const g = new THREE.Group()
  const { kind } = p.feature, [x, z] = p.feature.at, y = nodeY(p, x, z)
  g.position.set(x, y, z)
  if (kind === 'tree') {
    g.add(new THREE.Mesh(new THREE.CylinderGeometry(1.6, 3, 22, 9).translate(0, 11, 0), new THREE.MeshLambertMaterial({ color: 0x4a3626 })))
    for (const [dx, dy, dz, r] of [[0, 26, 0, 11], [6, 21, 3, 7], [-5, 22, -4, 7.5], [2, 19, -7, 6]]) {
      const c = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), new THREE.MeshLambertMaterial({ color: 0x24401c, flatShading: true }))
      c.position.set(dx, dy, dz)
      g.add(c)
    }
  } else if (kind === 'skeleton') {
    const bone = new THREE.MeshLambertMaterial({ color: 0xe0d6bc })
    g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 26, 6).rotateZ(Math.PI / 2).translate(0, 1.5, 0), bone))
    for (let r = 0; r < 9; r++) {
      const rib = new THREE.Mesh(new THREE.TorusGeometry(4.5 - Math.abs(r - 4) * 0.4, 0.35, 5, 12, Math.PI * 0.85).rotateY(Math.PI / 2), bone)
      rib.position.set(-10 + r * 2.4, 1.5, 0)
      rib.rotation.x = 0.3
      g.add(rib)
    }
    const skull = new THREE.Mesh(new THREE.BoxGeometry(5, 3.5, 3.5), bone)
    skull.position.set(15, 1.8, 0); skull.rotation.z = -0.3
    g.add(skull)
    g.rotation.y = p.feature.at[0] % 3
  } else if (kind === 'stones') {
    for (let s = 0; s < 7; s++) {
      const a = (s / 7) * Math.PI * 2, hgt = 5 + (s % 3) * 1.5
      const st = new THREE.Mesh(new THREE.BoxGeometry(1.6, hgt, 1).translate(0, hgt / 2 - 0.3, 0), new THREE.MeshLambertMaterial({ color: 0x6f6a62, flatShading: true }))
      st.position.set(Math.cos(a) * 6, 0, Math.sin(a) * 6)
      st.rotation.set(0.05 * (s % 2), -a, 0.06 * ((s + 1) % 2))
      g.add(st)
    }
  }
  const sp = label(kind, '#ffd84a')
  sp.position.set(0, kind === 'tree' ? 36 : 12, 0)
  g.add(sp)
  return g
}

function build() {
  clear()
  graph ??= planGraph(macro, { seed: state.seed, rooms: state.rooms })
  if (state.room === null || !graph.rooms[state.room]) state.room = graph.start
  history.replaceState(null, '', `?seed=${state.seed}&rooms=${state.rooms}&room=${state.room}`)
  $('room').value = state.room
  const t0 = performance.now()
  plan = planRoom(graph, macro, state.room)
  const t1 = performance.now()
  const mesh = meshRoom(plan)
  const t2 = performance.now()
  const room = new THREE.Group()
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true })
  for (const name of ['low', 'floor', 'high', 'walls']) room.add(new THREE.Mesh(geometryOf(mesh[name]), name === 'walls' ? new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }) : mat))
  const water = new THREE.Mesh(geometryOf(mesh.water), new THREE.MeshLambertMaterial({ color: 0x3d6e80, transparent: true, opacity: 0.82 }))
  room.add(water)
  groups.room = room
  groups.trees = trees(plan)
  groups.trees.add(rocks(plan), hedges(plan))
  groups.paths = overlay(plan)
  groups.markers = markers(plan)
  groups.backdrop = backdrop(plan)
  for (const [k, g] of Object.entries(groups)) { g.visible = show[k] ?? true; scene.add(g) }
  const sky = SKY[plan.biome]
  const dark = 1 - 0.45 * plan.overgrowth * (plan.biome === 'forest' || plan.biome === 'jungle' || plan.biome === 'swamp' ? 1 : 0)
  scene.background = new THREE.Color(sky).multiplyScalar(dark)
  scene.fog = new THREE.Fog(scene.background, 400, 5000)

  const r = graph.rooms[state.room]
  const tris = Object.values(mesh).reduce((s, L) => s + L.index.length / 3, 0)
  let inside = 0, walk = 0
  for (let k = 0; k < plan.w * plan.h; k++) if (plan.sd[k] > 0) { inside++; walk += plan.walk[k] ? 1 : 0 }
  $('stats').textContent = [
    `room ${r.id}: ${r.biome}, level ${r.level}, ${plan.params.floorHa.toFixed(1)} ha (macro ${(r.area / 1e4).toFixed(1)} ha, scale ${plan.scale.toFixed(2)})`,
    `place ${r.place?.kind ?? 'none'}${r.cave !== undefined ? `, cave ${r.cave}` : ''}${plan.feature ? `, feature ${plan.feature.kind}` : ''}`,
    `${plan.treasures.length} treasures${plan.lair ? ', a lair' : ''}, overgrowth ${r.overgrowth.toFixed(2)}`,
    `path spacing ${plan.params.spacing.toFixed(0)} m, half-width ${plan.params.pathHalf.toFixed(1)} m, loops ${(plan.params.loopOdds * 100).toFixed(0)}%`,
    `${plan.nodes.length} path nodes, ${plan.paths.length} paths, ${plan.bridges.length} bridges, ${plan.falls.length} falls`,
    `barriers: ${Object.entries(plan.strokes.reduce((m, st) => ({ ...m, [st.kind]: (m[st.kind] ?? 0) + 1 }), {})).map(([k, n]) => `${n} ${k}`).join(', ') || 'none'}; ${plan.blobs.filter((b) => b.kind === 'ledge').length} ledges, ${plan.blobs.filter((b) => b.kind === 'hollow').length} hollows`,
    `standable ${((walk / inside) * 100).toFixed(0)}% of the inside`,
    `${(plan.trees.length / 4) | 0} trees, ${(plan.rocks.length / 4) | 0} rocks`,
    `grid ${plan.w}x${plan.h} at ${plan.g} m, ${(tris / 1000).toFixed(0)}k tris`,
    `plan ${(t1 - t0).toFixed(0)} ms, mesh ${(t2 - t1).toFixed(0)} ms`,
  ].join('\n')
  $('exits').innerHTML = plan.exits.map((ex) => {
    const lock = ex.lock !== null ? ` [lock ${graph.locks[ex.lock].order + 1}: ${graph.locks[ex.lock].kind}]` : ''
    return `<div><a href="?seed=${state.seed}&rooms=${state.rooms}&room=${ex.to}" class="qa-exit" style="color:${EDGE_COLOUR[ex.kind]}">${ex.kind} ${ex.dir === 'both' ? '' : ex.dir} -> ${ex.to}</a>${lock}</div>`
  }).join('')
  $('world').href = `/v4-world.html?seed=${state.seed}&rooms=${state.rooms}`
  if (!standing) overview()
  const cam = params.get('cam')?.split(',').map(Number)
  if (cam?.length === 6 && !standing) { camera.position.set(...cam.slice(0, 3)); controls.target.set(...cam.slice(3)); controls.update() }
  requestAnimationFrame(() => requestAnimationFrame(() => { window.__shot = true }))
}

function overview() {
  standing = false
  const [cx, cz] = graph.rooms[state.room].centroid
  const size = Math.max(plan.w, plan.h) * plan.g
  const y = nodeY(plan, cx, cz)
  controls.target.set(cx, y, cz)
  camera.position.set(cx + size * 0.35, y + size * 0.55, cz + size * 0.55)
  controls.update()
}

renderer.domElement.addEventListener('dblclick', (ev) => {
  const rect = renderer.domElement.getBoundingClientRect()
  const ray = new THREE.Raycaster()
  ray.setFromCamera(new THREE.Vector2(((ev.clientX - rect.left) / rect.width) * 2 - 1, -((ev.clientY - rect.top) / rect.height) * 2 + 1), camera)
  const hit = ray.intersectObjects(groups.room.children, false)[0]
  if (!hit) return
  standing = true
  const eye = hit.point.clone().add(new THREE.Vector3(0, 1.7, 0))
  const look = new THREE.Vector3().subVectors(eye, camera.position).setY(0).normalize()
  camera.position.copy(eye)
  controls.target.copy(eye).addScaledVector(look, 0.5)
  controls.update()
})

const toggles = $('toggles')
for (const k of Object.keys(show)) {
  const b = document.createElement('button')
  b.textContent = k
  b.className = `qa-toggle-${k}`
  b.classList.toggle('on', show[k])
  b.onclick = () => { show[k] = !show[k]; b.classList.toggle('on', show[k]); if (groups[k]) groups[k].visible = show[k] }
  toggles.append(b)
}
$('seed').value = state.seed
$('rooms').value = state.rooms
$('go').onclick = () => {
  const seed = +$('seed').value, rooms = +$('rooms').value
  if (seed !== state.seed || rooms !== state.rooms) graph = null
  Object.assign(state, { seed, rooms, room: +$('room').value })
  standing = false
  build()
}
$('prev').onclick = () => { state.room = (state.room + graph.rooms.length - 1) % graph.rooms.length; standing = false; build() }
$('next').onclick = () => { state.room = (state.room + 1) % graph.rooms.length; standing = false; build() }
$('overview').onclick = overview

resize()
build()
renderer.setAnimationLoop(() => { controls.update(); renderer.render(scene, camera) })
