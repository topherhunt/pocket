// Plans the portal doors (design/pocket/architecture/old-ones.md, The doors): which element and move type each asks for, and where it stands on the current v17 bake.
// Run: node scripts/plan-portal-doors.mjs. Writes portal-doors.json and portal-doors.html beside that doc. Same terrain and moves in, same plan out.
import { readFileSync, writeFileSync } from 'node:fs'
import { deflateSync, crc32 } from 'node:zlib'
import { makeWorld, HALF, BIOMES, SECTORS } from '../src/v16/world.js'
import { rng } from '../src/v16/noise.js'
import { MOVES } from '../src/pocket/moves.js'
import { DATA } from '../src/pocket/stats-data.js'
import { makeGround, LAYERS, RES } from './v17-mesh.mjs'

const SEED = 1, PER_BIOME = 4, OUT = 'design/pocket/architecture/portal-doors'
const FITS = { // the elements at home in each biome (design/pocket/03-elements.md)
  forest: ['Flora', 'Water', 'Wind', 'Sinew'], swamp: ['Water', 'Venom', 'Gloom', 'Flora'], jungle: ['Flora', 'Venom', 'Water', 'Sinew'],
  desert: ['Fire', 'Stone', 'Venom'], canyon: ['Stone', 'Wind', 'Fire'], snow: ['Frost', 'Stone', 'Wind', 'Sinew'],
}
const VAULT_CLEAR = 300, APART = 260, ELBOW = 10, FLAT = 0.2 // metres from the summit, metres between doors, metres to the next room's centre, steepest floor (rise over run)
const NOOK = [60, 900] // a dead end this big (m2): room for the door and a creature before it, small enough to be a nook
const WALL = 3, SIGHT = 25, SHELTER = 0.4, CLEAR = 6 // a direction is walled where the ground stands this far (m) over the floor within this many metres; the share of directions that must be; metres of open air over the door
const TOWNS = [] // { x, z, r }: ground no door may stand on. None are placed on this terrain yet

/** Strike: a plain attack. Afflict: an attack that can leave a status. Hinder: blind, mark, root, fear, sleep. Ward: shield, heal. */
const typeOf = (m) => (m.effect === 'shield' || m.effect === 'heal' ? 'ward' : m.effect ? 'hinder' : m.inflict ? 'afflict' : 'strike')

// Keys: every element and type with two moves or more that some creature short of an apex knows.
const found = new Map(), names = Object.keys(FITS)
for (const f of DATA) if (f.tier !== 'A') for (const name of f.moves) {
  const m = MOVES[name]
  if (!m) throw new Error(`${f.form} knows ${name}, which is no move`)
  const id = `${m.element} ${typeOf(m)}`, k = found.get(id) ?? { element: m.element, type: typeOf(m), moves: new Set(), forms: new Map() }
  k.moves.add(name); k.forms.set(f.form, f); found.set(id, k)
}
const keys = [...found.values()].filter((k) => k.moves.size > 1)
if (keys.length < names.length * PER_BIOME) throw new Error(`${keys.length} combinations for ${names.length * PER_BIOME} doors`)
const native = (k, b) => [...k.forms.values()].filter((f) => f.biome === b).length

const rand = rng(SEED)
// Which biome holds each key: trades from a legal start, for a spread of types and elements in each biome and a creature near by that can open it.
const slots = names.flatMap((b) => Array(PER_BIOME).fill(b))
{
  const taken = Array(slots.length).fill(null), seat = (k, seen) => slots.some((b, s) => {
    if (seen.has(s) || !FITS[b].includes(k.element)) return false
    seen.add(s)
    if (taken[s] && !seat(taken[s], seen)) return false
    taken[s] = k; return true
  })
  const left = keys.filter((k) => !seat(k, new Set()))
  if (taken.includes(null)) throw new Error('no legal share-out of the combinations')
  const worth = () => names.reduce((sum, b, i) => {
    const own = taken.slice(i * PER_BIOME, (i + 1) * PER_BIOME)
    return sum + 3 * new Set(own.map((k) => k.type)).size + 2 * new Set(own.map((k) => k.element)).size + own.filter((k) => native(k, b)).length + (own.some((k) => k.element === FITS[b][0]) ? 3 : 0)
  }, 0)
  let best = worth()
  for (let n = 0; n < 60000; n++) {
    const a = Math.floor(rand() * slots.length), b = Math.floor(rand() * slots.length), t = left.length && n % 5 === 0 ? Math.floor(rand() * left.length) : -1
    const [x, y] = [taken[a], t < 0 ? taken[b] : left[t]]
    if (!FITS[slots[a]].includes(y.element) || (t < 0 && !FITS[slots[b]].includes(x.element))) continue
    taken[a] = y; if (t < 0) taken[b] = x; else left[t] = x
    const w = worth()
    if (w >= best) best = w
    else { taken[a] = x; if (t < 0) taken[b] = y; else left[t] = y }
  }
  slots.forEach((b, s) => { slots[s] = { biome: b, key: taken[s] } })
}

// Rooms: every one the start reaches and returns from, off the packs' graph.bin. A dead end has one way out on foot, bridges and ladders counted (walk.json, whose rooms are in the same order); a pack carries a margin of its neighbours, so a room at a sector's edge keeps its links.
const world = makeWorld(SEED), A = world.atlas, rooms = []
const cell = (x, z) => Math.floor((z + HALF) / A.res) * A.n + Math.floor((x + HALF) / A.res)
let start, summit = { y: -1 }
for (let s = 0; s < SECTORS; s++) {
  const dir = `public/world-v17/s${s}`, raw = readFileSync(`${dir}/graph.bin`), f = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength)), G = makeGround(dir), { walk } = G, out = walk.nodes.map(() => new Set())
  if (walk.nodes.length !== f[0]) throw new Error(`${dir}: graph.bin has ${f[0]} rooms, walk.json ${walk.nodes.length}`)
  for (const [a, b] of [...walk.ways, ...walk.built]) if (a >= 0 && b >= 0) { out[a].add(b); out[b].add(a) }
  if (s === 0) start = JSON.parse(readFileSync(`${dir}/index.json`)).start
  for (let i = 0; i < f[0]; i++) {
    const [x, y, z, gx, gz, home] = f.subarray(8 + i * 6, 14 + i * 6)
    if (!home || world.sectorAt(x, z) !== s) continue
    const r = { x, y, z, sector: s, slope: Math.hypot(gx, gz), area: walk.nodes[i][5], nook: out[i].size === 1 ? nook(G, x, y, z) : -1, biome: BIOMES[A.biome[cell(x, z)]]?.name }
    if (r.biome) rooms.push(r)
    if (y > summit.y) summit = r
  }
}
/** The share of directions from (x, y, z) that rise into a wall, or -1 where the ground there is wet or roofed over. */
function nook(G, x, y, z) {
  const at = (a, b) => Math.round((b - G.z0) / RES) * G.N + Math.round((a - G.x0) / RES)
  const g = at(x, z), l = [...Array(LAYERS).keys()].find((k) => Math.abs(G.H[g * LAYERS + k] - y) < 1)
  if (l === undefined || G.CEIL[g * LAYERS + l] - y < CLEAR) return -1
  let walled = 0
  for (let q = 0; q < 32; q++) {
    const c = Math.cos((q * Math.PI) / 16), s = Math.sin((q * Math.PI) / 16)
    for (let d = 1; d <= SIGHT; d++) {
      const k = at(x + c * d, z + s * d)
      if (d <= 4 && G.WL[k] > G.H[k * LAYERS]) return -1
      if (G.H[k * LAYERS] > y + WALL) { walled++; break }
    }
  }
  return walled / 32
}
const far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
const sites = rooms.filter((r) => r.nook >= SHELTER && r.area >= NOOK[0] && r.area <= NOOK[1] && r.slope < FLAT && TOWNS.every((t) => far(r, t) > t.r) && far(r, summit) > VAULT_CLEAR && rooms.every((o) => o === r || Math.abs(o.x - r.x) > ELBOW || far(o, r) > ELBOW))
const pick = (list, n) => { const c = list.slice(), o = []; while (o.length < n && c.length) o.push(c.splice(Math.floor(rand() * c.length), 1)[0]); return o }

// Places: each biome's share of doors, moved about until the walk from anywhere on the island to the nearest is shortest.
const pool = Object.fromEntries(names.map((b) => [b, pick(sites.filter((r) => r.biome === b), 500)])), folk = pick(rooms, 1200)
for (const b of names) if (pool[b].length < PER_BIOME) throw new Error(`${pool[b].length} sites in the ${b}`)
const cost = (at) => {
  let c = 0
  for (const p of folk) { let d = 1e9; for (const a of at) d = Math.min(d, (a.x - p.x) ** 2 + (a.z - p.z) ** 2); c += d }
  c /= folk.length
  for (let i = 0; i < at.length; i++) for (let j = 0; j < i; j++) { const d = far(at[i], at[j]); if (d < APART) c += (APART - d) ** 2 }
  return c
}
let doors = null, least = Infinity
for (let go = 0; go < 6; go++) {
  let at = slots.map((s) => pick(pool[s.biome], 1)[0]), c = cost(at)
  for (let n = 0; n < 9000; n++) {
    const i = Math.floor(rand() * at.length), old = at[i], heat = 6000 * (1 - n / 7000)
    at[i] = pick(pool[slots[i].biome], 1)[0]
    const d = cost(at)
    if (d < c || (heat > 0 && rand() < Math.exp((c - d) / heat))) c = d
    else at[i] = old
  }
  if (c < least) { least = c; doors = at.slice() }
}

// Within a biome, trade keys so that neighbouring doors differ in both signs, the commoner keys lie in the easier sectors, and the door nearest the start, which teaches the rule, takes a common one.
{
  const close = doors.map((a, i) => doors.map((b, j) => [far(a, b), j]).filter(([, j]) => j !== i).sort((p, q) => p[0] - q[0]).slice(0, 3).map(([, j]) => j))
  const at0 = { x: start[0], z: start[2] }, first = doors.reduce((a, d, i) => (far(d, at0) < far(doors[a], at0) ? i : a), 0)
  const grief = () => 300 / slots[first].key.forms.size + slots.reduce((sum, s, i) => sum + s.key.forms.size * doors[i].sector * 0.02 + close[i].reduce((t, j) => t + (slots[j].key.type === s.key.type ? 2 : 0) + (slots[j].key.element === s.key.element ? 2 : 0), 0), 0)
  let g = grief()
  for (let n = 0; n < 20000; n++) {
    const b = Math.floor(rand() * names.length) * PER_BIOME, i = b + Math.floor(rand() * PER_BIOME), j = b + Math.floor(rand() * PER_BIOME)
    ;[slots[i].key, slots[j].key] = [slots[j].key, slots[i].key]
    const h = grief()
    if (h <= g) g = h
    else [slots[i].key, slots[j].key] = [slots[j].key, slots[i].key]
  }
}

const plan = doors.map((d, i) => {
  const { biome, key } = slots[i], near = Math.min(...doors.filter((o) => o !== d).map((o) => far(o, d)))
  return { id: i + 1, biome, element: key.element, type: key.type, x: +d.x.toFixed(1), y: +d.y.toFixed(1), z: +d.z.toFixed(1), sector: d.sector, nookM2: d.area, walled: +d.nook.toFixed(2), nearestM: Math.round(near), moves: [...key.moves].sort(), knownBy: key.forms.size, natives: [...key.forms.values()].filter((f) => f.biome === biome).map((f) => f.form) }
})
const walk = rooms.map((r) => Math.min(...doors.map((d) => far(d, r)))).sort((a, b) => a - b), mid = Math.round(walk[walk.length >> 1]), long = Math.round(walk.at(-1))
if (new Set(plan.map((d) => `${d.element} ${d.type}`)).size !== plan.length) throw new Error('two doors ask for the same thing')
const spread = { closestPairM: Math.min(...plan.map((d) => d.nearestM)), medianToDoorM: mid, farthestFromDoorM: long }
writeFileSync(`${OUT}.json`, JSON.stringify({ seed: SEED, combinations: keys.length, spread, doors: plan }, null, 1) + '\n')

// The map: the island's biomes, sea clear, as a PNG of the atlas under an SVG of the doors.
const TINT = { forest: [92, 128, 82], canyon: [190, 118, 84], jungle: [52, 104, 72], desert: [222, 196, 140], swamp: [112, 118, 88], snow: [232, 238, 243] }
const png = (() => {
  const row = A.n * 4 + 1, px = Buffer.alloc(row * A.n)
  for (let k = 0; k < A.n * A.n; k++) if (A.sector[k] >= 0 && A.biome[k] >= 0) px.set([...TINT[BIOMES[A.biome[k]].name], 255], Math.floor(k / A.n) * row + 1 + (k % A.n) * 4)
  const chunk = (tag, data) => { const b = Buffer.concat([Buffer.from(tag), data]), l = Buffer.alloc(4), c = Buffer.alloc(4); l.writeUInt32BE(data.length); c.writeUInt32BE(crc32(b)); return Buffer.concat([l, b, c]) }
  const head = Buffer.alloc(13); head.writeUInt32BE(A.n, 0); head.writeUInt32BE(A.n, 4); head.set([8, 6, 0, 0, 0], 8)
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(px)), chunk('IEND', Buffer.alloc(0))]).toString('base64')
})()
const cap = (s) => s[0].toUpperCase() + s.slice(1), xs = rooms.map((r) => r.x), zs = rooms.map((r) => r.z)
const x0 = Math.min(...xs) - 320, z0 = Math.min(...zs) - 320, w = Math.max(...xs) - x0 + 320, h = Math.max(...zs) - z0 + 320
const label = (x, y, s, size, weight = 600) => `<text x="${x}" y="${y}" font-size="${size}" font-weight="${weight}" text-anchor="middle" fill="#17151c" stroke="#fff" stroke-width="${size / 5}" paint-order="stroke" stroke-linejoin="round">${s}</text>`
writeFileSync(`${OUT}.html`, `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Portal doors</title>
<style>body{font:16px/1.45 system-ui,sans-serif;margin:24px auto;max-width:1200px;padding:0 16px;color:#17151c;background:#f6f5f8}svg{width:100%;background:#a9c3d1;border-radius:8px}.scroll{overflow-x:auto}table{border-collapse:collapse;width:100%}th,td{text-align:left;padding:6px 10px;border-bottom:1px solid #d9d5e0;vertical-align:top}i.k{display:inline-block;width:14px;height:14px;border-radius:3px;margin:0 6px 0 14px;vertical-align:-2px;border:1px solid #0003}</style>
<h1>Portal doors</h1><p>${plan.length} doors, ${PER_BIOME} per biome, each with its own element and move type, each on dry ground in a small dead end with one way out, walls on ${Math.round(SHELTER * 100)}% or more of its sides. The closest two stand ${spread.closestPairM} m apart; from half of all rooms the nearest door is within ${mid} m, and from the farthest ${long} m, in a straight line. Placed on the current v17 bake: rerun <code>node scripts/plan-portal-doors.mjs</code> when the terrain changes.</p>
<p>${names.map((b) => `<i class="k" style="background:rgb(${TINT[b]})"></i>${cap(b)}`).join('')}</p>
<svg viewBox="${x0} ${z0} ${w} ${h}" font-family="system-ui,sans-serif"><image href="data:image/png;base64,${png}" x="${-HALF}" y="${-HALF}" width="${A.n * A.res}" height="${A.n * A.res}" style="image-rendering:pixelated"/>
<path d="M${summit.x} ${summit.z - 44}l34 50-14 38h-40l-14-38z" fill="#2b2930" stroke="#fff" stroke-width="6"/>${label(summit.x, summit.z + 88, 'Vault', 42, 700)}
<circle cx="${start[0]}" cy="${start[2]}" r="20" fill="#fff" stroke="#17151c" stroke-width="8"/>${label(start[0], start[2] + 62, 'Start', 38, 700)}
${plan.map((d) => `<path d="M${d.x - 24} ${d.z + 30}v-42l24-24 24 24v42z" fill="#6d3fd0" stroke="#fff" stroke-width="6"/><text x="${d.x}" y="${d.z + 20}" font-size="30" font-weight="700" text-anchor="middle" fill="#fff">${d.id}</text>${label(d.x, d.z + 68, `${d.element} ${cap(d.type)}`, 34)}`).join('\n')}</svg>
<div class="scroll"><table><tr><th>Door</th><th>Biome</th><th>Asks for</th><th>Moves that open it</th><th>Creatures that know one</th><th>Of its own biome</th></tr>
${plan.map((d) => `<tr><td>${d.id}</td><td>${cap(d.biome)}</td><td><b>${d.element} ${cap(d.type)}</b></td><td>${d.moves.join(', ')}</td><td>${d.knownBy}</td><td>${d.natives.join(', ') || 'None: bring one'}</td></tr>`).join('\n')}</table></div>
`)
console.log(`${keys.length} combinations; ${rooms.length} rooms, ${sites.length} sites; closest pair ${spread.closestPairM} m, nearest door ${mid} m median, ${long} m farthest`)
for (const d of plan) console.log(`${String(d.id).padStart(2)} ${d.biome.padEnd(7)}${`${d.element} ${d.type}`.padEnd(15)} s${d.sector} (${d.x}, ${d.z}) nearest ${d.nearestM} m  known by ${d.knownBy}, native ${d.natives.length}  nook ${Math.round(d.nookM2)} m2`)
