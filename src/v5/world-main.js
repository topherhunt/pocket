// The v5 room map (v5-world.html): v4's room graph, every room given at least 3 exits, coloured by biome or by how steep its macro slope is. Click a room to open its v5 landform in v5-lab.html (shift-click: the island walkthrough).
import { SEED } from '../v2/config.js'
import { BIOMES } from '../v3/biomes.js'
import { loadMacro } from '../v4/macro.js'
import { planGraph } from '../v4/graph.js'
import { EDGE_COLOUR } from '../v4/palette.js'
import { ROOM5 } from './room-lab.js'

const PX = 3, MODES = ['biome', 'grade']

const params = new URLSearchParams(location.search)
const $ = (id) => document.getElementById(id)
const seed = +(params.get('seed') ?? 1), rooms = +(params.get('rooms') ?? 90)
let mode = params.get('mode') ?? 'biome'
if (!MODES.includes(mode)) throw new Error(`mode: unknown ${mode}`)

const macro = await loadMacro({ seed: SEED, get: (p) => fetch(p), root: `/world-v3/${SEED}` })
const graph = planGraph(macro, { seed, rooms, minExits: ROOM5.minExits, shares: ROOM5.shares })
// A room's grade: its height's spread (v4's relief, a standard deviation) over its width. v5 scales heights with the plan, so the grade survives the fit.
const grade = (r) => r.relief / Math.sqrt(r.area)
const maxGrade = Math.max(...graph.rooms.map(grade))
const canvas = $('map'), ctx = canvas.getContext('2d')
canvas.width = canvas.height = macro.n * PX
let hover = -1

for (const m of MODES) {
  const b = document.createElement('button')
  b.textContent = m
  b.className = `qa-mode-${m}${m === mode ? ' on' : ''}`
  b.onclick = () => { mode = m; history.replaceState(null, '', `?seed=${seed}&rooms=${rooms}&mode=${mode}`); [...$('modes').children].forEach((c) => c.classList.toggle('on', c === b)); draw() }
  $('modes').append(b)
}
$('legend').innerHTML = Object.entries(EDGE_COLOUR).map(([k, c]) => `<div><span style="background:${c}"></span>${k}</div>`).join('') + '<div>dashed: a loop; the label is the room id</div>'
const exitCounts = graph.rooms.reduce((m, r) => ((m[r.exits.length] = (m[r.exits.length] ?? 0) + 1), m), {})
$('summary').textContent = [
  `seed ${seed}, ${graph.rooms.length} rooms, ${graph.edges.length} exits (${graph.edges.filter((e) => e.loop).length} loops)`,
  `rooms by exit count: ${Object.entries(exitCounts).map(([k, v]) => `${k}: ${v}`).join(', ')}`,
  `grade 0..${maxGrade.toFixed(2)}`,
].join('\n')

function roomColour(r) {
  if (mode === 'biome') return BIOMES.find((b) => b.id === r.biome).map
  const t = grade(r) / maxGrade
  return [40 + 215 * t, 170 - 120 * t, 90 - 60 * t]
}

function draw() {
  const n = macro.n, img = ctx.createImageData(n * PX, n * PX), colours = graph.rooms.map(roomColour)
  for (let y = 0; y < n * PX; y++) {
    for (let x = 0; x < n * PX; x++) {
      const i = (x / PX) | 0, j = (y / PX) | 0, k = j * n + i, o = (y * n * PX + x) * 4, s = graph.label[k]
      if (s < 0) { img.data.set([14, 30, 52, 255], o); continue }
      const hx = macro.height[Math.min(k + 1, n * n - 1)] - macro.height[Math.max(k - 1, 0)]
      const shade = Math.max(0.55, Math.min(1.25, 1 + hx / 40)) * (s === hover ? 1.35 : 1)
      const edge = (i + 1 < n && graph.label[k + 1] !== s && x % PX === PX - 1) || (j + 1 < n && graph.label[k + n] !== s && y % PX === PX - 1)
      const c = colours[s]
      img.data.set(edge ? [20, 20, 24, 255] : [c[0] * shade, c[1] * shade, c[2] * shade, 255], o)
    }
  }
  ctx.putImageData(img, 0, 0)
  const P = (x, z) => [((x - macro.origin) / macro.cell + 0.5) * PX, ((z - macro.origin) / macro.cell + 0.5) * PX]
  ctx.lineCap = 'round'
  for (const e of graph.edges) {
    const [ax, ay] = P(...graph.rooms[e.a].centroid), [mx, my] = P(...e.at), [bx, by] = P(...graph.rooms[e.b].centroid)
    ctx.strokeStyle = EDGE_COLOUR[e.kind]
    ctx.lineWidth = e.loop ? 1.5 : 2.5
    ctx.setLineDash(e.loop ? [5, 4] : [])
    ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(mx, my); ctx.lineTo(bx, by); ctx.stroke()
  }
  ctx.setLineDash([])
  ctx.font = 'bold 11px monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
  for (const r of graph.rooms) {
    const [x, y] = P(...r.centroid)
    ctx.fillStyle = 'rgba(0,0,0,.65)'; ctx.fillRect(x - 13, y - 8, 26, 16)
    ctx.fillStyle = '#fff'; ctx.fillText(r.id, x, y + 1)
  }
}

function roomAt(ev) {
  const rect = canvas.getBoundingClientRect()
  const i = ((ev.clientX - rect.left) / PX) | 0, j = ((ev.clientY - rect.top) / PX) | 0
  return graph.label[j * macro.n + i] ?? -1
}

function describe(id) {
  const r = graph.rooms[id]
  return [
    `room ${id}: ${r.biome}, ${(r.area / 1e4).toFixed(1)} ha`,
    `height ${r.height.min.toFixed(0)}..${r.height.max.toFixed(0)} m (sd ${r.relief.toFixed(0)}), grade ${grade(r).toFixed(2)}`,
    `${r.exits.length} exits:`,
    ...r.exits.map((eid) => { const e = graph.edges[eid], o = e.a === id ? e.b : e.a; return `  ${e.kind} -> ${o} (${graph.rooms[o].biome})` }),
  ].join('\n')
}

const roomHref = (id, island) => `/${island ? 'v5-island' : 'v5-lab'}.html?seed=${seed}&rooms=${rooms}&room=${id}`
canvas.onmousemove = (ev) => {
  const id = roomAt(ev)
  if (id === hover) return
  hover = id
  draw()
  if (id >= 0) $('info').textContent = describe(id)
}
canvas.onclick = (ev) => { const id = roomAt(ev); if (id >= 0) location.href = roomHref(id, ev.shiftKey) }
draw()
window.__shot = true
