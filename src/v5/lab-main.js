// The landform lab (v5-lab.html): the hand-written forest patch sculpted, meshed and walked, with its graph, ladders and ropes, placeholder trees, the reach the gate walked and any faults it found. Double-click to stand where you clicked.
import THREE from '../three-instance.js'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { LAB } from './lab-graph.js'
import { sculpt } from './sculpt.js'
import { LOOK, meshField } from './mesh.js'
import { verify } from './verify.js'
import { scatter } from './scatter.js'

const params = new URLSearchParams(location.search)
const $ = (id) => document.getElementById(id)
const show = { graph: true, trees: true, walk: false, faults: true }
for (const k of params.get('hide')?.split(',') ?? []) { if (!(k in show)) throw new Error(`hide: unknown layer ${k}`); show[k] = false }
for (const k of params.get('show')?.split(',') ?? []) { if (!(k in show)) throw new Error(`show: unknown layer ${k}`); show[k] = true }
const EDGE = { path: 0xffffff, hidden: 0x6dff7a, bridge: 0xffd84a, drop: 0xff9a3a, ladder: 0x4ad8ff, rope: 0xff5ad8 }
const NODE = { exit: 0x4ad8ff, glade: 0xffffff, feature: 0xffd84a, way: 0xbbbbbb, cave: 0xc27bff, treasure: 0x6dff7a, lair: 0xff4a4a }

const stage = $('stage')
const renderer = new THREE.WebGLRenderer({ antialias: true })
renderer.setPixelRatio(Math.min(2, devicePixelRatio))
stage.append(renderer.domElement)
const scene = new THREE.Scene()
scene.background = new THREE.Color(0x9fb4c0)
scene.fog = new THREE.Fog(scene.background, 250, 900)
const camera = new THREE.PerspectiveCamera(60, 1, 0.2, 3000)
const controls = new OrbitControls(camera, renderer.domElement)
controls.enableDamping = true
scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x3a3020, 1.1))
const sun = new THREE.DirectionalLight(0xfff1dc, 1.4)
sun.position.set(...LOOK.sun)
scene.add(sun)

function resize() {
  const r = stage.getBoundingClientRect()
  renderer.setSize(r.width, r.height)
  camera.aspect = r.width / r.height
  camera.updateProjectionMatrix()
}
addEventListener('resize', resize)
const linear = (c) => c.map((v) => Math.pow(Math.max(0, v), 2.2))

function label(text, colour) {
  const c = document.createElement('canvas'), ctx = c.getContext('2d')
  ctx.font = 'bold 28px monospace'
  c.width = ctx.measureText(text).width + 20
  c.height = 46
  ctx.font = 'bold 28px monospace'
  ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fillRect(0, 0, c.width, c.height)
  ctx.fillStyle = colour; ctx.fillText(text, 10, 34)
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false }))
  sp.scale.set(c.width / 9, c.height / 9, 1)
  sp.renderOrder = 10
  return sp
}

const t0 = performance.now()
const field = sculpt(LAB)
const grid = field.fillGrid()
const t1 = performance.now()
const mesh = meshField(field, grid)
const t2 = performance.now()
const gate = verify(field, grid)
const t3 = performance.now()
const flora = scatter(field, grid)

const groups = {}
{
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(mesh.position, 3))
  geo.setAttribute('normal', new THREE.BufferAttribute(mesh.normal, 3))
  geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(mesh.color.map((v) => Math.pow(Math.max(0, v), 2.2))), 3))
  geo.setIndex(new THREE.BufferAttribute(mesh.index, 1))
  groups.terrain = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }))
}

// Where each ladder or rope edge steps: the point at `split`, the edge's unit direction, and its top and foot heights.
function stepOf(e) {
  const a = field.byId.get(e.a), b = field.byId.get(e.b)
  const dx = b.at[0] - a.at[0], dz = b.at[1] - a.at[1], len = Math.hypot(dx, dz), t = e.split ?? 0.5
  return { x: a.at[0] + dx * t, z: a.at[1] + dz * t, ux: dx / len, uz: dz / len, ya: a.y, yb: b.y }
}

function graphLayer() {
  const g = new THREE.Group()
  for (const e of LAB.edges) {
    const s = field.segs.find((q) => q.e === e), pts = []
    for (let t = 0; t <= 1.0001; t += 0.01) pts.push(new THREE.Vector3(s.ax + s.dx * t, field.segY(s, t) + 0.5, s.az + s.dz * t))
    g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: EDGE[e.kind], depthTest: false, transparent: true, opacity: 0.8 })))
  }
  const dot = new THREE.SphereGeometry(1, 10, 8)
  for (const d of LAB.nodes) {
    const m = new THREE.Mesh(dot, new THREE.MeshBasicMaterial({ color: NODE[d.kind], depthTest: false }))
    m.position.set(d.at[0], d.y + 1, d.at[1])
    m.renderOrder = 5
    const sp = label(`${d.id} ${d.kind}`, '#' + NODE[d.kind].toString(16).padStart(6, '0'))
    sp.position.set(d.at[0], d.y + 6, d.at[1])
    g.add(m, sp)
  }
  return g
}

// Ladders against the cliff an edge climbs; ropes coiled 0.35 m in from the top edge, hanging 0.2 m out from it (DESIGN §41 The rope).
function props() {
  const g = new THREE.Group()
  const wood = new THREE.MeshLambertMaterial({ color: 0x7a5a3a }), hemp = new THREE.MeshLambertMaterial({ color: 0xc8b48a })
  for (const e of LAB.edges) {
    if (e.kind !== 'ladder' && e.kind !== 'rope') continue
    const st = stepOf(e), lo = Math.min(st.ya, st.yb), hi = Math.max(st.ya, st.yb)
    const toLow = st.ya < st.yb ? -1 : 1 // along the edge, which way the foot lies
    const p = new THREE.Group()
    p.position.set(st.x, 0, st.z)
    p.rotation.y = Math.atan2(st.ux * toLow, st.uz * toLow)
    if (e.kind === 'ladder') {
      const h = hi - lo + 1
      for (const side of [-0.3, 0.3]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, h, 0.08), wood)
        rail.position.set(side, lo + h / 2, 0.25)
        p.add(rail)
      }
      for (let y = lo + 0.3; y < hi + 0.8; y += 0.3) {
        const rung = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.05, 0.05), wood)
        rung.position.set(0, y, 0.25)
        p.add(rung)
      }
    } else {
      const coil = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.09, 6, 14).rotateX(Math.PI / 2), hemp)
      coil.position.set(0, hi + 0.1, -0.35)
      const line = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, hi - lo), hemp)
      line.position.set(0, (hi + lo) / 2, 0.2)
      p.add(coil, line)
    }
    g.add(p)
  }
  return g
}

function trees() {
  const g = new THREE.Group()
  const n = flora.trees.length / 4
  const trunk = new THREE.CylinderGeometry(0.25, 0.4, 16, 5).translate(0, 8, 0)
  const crown = new THREE.ConeGeometry(3.4, 13, 7).translate(0, 3 + 6.5, 0)
  const mt = new THREE.InstancedMesh(trunk, new THREE.MeshLambertMaterial({ color: 0x4a3626 }), n)
  const mc = new THREE.InstancedMesh(crown, new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true }), n)
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), v = new THREE.Vector3(), c = new THREE.Color(), up = new THREE.Vector3(0, 1, 0)
  for (let t = 0; t < n; t++) {
    const [x, y, z, sc] = flora.trees.subarray(t * 4, t * 4 + 4)
    q.setFromAxisAngle(up, t * 2.4)
    m.compose(v.set(x, y - 0.2, z), q, s.set(sc, sc, sc))
    mt.setMatrixAt(t, m); mc.setMatrixAt(t, m)
    mc.setColorAt(t, c.setRGB(...linear([0.12, 0.22, 0.1].map((u) => u * (0.85 + 0.3 * ((t * 0.618) % 1))))))
  }
  g.add(mt, mc)
  const nb = flora.bushes.length / 4
  const mb = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshLambertMaterial({ color: new THREE.Color().setRGB(...linear([0.15, 0.26, 0.1])), flatShading: true }), nb)
  for (let t = 0; t < nb; t++) {
    const [x, y, z, r] = flora.bushes.subarray(t * 4, t * 4 + 4)
    q.setFromAxisAngle(up, t * 2.4)
    mb.setMatrixAt(t, m.compose(v.set(x, y + r * 0.6, z), q, s.set(r, r * 1.1, r)))
  }
  g.add(mb)
  return g
}

function walk() {
  const { spans, reached } = gate, pts = []
  for (let k = 0; k < field.N; k++) {
    for (let s = spans.start[k]; s < spans.start[k + 1]; s++) if (reached[s]) pts.push(k % field.n, spans.top[s] + 0.15, (k / field.n) | 0)
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3))
  return new THREE.Points(geo, new THREE.PointsMaterial({ color: 0x40ffd0, size: 0.5 }))
}

function faults() {
  const g = new THREE.Group(), ball = new THREE.SphereGeometry(0.6, 8, 6)
  for (const [list, colour] of [[gate.forbidden, 0xff2020], [gate.leaks, 0xff00ff]]) {
    for (const [x, y, z] of list) {
      const m = new THREE.Mesh(ball, new THREE.MeshBasicMaterial({ color: colour, depthTest: false }))
      m.position.set(x, y + 0.5, z)
      m.renderOrder = 6
      g.add(m)
    }
  }
  return g
}

groups.terrain.add(props())
groups.graph = graphLayer()
groups.trees = trees()
groups.walk = walk()
groups.faults = faults()
for (const [k, g] of Object.entries(groups)) { g.visible = show[k] ?? true; scene.add(g) }

const kinds = [0, 0, 0, 0, 0]
for (const k of field.kind) kinds[k]++
const pct = (v) => `${((v / field.N) * 100).toFixed(0)}%`
$('legend').innerHTML = Object.entries(EDGE).map(([k, c]) => `<span style="color:#${c.toString(16).padStart(6, '0')}">${k}</span>`).join(' ')
const ok = gate.mismatches.length === 0 && gate.forbidden.length === 0 && gate.leaks.length === 0
$('gate').innerHTML = [
  `<div class="qa-gate-verdict" style="color:${ok ? '#6dff7a' : '#ff4a4a'}">${ok ? 'PASS' : 'FAIL'}</div>`,
  `reach vs graph: ${gate.mismatches.length} mismatches${gate.mismatches.length ? ' -- ' + gate.mismatches.slice(0, 6).join('; ') : ''}`,
  `forbidden-band steps: ${gate.forbidden.length} (red)`,
  `leaks off the floor: ${gate.leaks.length} (magenta)`,
  `${gate.reachedCount} reached spans`,
].join('<br>')
$('stats').textContent = [
  `${LAB.size} m patch, lattice ${field.n}x${field.ny}x${field.n} at 1 m, y ${field.yMin}..${field.yMax}`,
  `floor ${pct(kinds[0])}, wall ${pct(kinds[1])}, drop ${pct(kinds[2])}, ravine ${pct(kinds[3])}, thicket ${pct(kinds[4])}`,
  `${(mesh.index.length / 3000).toFixed(0)}k tris, ${(mesh.position.length / 3000).toFixed(0)}k verts`,
  `${flora.trees.length / 4} trees, ${flora.bushes.length / 4} bushes`,
  `sculpt ${(t1 - t0).toFixed(0)} ms, mesh ${(t2 - t1).toFixed(0)} ms, walk ${(t3 - t2).toFixed(0)} ms`,
].join('\n')

function overview() {
  controls.target.set(128, 20, 128)
  camera.position.set(128 + 150, 190, 128 + 210)
  controls.update()
}
renderer.domElement.addEventListener('dblclick', (ev) => {
  const rect = renderer.domElement.getBoundingClientRect()
  const ray = new THREE.Raycaster()
  ray.setFromCamera(new THREE.Vector2(((ev.clientX - rect.left) / rect.width) * 2 - 1, -((ev.clientY - rect.top) / rect.height) * 2 + 1), camera)
  const hit = ray.intersectObject(groups.terrain, false)[0]
  if (!hit) return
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
  b.onclick = () => { show[k] = !show[k]; b.classList.toggle('on', show[k]); groups[k].visible = show[k] }
  toggles.append(b)
}
$('overview').onclick = overview

resize()
overview()
const cam = params.get('cam')?.split(',').map(Number)
if (cam?.length === 6) { camera.position.set(...cam.slice(0, 3)); controls.target.set(...cam.slice(3)); controls.update() }
requestAnimationFrame(() => requestAnimationFrame(() => { window.__shot = true }))
renderer.setAnimationLoop(() => { controls.update(); renderer.render(scene, camera) })
