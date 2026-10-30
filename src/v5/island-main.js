// The v5 island (v5-island.html): every room of the room map from the bake (scripts/bake-v5-island.mjs), each drawn from its top surface on the island's shared 1 m lattice at a stride set by its distance, skirted where it meets its neighbours, and the rooms nearest the eye built at full detail in a worker. ?room= stands you at a room's entrance (?exit= picks which).
import THREE from '../three-instance.js'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { styleOf } from './style.js'
import { LOOK } from './mesh.js'

const params = new URLSearchParams(location.search)
const $ = (id) => document.getElementById(id)
addEventListener('error', (ev) => { $('here').innerHTML = `<span style="color:#ff4a4a">${ev.message}</span>` })
const EYE = 1.7, SKIRT = 30, FULL = 4 // eye height; how far a room's edge drops to hide its seam with the next; full-detail rooms kept
const LOD = [[150, 1], [450, 2], [1000, 4], [Infinity, 8]] // stride by distance to a room's ground

const res = await fetch('/world-v5/index.json')
if (!res.ok) throw new Error('no island bake: run node scripts/bake-v5-island.mjs')
const index = await res.json(), seed = index.seed, roomCount = index.rooms.length
if (+(params.get('seed') ?? seed) !== seed || +(params.get('rooms') ?? roomCount) !== roomCount) throw new Error(`the island is baked for seed ${seed} with ${roomCount} rooms`)
const rooms = await Promise.all(index.rooms.map(async (r) => {
  const res = await fetch(`/world-v5/r${r.id}.bin`)
  if (!res.ok) throw new Error(`room ${r.id}: no bake`)
  const buf = await res.arrayBuffer(), N = r.n * r.n
  let o = 0
  const take = (T, len) => { const a = new T(buf, o, len); o += len * T.BYTES_PER_ELEMENT; return a }
  const room = { ...r, top: take(Float32Array, N), rgb: take(Uint8Array, N * 3), own: take(Uint8Array, N), lods: {}, shown: null, full: null }
  room.treeData = take(Float32Array, r.trees * 4); room.bushData = take(Float32Array, r.bushes * 4)
  const probes = [] // x, y, z of its ground every 8 m, for its distance from the eye
  for (let j = 0; j < r.n; j += 8) for (let i = 0; i < r.n; i += 8) {
    const k = j * r.n + i
    if (room.own[k] === 1 && room.top[k] === room.top[k]) probes.push(r.origin[0] + i, room.top[k], r.origin[1] + j)
  }
  return Object.assign(room, { probes, meanY: probes.reduce((t, v, q) => (q % 3 === 1 ? t + v : t), 0) / (probes.length / 3) })
}))

const stage = $('stage')
const renderer = new THREE.WebGLRenderer({ antialias: true })
renderer.setPixelRatio(Math.min(2, devicePixelRatio))
stage.prepend(renderer.domElement)
const scene = new THREE.Scene()
scene.background = new THREE.Color()
scene.fog = new THREE.Fog(scene.background, 700, 3500)
const camera = new THREE.PerspectiveCamera(60, 1, 0.2, 9000)
const controls = new OrbitControls(camera, renderer.domElement)
controls.enableDamping = true
scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x3a3020, 1.1))
const sun = new THREE.DirectionalLight(0xfff1dc, 1.4)
sun.position.set(...LOOK.sun)
scene.add(sun)
const sea = new THREE.Mesh(new THREE.PlaneGeometry(14000, 14000).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0x2a5d78, transparent: true, opacity: 0.85 }))
const deep = new THREE.Mesh(new THREE.PlaneGeometry(14000, 14000).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0x0d2a38 }))
deep.position.y = -SKIRT - 5
const terrain = new THREE.Group()
scene.add(sea, deep, terrain)
const lin = (v) => Math.pow(v, 2.2)
const skyOf = (r) => scene.fog.color.copy(scene.background.setRGB(...styleOf(r.biome).look.sky.map(lin)))
skyOf(rooms[0])

function resize() {
  const r = stage.getBoundingClientRect()
  renderer.setSize(r.width, r.height)
  camera.aspect = r.width / r.height
  camera.updateProjectionMatrix()
}
addEventListener('resize', resize)

// Room r's top surface at stride s: quads anchored on island points that are multiples of s, kept where the room owns the anchor, so every room's quads tile the island at every stride without overlap. Where a kept quad's neighbour is not kept, its edge drops SKIRT m as a wall in both windings, hiding the step to whatever the next room draws there.
function heightMesh(r, s) {
  const { n, top, rgb, own } = r, [ox, oz] = r.origin
  const i0 = (((-ox) % s) + s) % s, j0 = (((-oz) % s) + s) % s, cols = Math.floor((n - 1 - i0) / s), rows = Math.floor((n - 1 - j0) / s)
  const K = (a, b) => (j0 + b * s) * n + i0 + a * s
  const ok = new Uint8Array(cols * rows)
  for (let b = 0; b < rows; b++) for (let a = 0; a < cols; a++) {
    ok[b * cols + a] = own[K(a, b)] && [K(a, b), K(a + 1, b), K(a, b + 1), K(a + 1, b + 1)].every((k) => top[k] === top[k]) ? 1 : 0
  }
  const kept = (a, b) => a >= 0 && b >= 0 && a < cols && b < rows && ok[b * cols + a] === 1
  const pos = [], col = [], nor = [], idx = [], vid = new Int32Array((cols + 1) * (rows + 1)).fill(-1)
  const h = (a, b) => { const k = K(Math.min(cols, Math.max(0, a)), Math.min(rows, Math.max(0, b))); return top[k] === top[k] ? top[k] : null }
  const colour = (a, b) => {
    const i = i0 + a * s, j = j0 + b * s, half = s >> 1, c = [0, 0, 0]
    let m = 0
    for (let y = Math.max(0, j - half); y <= Math.min(n - 1, j + half); y++) for (let x = Math.max(0, i - half); x <= Math.min(n - 1, i + half); x++) {
      const k = y * n + x
      if (!own[k]) continue
      c[0] += rgb[k * 3]; c[1] += rgb[k * 3 + 1]; c[2] += rgb[k * 3 + 2]; m++
    }
    const k = K(a, b)
    return m ? c.map((v) => lin(v / m / 255)) : [0, 1, 2].map((q) => lin(rgb[k * 3 + q] / 255))
  }
  const vert = (a, b) => {
    const q = b * (cols + 1) + a
    if (vid[q] >= 0) return vid[q]
    const y = h(a, b), dx = (h(a + 1, b) ?? y) - (h(a - 1, b) ?? y), dz = (h(a, b + 1) ?? y) - (h(a, b - 1) ?? y), l = Math.hypot(dx, 2 * s, dz)
    vid[q] = pos.length / 3
    pos.push(ox + i0 + a * s, y, oz + j0 + b * s); nor.push(-dx / l, (2 * s) / l, -dz / l); col.push(...colour(a, b))
    return vid[q]
  }
  for (let b = 0; b < rows; b++) for (let a = 0; a < cols; a++) {
    if (!ok[b * cols + a]) continue
    const p = vert(a, b), q = vert(a + 1, b), u = vert(a, b + 1), w = vert(a + 1, b + 1)
    idx.push(p, u, q, q, u, w)
    for (const [na, nb, [a1, b1], [a2, b2], nx, nz] of [[a, b - 1, [a, b], [a + 1, b], 0, -1], [a, b + 1, [a, b + 1], [a + 1, b + 1], 0, 1], [a - 1, b, [a, b], [a, b + 1], -1, 0], [a + 1, b, [a + 1, b], [a + 1, b + 1], 1, 0]]) {
      if (kept(na, nb)) continue
      const v0 = pos.length / 3
      for (const [ea, eb] of [[a1, b1], [a2, b2]]) {
        const y = h(ea, eb), c = colour(ea, eb).map((v) => v * 0.5), x = ox + i0 + ea * s, z = oz + j0 + eb * s
        pos.push(x, y, z, x, y - SKIRT, z); nor.push(nx, 0, nz, nx, 0, nz); col.push(...c, ...c)
      }
      idx.push(v0, v0 + 1, v0 + 2, v0 + 2, v0 + 1, v0 + 3, v0, v0 + 2, v0 + 1, v0 + 2, v0 + 3, v0 + 1)
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  geo.setIndex(new THREE.BufferAttribute(new Uint32Array(idx), 1))
  geo.computeBoundingSphere()
  return new THREE.Mesh(geo, material)
}
const material = new THREE.MeshLambertMaterial({ vertexColors: true })

function treesOf(r) {
  const g = new THREE.Group(), look = styleOf(r.biome).look, form = styleOf(r.biome).trees.form, n = r.trees
  const trunk = form === 'scrub' ? new THREE.CylinderGeometry(0.1, 0.18, 1.6, 5).translate(0, 0.8, 0) : new THREE.CylinderGeometry(0.25, 0.4, 16, 5).translate(0, 8, 0)
  const crown = { conifer: () => new THREE.ConeGeometry(3.4, 13, 7).translate(0, 3 + 6.5, 0), broadleaf: () => new THREE.IcosahedronGeometry(4.6, 1).scale(1, 0.75, 1).translate(0, 15, 0), scrub: () => new THREE.IcosahedronGeometry(1.4, 1).scale(1, 0.7, 1).translate(0, 1.5, 0) }[form]()
  const mt = new THREE.InstancedMesh(trunk, new THREE.MeshLambertMaterial({ color: 0x4a3626 }), n)
  const mc = new THREE.InstancedMesh(crown, new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true }), n)
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), v = new THREE.Vector3(), c = new THREE.Color(), up = new THREE.Vector3(0, 1, 0)
  for (let t = 0; t < n; t++) {
    const [x, y, z, s] = r.treeData.subarray(t * 4, t * 4 + 4)
    m.compose(v.set(x, y - 0.2, z), q.setFromAxisAngle(up, t * 2.4), sc.set(s, s, s))
    mt.setMatrixAt(t, m); mc.setMatrixAt(t, m)
    mc.setColorAt(t, c.setRGB(...look.crown.map((u) => lin(u * (0.85 + 0.3 * ((t * 0.618) % 1))))))
  }
  const mb = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshLambertMaterial({ color: new THREE.Color().setRGB(...look.bush.map(lin)), flatShading: true }), r.bushes)
  for (let t = 0; t < r.bushes; t++) {
    const [x, y, z, s] = r.bushData.subarray(t * 4, t * 4 + 4)
    mb.setMatrixAt(t, m.compose(v.set(x, y + s * 0.6, z), q.setFromAxisAngle(up, t * 2.4), sc.set(s, s * 1.1, s)))
  }
  g.add(mt, mc, mb)
  return g
}

// The room that owns island point (x, z) and its ground there, bilinear on its top surface; land before the sea floor.
function groundAt(x, z) {
  for (const want of [1, 2]) {
    for (const r of rooms) {
      const fx = x - r.origin[0], fz = z - r.origin[1], i = Math.floor(fx), j = Math.floor(fz)
      if (i < 0 || j < 0 || i >= r.n - 1 || j >= r.n - 1 || r.own[Math.round(fz) * r.n + Math.round(fx)] !== want) continue
      const t = (a, b) => r.top[(j + b) * r.n + i + a], u = fx - i, v = fz - j
      const y = (t(0, 0) * (1 - u) + t(1, 0) * u) * (1 - v) + (t(0, 1) * (1 - u) + t(1, 1) * u) * v
      return { r, y: y === y ? y : r.top[Math.round(fz) * r.n + Math.round(fx)] }
    }
  }
  return null
}

let walking = false
function stand(x, z, toward) {
  const g = groundAt(x, z)
  if (!g) return
  const eye = new THREE.Vector3(x, g.y + EYE, z), look = new THREE.Vector3(toward[0] - x, 0, toward[1] - z).normalize()
  camera.position.copy(eye)
  controls.target.copy(eye).addScaledVector(look, 0.5)
  setWalking(true)
  controls.update()
}
// Room r's entrance: just inside its exit e, facing the room's middle.
function enter(r, e = 0) {
  const x = r.exits[e]
  if (x) stand(x.at[0], x.at[1], r.centre)
  else stand(r.centre[0] + 1, r.centre[1], r.centre)
  history.replaceState(null, '', `?room=${r.id}${e ? `&exit=${e}` : ''}`)
}
function setWalking(on) {
  walking = on
  controls.enableZoom = !on
  $('walk').classList.toggle('on', on)
}
const bounds = rooms.reduce((b, r) => [Math.min(b[0], r.origin[0]), Math.min(b[1], r.origin[1]), Math.max(b[2], r.origin[0] + r.n), Math.max(b[3], r.origin[1] + r.n)], [Infinity, Infinity, -Infinity, -Infinity])
function overview() {
  const cx = (bounds[0] + bounds[2]) / 2, cz = (bounds[1] + bounds[3]) / 2, w = bounds[2] - bounds[0]
  setWalking(false)
  controls.target.set(cx, 0, cz)
  camera.position.set(cx + w * 0.15, w * 0.75, cz + w * 0.75)
  controls.update()
}

// The minimap: each room's ground in its biome's colour, its id at its middle, and where you stand.
const map = $('map'), M = 4, mapScale = 300 / (bounds[2] - bounds[0])
map.width = 300; map.height = Math.ceil((bounds[3] - bounds[1]) * mapScale)
const mapBase = (() => {
  const ctx = map.getContext('2d')
  for (const r of rooms) {
    const [g0, g1, g2] = styleOf(r.biome).look.grass, shade = 0.75 + 0.25 * ((r.id * 0.618) % 1)
    ctx.fillStyle = `rgb(${g0 * 255 * shade},${g1 * 255 * shade},${g2 * 255 * shade})`
    for (let j = 0; j < r.n; j += M) for (let i = 0; i < r.n; i += M) {
      if (r.own[j * r.n + i] === 1) ctx.fillRect((r.origin[0] + i - bounds[0]) * mapScale, (r.origin[1] + j - bounds[1]) * mapScale, M * mapScale + 0.5, M * mapScale + 0.5)
    }
  }
  ctx.font = '9px monospace'; ctx.fillStyle = 'rgba(0,0,0,.75)'; ctx.textAlign = 'center'
  for (const r of rooms) ctx.fillText(r.id, (r.centre[0] - bounds[0]) * mapScale, (r.centre[1] - bounds[1]) * mapScale + 3)
  return ctx.getImageData(0, 0, map.width, map.height)
})()
function drawMap() {
  const ctx = map.getContext('2d')
  ctx.putImageData(mapBase, 0, 0)
  const x = (camera.position.x - bounds[0]) * mapScale, z = (camera.position.z - bounds[1]) * mapScale, d = new THREE.Vector3().subVectors(controls.target, camera.position).setY(0).normalize()
  ctx.strokeStyle = '#ff3a3a'; ctx.fillStyle = '#ff3a3a'; ctx.lineWidth = 2
  ctx.beginPath(); ctx.arc(x, z, 3, 0, Math.PI * 2); ctx.fill()
  ctx.beginPath(); ctx.moveTo(x, z); ctx.lineTo(x + d.x * 12, z + d.z * 12); ctx.stroke()
}
map.onclick = (ev) => {
  const rect = map.getBoundingClientRect(), g = groundAt(bounds[0] + (ev.clientX - rect.left) / mapScale, bounds[1] + (ev.clientY - rect.top) / mapScale)
  if (g) enter(g.r)
}

// Full detail, built by the worker one room at a time for the nearest rooms without it.
const worker = new Worker(new URL('./island-worker.js', import.meta.url), { type: 'module' })
let building = null
const fullOrder = []
worker.onmessage = ({ data }) => {
  building = null
  if (data.error) throw new Error(`room ${data.id} at full detail: ${data.error}`)
  const r = rooms[data.id], geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(data.position, 3))
  geo.setAttribute('normal', new THREE.BufferAttribute(data.normal, 3))
  geo.setAttribute('color', new THREE.BufferAttribute(data.color.map((v) => lin(Math.max(0, v))), 3))
  geo.setIndex(new THREE.BufferAttribute(data.index, 1))
  geo.computeBoundingSphere()
  r.full = new THREE.Mesh(geo, material)
  fullOrder.push(r)
}
// The FULL nearest rooms within the finest LOD's reach, the one you stand in first, get full detail; one is built at a time and a room that drops out of them loses it once the count is over.
function fullDetail(order) {
  const want = order.filter(([d]) => d < LOD[0][0]).map(([, r]) => r).sort((a, b) => (b === here) - (a === here)).slice(0, FULL)
  const next = want.find((r) => !r.full)
  if (building === null && next) { building = next.id; worker.postMessage({ id: building, seed, rooms: roomCount }) }
  while (fullOrder.length > FULL) {
    const old = fullOrder.find((r) => !want.includes(r))
    if (!old) break
    fullOrder.splice(fullOrder.indexOf(old), 1)
    show(old, old.lods[1] ?? old.lods[2] ?? old.lods[4] ?? old.lods[8]); old.full.geometry.dispose(); old.full = null
  }
}

function show(r, mesh) {
  if (r.shown === mesh) return
  if (r.shown) terrain.remove(r.shown)
  r.shown = mesh
  if (mesh) terrain.add(mesh)
}
const distTo = (r) => {
  const { x, y, z } = camera.position, P = r.probes
  let d = Infinity
  for (let q = 0; q < P.length; q += 3) d = Math.min(d, (P[q] - x) ** 2 + (P[q + 1] - y) ** 2 + (P[q + 2] - z) ** 2)
  return Math.max(0, Math.sqrt(d) - 6)
}
let here = null
function refresh(budget) {
  const t0 = performance.now(), order = rooms.map((r) => [distTo(r), r]).sort((a, b) => a[0] - b[0])
  for (const [d, r] of order) {
    const want = LOD.find(([far]) => d < far)[1]
    if (want === 1 && r.full) { show(r, r.full); continue }
    if (!r.lods[want] && performance.now() - t0 < budget) r.lods[want] = heightMesh(r, want)
    show(r, r.lods[want] ?? r.lods[[1, 2, 4, 8].find((s) => r.lods[s])])
    if (r.forest === undefined && d < 600) r.forest = treesOf(r)
    if (r.forest) { if (d < 600 && !r.forest.parent) scene.add(r.forest); else if (d >= 600 && r.forest.parent) scene.remove(r.forest) }
  }
  const g = groundAt(camera.position.x, camera.position.z)
  if (g && g.r !== here) {
    here = g.r
    skyOf(here)
    const hrefLab = `/v5-lab.html?seed=${seed}&rooms=${roomCount}&room=${here.id}`
    $('here').innerHTML = [`room ${here.id}, ${here.biome} -- <a class="qa-lab" href="${hrefLab}">open in the lab</a>`, `${here.exits.length} exits:`, ...here.exits.map((e, k) => `  <a href="#" class="qa-exit" data-exit="${k}">${k}: ${e.via} to room ${e.to}</a> (${rooms[e.to].biome})${e.door && !e.door.match ? ', door moved' : ''}`)].join('\n')
    for (const a of $('here').querySelectorAll('[data-exit]')) a.onclick = (ev) => { ev.preventDefault(); enter(here, +a.dataset.exit) }
  }
  fullDetail(order)
  let tris = 0
  for (const r of rooms) if (r.shown) tris += r.shown.geometry.index.count / 3
  const lods = [1, 2, 4, 8].map((s) => `${rooms.filter((r) => r.shown === r.lods[s]).length} at ${s} m`)
  $('stats').textContent = [`${rooms.length} rooms, ${(tris / 1e6).toFixed(2)}M terrain tris`, `${rooms.filter((r) => r.shown && r.shown === r.full).length} at full detail${building !== null ? `, building room ${building}` : ''}`, lods.join(', ')].join('\n')
}

$('faults').textContent = [
  ...rooms.filter((r) => r.lost.length).map((r) => `room ${r.id}: exits to ${r.lost.join(', ')} lost`),
  ...rooms.flatMap((r) => r.exits.filter((e) => e.door && !e.door.match).map((e) => `room ${r.id}: door to ${e.to} moved off the cell line`)),
  ...rooms.flatMap((r) => r.exits.filter((e) => e.door && e.door.match && Math.abs(e.door.y - e.y) > 4).map((e) => `room ${r.id}: door to ${e.to} steps ${(e.door.y - e.y).toFixed(1)} m`)),
].join('\n') || 'none'
$('world').href = `/v5-world.html?seed=${seed}&rooms=${roomCount}`
$('overview').onclick = overview
$('walk').onclick = () => { if (walking) setWalking(false); else stand(controls.target.x, controls.target.z, [controls.target.x + (controls.target.x - camera.position.x), controls.target.z + (controls.target.z - camera.position.z)]) }

renderer.domElement.addEventListener('dblclick', (ev) => {
  const rect = renderer.domElement.getBoundingClientRect(), ray = new THREE.Raycaster()
  ray.setFromCamera(new THREE.Vector2(((ev.clientX - rect.left) / rect.width) * 2 - 1, -((ev.clientY - rect.top) / rect.height) * 2 + 1), camera)
  const hit = ray.intersectObject(terrain, true)[0]
  if (hit) stand(hit.point.x, hit.point.z, [hit.point.x * 2 - camera.position.x, hit.point.z * 2 - camera.position.z])
})
const keys = new Set()
addEventListener('keydown', (ev) => keys.add(ev.code))
addEventListener('keyup', (ev) => keys.delete(ev.code))
addEventListener('blur', () => keys.clear())
// WASD along the ground; walking, the eye keeps EYE over it and will not climb a step past the ledge a body can.
function move(dt) {
  const f = (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0), s = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0)
  if (!f && !s) return
  const fwd = new THREE.Vector3().subVectors(controls.target, camera.position).setY(0).normalize(), right = new THREE.Vector3(-fwd.z, 0, fwd.x)
  const speed = (walking ? 6 : 200) * (keys.has('ShiftLeft') || keys.has('ShiftRight') ? 5 : 1), step = fwd.multiplyScalar(f).addScaledVector(right, s).normalize().multiplyScalar(speed * dt)
  if (walking) {
    const from = groundAt(camera.position.x, camera.position.z), to = groundAt(camera.position.x + step.x, camera.position.z + step.z)
    if (!to || (from && to.y - from.y > 1.8)) return
    step.y = to.y + EYE - camera.position.y
  }
  camera.position.add(step); controls.target.add(step)
}

resize()
for (const r of rooms) r.lods[8] = heightMesh(r, 8)
const start = params.get('room')
if (start !== null) {
  if (!rooms[+start]) throw new Error(`room ${start}: no such room among ${roomCount}`)
  enter(rooms[+start], +(params.get('exit') ?? 0))
} else overview()
const cam = params.get('cam')?.split(',').map(Number)
if (cam?.length === 6) { camera.position.set(...cam.slice(0, 3)); controls.target.set(...cam.slice(3)); controls.update() }
refresh(Infinity)
window.__island = { rooms, terrain, camera, THREE } // for probes
requestAnimationFrame(() => requestAnimationFrame(() => { window.__shot = true }))
let last = performance.now(), tick = 0
renderer.setAnimationLoop(() => {
  const now = performance.now()
  move(Math.min(0.1, (now - last) / 1000)); last = now
  controls.update()
  const lift = Math.max(0, camera.position.y - (here ? here.meanY : 0))
  scene.fog.near = 700 + lift; scene.fog.far = 3500 + 3 * lift
  if (now - tick > 250) { tick = now; refresh(12); drawMap() }
  renderer.render(scene, camera)
})
