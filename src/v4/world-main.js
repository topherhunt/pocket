// The room graph viewer (v4-world.html): the honeycomb over the macro map, exits by kind, locks and their keys, places, levels. Click a room to open it in v4-room.html.
import { SEED } from '../v2/config.js'
import { BIOMES } from '../v3/biomes.js'
import { loadMacro } from './macro.js'
import { planGraph } from './graph.js'

export const EDGE_COLOUR = { path: '#e8e8e8', pass: '#ffd84a', bridge: '#4ad8ff', climb: '#ff9a3a', drop: '#ff4a5a', cave: '#c27bff' }
export const LOCK_COLOUR = { people: '#ffd84a', ability: '#7dff8a', item: '#ffffff' }
const PLACE_LETTER = { wreck: 'W', vault: 'V', town: 'T', settlement: 'S', labyrinth: 'L' }
const MODES = ['biome', 'sphere', 'level', 'overgrowth']

const params = new URLSearchParams(location.search)
const $ = (id) => document.getElementById(id)
$('seed').value = params.get('seed') ?? 1
$('rooms').value = params.get('rooms') ?? 90
let mode = params.get('mode') ?? 'biome'
const PX = 3

const macro = await loadMacro({ seed: SEED, get: (p) => fetch(p), root: `/world-v3/${SEED}` })
const canvas = $('map')
const ctx = canvas.getContext('2d')
canvas.width = canvas.height = macro.n * PX
let graph = null
let hover = -1

for (const m of MODES) {
  const b = document.createElement('button')
  b.textContent = m
  b.className = `qa-mode-${m}${m === mode ? ' on' : ''}`
  b.onclick = () => { mode = m; [...$('modes').children].forEach((c) => c.classList.toggle('on', c === b)); draw() }
  $('modes').append(b)
}
$('legend').innerHTML = Object.entries(EDGE_COLOUR).map(([k, c]) => `<div><span style="background:${c}"></span>${k}</div>`).join('') + '<div>dashed: a loop or a cave</div>' + Object.entries(LOCK_COLOUR).map(([k, c]) => `<div><span style="background:${c};height:8px;width:8px"></span>lock (${k}); a ring of its colour is its key</div>`).join('') + '<div>W wreck, T town (T* the first), S settlement, L labyrinth, V vault, C cave mouth; the number is the level</div>'

function regen() {
  const seed = +$('seed').value, rooms = +$('rooms').value
  history.replaceState(null, '', `?seed=${seed}&rooms=${rooms}&mode=${mode}`)
  graph = planGraph(macro, { seed, rooms })
  const g = graph
  const by = (f) => Object.entries(g.rooms.reduce((m, r) => ((m[f(r)] = (m[f(r)] ?? 0) + 1), m), {})).map(([k, v]) => `${k} ${v}`).join(', ')
  $('summary').textContent = [
    `${g.rooms.length} rooms, ${g.edges.length} exits (${g.edges.filter((e) => e.loop).length} loops), ${g.caves.length} caves`,
    `edges: ${Object.entries(g.edges.reduce((m, e) => ((m[e.kind] = (m[e.kind] ?? 0) + 1), m), {})).map(([k, v]) => `${k} ${v}`).join(', ')}`,
    `biomes: ${by((r) => r.biome)}`,
    `spheres: ${by((r) => r.sphere)}`,
    `landmarks: ${by((r) => r.place?.kind ?? 'none')}`,
    `levels ${Math.min(...g.rooms.map((r) => r.level))}-${Math.max(...g.rooms.map((r) => r.level))}`,
    '',
    'locks in the order they open:',
    ...[...g.locks].sort((a, b) => a.order - b.order).map((l) => `${l.order + 1}. ${l.kind}: ${l.what} (key in room ${l.key}, opens ${l.opens} rooms${l.opens ? '' : ', a shortcut'})`),
  ].join('\n')
  draw()
}

function roomColour(r) {
  if (mode === 'biome') return BIOMES.find((b) => b.id === r.biome).map
  if (mode === 'sphere') { const t = r.sphere / Math.max(1, ...graph.rooms.map((q) => q.sphere)); return [40 + 200 * t, 80 + 60 * (1 - t), 200 - 160 * t] }
  if (mode === 'level') { const t = r.level / Math.max(...graph.rooms.map((q) => q.level)); return [60 + 190 * t, 190 - 150 * t, 80] }
  const t = r.overgrowth
  return [200 - 170 * t, 190 - 100 * t, 120 - 90 * t]
}

function draw() {
  const g = graph, n = macro.n
  const img = ctx.createImageData(n * PX, n * PX)
  const colours = g.rooms.map(roomColour)
  for (let y = 0; y < n * PX; y++) {
    for (let x = 0; x < n * PX; x++) {
      const i = (x / PX) | 0, j = (y / PX) | 0, k = j * n + i
      const o = (y * n * PX + x) * 4
      const s = g.label[k]
      if (s < 0) { img.data.set([14, 30, 52, 255], o); continue }
      const hx = macro.height[Math.min(k + 1, n * n - 1)] - macro.height[Math.max(k - 1, 0)]
      const shade = Math.max(0.55, Math.min(1.25, 1 + hx / 40))
      const edge = (i + 1 < n && g.label[k + 1] !== s && x % PX === PX - 1) || (j + 1 < n && g.label[k + n] !== s && y % PX === PX - 1)
      const c = colours[s]
      const lift = s === hover ? 1.35 : 1
      img.data.set(edge ? [20, 20, 24, 255] : [c[0] * shade * lift, c[1] * shade * lift, c[2] * shade * lift, 255], o)
    }
  }
  ctx.putImageData(img, 0, 0)
  const P = (x, z) => [((x - macro.origin) / macro.cell + 0.5) * PX, ((z - macro.origin) / macro.cell + 0.5) * PX]
  ctx.lineCap = 'round'
  for (const e of g.edges) {
    const [ax, ay] = P(...g.rooms[e.a].centroid), [mx, my] = P(...e.at), [bx, by] = P(...g.rooms[e.b].centroid)
    ctx.strokeStyle = EDGE_COLOUR[e.kind]
    ctx.lineWidth = e.loop ? 1.5 : 2.5
    ctx.setLineDash(e.loop ? [5, 4] : [])
    ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(mx, my); ctx.lineTo(bx, by); ctx.stroke()
    if (e.oneWay) {
      const a = Math.atan2(by - my, bx - mx)
      ctx.setLineDash([]); ctx.fillStyle = EDGE_COLOUR.drop
      ctx.beginPath(); ctx.moveTo(mx + 9 * Math.cos(a), my + 9 * Math.sin(a)); ctx.lineTo(mx + 6 * Math.cos(a + 2.3), my + 6 * Math.sin(a + 2.3)); ctx.lineTo(mx + 6 * Math.cos(a - 2.3), my + 6 * Math.sin(a - 2.3)); ctx.fill()
    }
  }
  ctx.setLineDash([3, 4]); ctx.strokeStyle = EDGE_COLOUR.cave; ctx.lineWidth = 2
  for (const c of g.caves) if (c.mouths.length > 1) { const [ax, ay] = P(...g.rooms[c.mouths[0]].centroid), [bx, by] = P(...g.rooms[c.mouths[1]].centroid); ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke() }
  ctx.setLineDash([])
  ctx.font = 'bold 11px monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
  for (const l of g.locks) {
    const e = g.edges[l.edge]
    const [x, y] = P(...e.at)
    ctx.fillStyle = LOCK_COLOUR[l.kind]; ctx.fillRect(x - 7, y - 7, 14, 14)
    ctx.fillStyle = '#000'; ctx.fillText(l.order + 1, x, y + 1)
    const [kx, ky] = P(...g.rooms[l.key].centroid)
    ctx.strokeStyle = LOCK_COLOUR[l.kind]; ctx.lineWidth = 2
    ctx.beginPath(); ctx.arc(kx + 14, ky - 10 - 4 * g.rooms[l.key].keys.indexOf(l.id), 7, 0, Math.PI * 2); ctx.stroke()
    ctx.fillStyle = LOCK_COLOUR[l.kind]; ctx.fillText(l.order + 1, kx + 14, ky - 9 - 4 * g.rooms[l.key].keys.indexOf(l.id))
  }
  for (const r of g.rooms) {
    const [x, y] = P(...r.centroid)
    const label = (r.place ? PLACE_LETTER[r.place.kind] + (r.place.first ? '*' : '') : '') + (r.cave !== undefined ? 'C' : '')
    ctx.fillStyle = 'rgba(0,0,0,.65)'; ctx.fillRect(x - 13, y - 8, 26, 16)
    ctx.fillStyle = r.id === g.start ? '#ffd84a' : '#fff'
    ctx.fillText(label ? `${label}${r.level}` : r.level, x, y + 1)
  }
}

function roomAt(ev) {
  const rect = canvas.getBoundingClientRect()
  const i = ((ev.clientX - rect.left) / PX) | 0, j = ((ev.clientY - rect.top) / PX) | 0
  return graph.label[j * macro.n + i] ?? -1
}

function describe(id) {
  const r = graph.rooms[id]
  const exits = r.exits.map((eid) => {
    const e = graph.edges[eid]
    const other = e.a === id ? e.b : e.a
    const dir = e.oneWay ? (e.a === id ? ' (drop down to)' : ' (drop in from)') : ''
    const lock = e.lock !== null ? ` [lock ${graph.locks[e.lock].order + 1}: ${graph.locks[e.lock].kind}]` : ''
    return `  ${e.kind}${dir} -> ${other} (${graph.rooms[other].biome})${lock}`
  })
  return [
    `room ${id}: ${r.biome} (${(r.biomeShare * 100).toFixed(0)}%), ${(r.area / 1e4).toFixed(1)} ha`,
    `level ${r.level}, sphere ${r.sphere}, tier ${r.tier}`,
    `overgrowth ${r.overgrowth.toFixed(2)}, flatness ${r.flatness.toFixed(2)}, relief ${r.relief.toFixed(0)} m`,
    `height ${r.height.min.toFixed(0)}..${r.height.max.toFixed(0)} m, coast ${r.coast}, river ${r.river}`,
    `place: ${r.place ? r.place.kind + (r.place.people ? ` (${r.place.people})` : '') : 'none'}${r.cave !== undefined ? `, cave ${r.cave}` : ''}`,
    r.keys.length ? `keys: ${r.keys.map((l) => `${graph.locks[l].order + 1} (${graph.locks[l].what})`).join('; ')}` : '',
    'exits:', ...exits,
  ].filter(Boolean).join('\n')
}

canvas.onmousemove = (ev) => {
  const id = roomAt(ev)
  if (id === hover) return
  hover = id
  draw()
  if (id >= 0) $('info').textContent = describe(id)
}
canvas.onclick = (ev) => {
  const id = roomAt(ev)
  if (id < 0) return
  location.href = `/v4-room.html?seed=${$('seed').value}&rooms=${$('rooms').value}&room=${id}`
}
$('regen').onclick = regen
regen()
