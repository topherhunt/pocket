// Node-side gates for the nonhuman peoples' dwelling interiors (src/v2/rooms/dwelling-interior.js, src/v2/render/dwelling-interior.js, design/pocket/peoples/dwellings.md).
//
//   node scripts/check-dwelling-interiors.mjs
//
// Every dwelling kind over many seeds, variants and sizes: it rolls the same twice; the door's way in is clear and every prop stands on the floor; the walker lands on the floor inside the door and the walls and ceiling hold her; residents stand on the floor; every prop kind has a mesh builder; a room meshes within the overworld's draw and triangle budgets; the Rememberers' cell is lit by script and no flame, the Bonewardens' hold by flame and runes.

import { KINDS, DwellingStone, rollDwelling } from '../src/v2/rooms/dwelling-interior.js'
import { buildDwellingMeshes } from '../src/v2/render/dwelling-interior.js'

let failures = 0
const check = (ok, what) => {
  if (!ok) failures++
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}`)
}

// Door records as render/dwellings/kit.js `door` writes them: the size numbers each kind carries.
const SIZES = {
  roost: (s) => ({ people: 'windsworn', w: 1.7, h: 2.6, R: 2.8 + (s % 5) * 0.3 }),
  longhouse: (s) => ({ people: 'mirefolk', w: 1.5, h: 2.2, hx: 4 + (s % 4), hz: 2.6 + (s % 3) * 0.5 }),
  hold: () => ({ people: 'bonewardens', w: 3, h: 4 }),
  cell: () => ({ people: 'rememberers', w: 1.4, h: 2.4, hx: 2.1, hz: 1.8 }),
  vault: () => ({ people: 'vault', w: 2.4, h: 4.2, hx: 7, hz: 6 }),
  hermit: (s) => ({ people: 'hermit', w: 1.2, h: 2.1, hx: 2.6 + (s % 3) * 0.4, hz: 2 + (s % 3) * 0.3 }),
}
const SEEDS = 24
const doorOf = (kind, s) => ({ id: `${kind}-${s}`, kind, variant: s % 4, seed: s * 7919 + 13, x: 0, y: 0, z: 0, nx: 0, nz: 1, ...SIZES[kind](s) })

const rooms = new Map()
let threw = 0
for (const kind of KINDS) {
  rooms.set(kind, [])
  for (let s = 1; s <= SEEDS; s++) {
    try { rooms.get(kind).push({ door: doorOf(kind, s), room: rollDwelling(doorOf(kind, s)) }) } catch (e) { threw++; console.log(`  ${kind} ${s}: ${e.message}`) }
  }
}
check(threw === 0, `all ${KINDS.length} kinds roll over ${SEEDS} seeds without throwing`)
check(KINDS.every((k) => rooms.get(k).length === SEEDS), 'every seed of every kind made a room')

const all = [...rooms.values()].flat()
const same = all.slice(0, 40).every(({ door, room }) => JSON.stringify(rollDwelling(door).items) === JSON.stringify(room.items))
check(same, 'a dwelling rolls the same twice')
const seen = new Set(rooms.get('roost').map(({ room }) => JSON.stringify(room.items)))
check(seen.size > 1, 'roosts differ from seed to seed')

// The way in.
const clear = all.every(({ room }) => {
  const k = room.keep
  return room.solids.every((s) => !(s.x1 > k.x0 && s.x0 < k.x1 && s.z1 > k.z0 && s.z0 < k.z1))
})
check(clear, 'no solid stands in the way in from the door')
check(all.every(({ room }) => room.inside(room.doorIn.x, room.doorIn.z)), 'the spot inside the door is on the floor')
check(all.every(({ room }) => room.solids.every((s) => [[s.x0, s.z0], [s.x1, s.z0], [s.x0, s.z1], [s.x1, s.z1]].every(([x, z]) => room.inside(x, z)))), 'every solid stands on the floor plan')
check(all.every(({ room }) => room.folk.every((f) => room.inside(f.x, f.z) && !room.solids.some((s) => f.y <= s.y1 && f.x > s.x0 && f.x < s.x1 && f.z > s.z0 && f.z < s.z1 && f.y < 0.01))), 'residents stand on the floor, not in a solid')
check(all.every(({ room }) => room.lights.length > 0), 'every room has a light')
check(all.every(({ room }) => { const seats = room.spots.filter((q) => q.kind === 'seat'); return seats.length >= 2 && seats.every((q) => room.inside(q.x, q.z) && !room.solids.some((o) => q.x > o.x0 && q.x < o.x1 && q.z > o.z0 && q.z < o.z1 && o.y1 > q.top + 0.01 && o.y0 < q.top)) }), 'every dwelling has at least two seats on its floor plan, none inside a solid that stands over its top')

// The walker.
const col = new Float64Array(64)
let floorOk = 0, wallOk = 0, roofOk = 0
for (const { room } of all) {
  const stone = new DwellingStone(room, 100, 250, -40)
  const x = 100 + room.doorIn.x, z = -40 + room.doorIn.z
  stone.columnAt(x, z, 0, col)
  if (stone.blockTopAt(x, z) === 250) floorOk++
  const b = room.bounds
  stone.columnAt(100 + b.x1 + 3, -40, 0, col)
  if (col[0] < 250 && col[1] > 250 + 100) wallOk++
  const n = stone.columnAt(x, z, 0, col)
  if (n >= 1 && col[0] > 250 + 1.5 && col[0] < 250 + 12) roofOk++
}
check(floorOk === all.length, 'she lands on the floor (y 0) inside every door')
check(wallOk === all.length, 'off the floor plan the whole height is stone')
check(roofOk === all.length, 'the ceiling is stone above head height over the door')

// Meshes and budgets.
const BUDGET = { tris: 20000, draws: 25 }
const kinds = new Set()
let worst = { tris: 0, draws: 0, what: '' }
let flameless = true, glyphGlows = true, cellFlames = 0, holdFlames = 0, holdGlyph = 0
for (const { door, room } of all) {
  const M = buildDwellingMeshes(room)
  const live = Object.entries(M).filter(([, m]) => m.count)
  const tris = live.reduce((n, [, m]) => n + m.idx.length / 3, 0)
  const draws = live.length + (room.flames.length ? 1 : 0)
  if (tris > worst.tris) worst = { tris, draws, what: door.id }
  worst.draws = Math.max(worst.draws, draws)
  for (const it of room.items) kinds.add(`${room.kind}:${it.kind}`)
  if (room.kind === 'cell') cellFlames += room.flames.length
  if (room.kind === 'hold') { holdFlames += room.flames.length; holdGlyph += M.glyph ? M.glyph.count : 0 }
  if (room.kind === 'cell' && !(M.glyph && M.glyph.count > 0)) glyphGlows = false
}
check(worst.tris <= BUDGET.tris, `the heaviest room is ${worst.tris} triangles (${worst.what}), at most ${BUDGET.tris}`)
check(worst.draws <= BUDGET.draws, `the most draws a room takes is ${worst.draws}, at most ${BUDGET.draws} per eye`)
check(kinds.size >= 40, `${kinds.size} prop kinds across the peoples are built`)
check(cellFlames === 0, 'the Rememberers burn no flame in their cells')
check(glyphGlows, 'every cell has an emissive script mesh')
check(holdFlames > 0 && holdGlyph > 0, 'the Bonewardens hold has its long fire and its frost runes')
const mats = all.every(({ room }) => room.windows.every((w) => Number.isFinite(w.x + w.y + w.z + w.w + w.h)))
check(mats, 'every window pane has finite numbers')

if (failures) {
  console.log(`\n${failures} check${failures === 1 ? '' : 's'} failed`)
  process.exit(1)
}
console.log('\ndwelling interiors ok')
