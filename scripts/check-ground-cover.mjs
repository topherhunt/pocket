// The content planning page's live grass, ferns, bushes and pebbles (src/content/cover.js) on v19's bake: each in its own biomes, as common and as patchy as it should be, off the paths, on the drawn ground, and never more than there is room to draw.
//
//   node scripts/check-ground-cover.mjs [--spots]    --spots also prints where each biome's grass is thickest
import { CoverGround, decodeCover } from '../src/content/cover-ground.js'
import THREE from '../src/three-instance.js'
import { CAPS, FADING, LOOKS, gather, gathering, halfPebble, squareOf } from '../src/content/cover-view.js'
import { CoverLand, vergeOf, squareFrom } from '../src/content/cover-brief.js'
import { PROP_FADE_SECONDS } from '../src/material.js'
import { COVER, STRIDE, coverSquare, standsOf } from '../src/content/cover.js'
import { rand2, rng } from '../src/v16/noise.js'
import { BIOMES } from '../src/v19/world.js'
import { file, placeContent, sectorAt } from './lib/content-placement.mjs'

let failures = 0
const check = (ok, label, detail = '') => { if (!ok) failures++; console.log(`${ok ? '  ok  ' : '  FAIL '} ${label}${detail ? `   ${detail}` : ''}`) }
const { packs, trees, boulders, sizes, trodden, roads: { lines } } = await placeContent(), masks = await decodeCover(file('cover.bin')), names = BIOMES.map((b) => b.name)
check(packs.every((p) => { const now = p.ground.mask(trodden), was = masks.get(p.name); return was.stamp === p.stamp && Buffer.from(was.bytes).equals(Buffer.from(now.bytes)) }), 'the baked ground mask is the one the terrain gives now', 'if not: node scripts/bake-content.mjs')

const GREY = 0.5
const ground = new CoverGround(packs.map((p, s) => { const mask = masks.get(p.name); return { index: p.ground.index, land: file(`${p.name}/land.bin`), mask, floor: () => [GREY, GREY, GREY], light: () => [1, 1], owns: (x, z) => sectorAt(x, z) === s } }), vergeOf(lines))
const world = { ground, stands: standsOf(trees, boulders, sizes), ...LOOKS }

// Squares SIDE m a side over open floor, as many of each biome but the swamp, which has little that is dry.
const SIDE = 32, EACH = 45, rand = rng(11), plots = []
const need = Object.fromEntries(['forest', 'jungle', 'swamp', 'snow', 'canyon', 'desert'].map((b) => [b, EACH]))
for (let t = 0; t < 60000 && Object.values(need).some((n) => n > 0); t++) {
  const i = Math.floor((rand() * 5000 - 2500) / SIDE), j = Math.floor((rand() * 5000 - 2500) / SIDE), at = []
  for (const a of [0.15, 0.5, 0.85]) for (const b of [0.15, 0.5, 0.85]) at.push(ground.at((i + a) * SIDE, (j + b) * SIDE))
  const name = at[4] && names[at[4].biome]
  if (!(need[name] > 0) || !at.every((g) => g && names[g.biome] === name && g.pool > 1) || plots.some((p) => p.i === i && p.j === j)) continue
  need[name]--
  plots.push({ i, j, name })
}
check(Object.values(need).every((n) => n <= EACH / 2), `up to ${EACH} plots of each biome to look at`, Object.entries(need).map(([b, n]) => `${b} ${EACH - n}`).join(', '))
const things = (kind, { i, j }) => {
  const { side } = COVER[kind], n = SIDE / side, out = []
  for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) { const l = coverSquare(kind, i * n + a, j * n + b, world); for (let o = 0; o < l.length; o += STRIDE) out.push({ kind, x: l[o + 9], y: l[o + 10], z: l[o + 11], up: l[o + 4] / Math.hypot(l[o + 3], l[o + 4], l[o + 5]), size: [0, 3, 6].map((k) => Math.hypot(l[o + k], l[o + k + 1], l[o + k + 2])), colour: [...l.subarray(o + 12, o + 15)], seen: l[o + 15], tip: l[o + 16] }) }
  return out
}
for (const p of plots) p.has = Object.fromEntries(Object.keys(COVER).map((k) => [k, things(k, p)]))
const of = (name) => plots.filter((p) => p.name === name), per = (kind, name) => of(name).reduce((s, p) => s + p.has[kind].length, 0) / (of(name).length * SIDE * SIDE), said = (kind) => Object.keys(need).map((b) => `${b} ${per(kind, b).toFixed(kind === 'bush' ? 4 : 2)}`).join(', ')
const EVEN = ['forest', 'jungle', 'swamp'], PATCHY = ['snow', 'canyon', 'desert']

check(EVEN.every((b) => per('grass', b) > 1.5) && PATCHY.every((b) => per('grass', b) > 0.1 && per('grass', b) < 1.5), 'grass in every biome, thick in the green ones', `${said('grass')} a square metre`)
check(EVEN.every((b) => per('fern', b) > 0.03) && PATCHY.every((b) => per('fern', b) < 0.004), 'ferns in the forest, jungle and swamp', said('fern'))
check(['canyon', 'desert'].every((b) => per('bush', b) > 0.002), 'thorn bushes in the desert and canyon', said('bush'))
check(['canyon', 'forest', 'jungle'].every((b) => per('pebble', b) > 0.6) && ['desert', 'snow', 'swamp'].every((b) => per('pebble', b) > 0.02 && per('pebble', b) < 0.4), 'pebbles common in canyon, forest and jungle, few elsewhere', said('pebble'))

// How much of the ground, a 2 m cell at a time, has grass.
const held = (name) => { let on = 0, all = 0; for (const p of of(name)) { const cells = new Set(p.has.grass.map((g) => `${Math.floor(g.x / 2)},${Math.floor(g.z / 2)}`)); on += cells.size; all += (SIDE / 2) ** 2 } return on / all }
check(EVEN.every((b) => held(b) > 0.7) && PATCHY.every((b) => held(b) < 0.5), 'grass covers the green biomes evenly and lies in patches in the rest', [...EVEN, ...PATCHY].map((b) => `${b} ${(100 * held(b)).toFixed(0)}%`).join(', '))
// How much thicker grass is at the foot of a wall and under a tree than out in the open.
const thick = (name) => {
  const n = { wall: [0, 0], tree: [0, 0], open: [0, 0] }, where = (x, z) => { const g = ground.at(x, z); if (!g || g.way < 1.6) return null; const { shade } = world.stands.at(x, z, 0); return g.wall < 1.2 ? 'wall' : shade > 0.5 ? 'tree' : shade === 0 && g.wall > 3 ? 'open' : null }
  for (const p of of(name)) { for (const g of p.has.grass) { const w = where(g.x, g.z); if (w) n[w][0]++ } for (let a = 0.5; a < SIDE; a++) for (let b = 0.5; b < SIDE; b++) { const w = where(p.i * SIDE + a, p.j * SIDE + b); if (w) n[w][1]++ } }
  return Object.fromEntries(Object.entries(n).map(([k, [a, b]]) => [k, a / Math.max(1, b)]))
}
for (const b of PATCHY) { const t = thick(b); check(t.wall > 2 * t.open && t.tree > 2 * t.open && t.open > 0.02, `${b}: grass gathers along walls and under trees, with patches in the open`, `${t.wall.toFixed(2)}, ${t.tree.toFixed(2)} and ${t.open.toFixed(2)} a square metre`) }

const all = plots.flatMap((p) => Object.values(p.has).flat()), wayTo = (o) => ground.at(o.x, o.z).way, plants = all.filter((o) => o.kind !== 'pebble')
const verge = (o) => ground.verge(o.x, null, o.z), beside = plants.filter((o) => verge(o) < 1).length
check(plants.every((o) => verge(o) >= 0), 'no plant stands on the stones of a road or a house path', `${beside} within a metre of them`)
check(plants.every((o) => (o.kind === 'grass' && verge(o) < Infinity) || wayTo(o) >= { grass: 0.7, fern: 1.2, bush: 2.4 }[o.kind]), 'nor on a bare trodden way, but for grass by a road')
check(plants.every((o) => o.y > 1.5), 'no plant stands in the sea or on its beach')
const s = [0, 0, 0, 0], off = all.filter((_, k) => k % 7 === 0).map((o) => { const g = ground.at(o.x, o.z); return Math.abs(packs[ground.packs.indexOf(g.pack)].ground.height(o.x, o.z) - o.y) }).sort((a, b) => a - b)
check(off[Math.floor(off.length * 0.99)] < 0.1, 'it all stands on the drawn ground', `99 in 100 within ${off[Math.floor(off.length * 0.99)].toFixed(3)} m`)
const pebbles = all.filter((o) => o.kind === 'pebble'), spread = (f) => { const v = pebbles.map(f).sort((a, b) => a - b); return v[Math.floor(v.length * 0.95)] / v[Math.floor(v.length * 0.05)] }
check(spread((o) => o.size[0]) > 2.5 && spread((o) => o.size[0] / o.size[2]) > 1.8 && spread((o) => o.size[1] / o.size[0]) > 1.8 && spread((o) => o.colour[0] + o.colour[1] + o.colour[2]) > 1.4, 'pebbles vary in size, length, height and colour', `${[(o) => o.size[0], (o) => o.size[0] / o.size[2], (o) => o.size[1] / o.size[0], (o) => o.colour[0] + o.colour[1] + o.colour[2]].map((f) => `${spread(f).toFixed(1)}x`).join(', ')}`)

const pebble = halfPebble(), y = pebble.attributes.position
pebble.computeBoundingBox()
check(y.count / 3 <= 14 && pebble.boundingBox.min.y === 0 && pebble.boundingBox.max.y > 0.24 && pebble.boundingBox.max.y < 0.27, 'the pebble is the upper half alone', `${y.count / 3} triangles, ${pebble.boundingBox.max.y.toFixed(2)} high for one 1 m across`)
// Seen from above and all round, it must have no gap: every edge above the cut is two triangles'.
const edges = new Map(), at = (i) => `${y.getX(i).toFixed(3)},${y.getY(i).toFixed(3)},${y.getZ(i).toFixed(3)}`
for (let t = 0; t < y.count; t += 3) for (let e = 0; e < 3; e++) { const a = t + e, b = t + ((e + 1) % 3); if (at(a) === at(b) || (y.getY(a) < 1e-6 && y.getY(b) < 1e-6)) continue; const k = [at(a), at(b)].sort().join(' '); edges.set(k, (edges.get(k) ?? 0) + 1) }
check([...edges.values()].every((n) => n === 2), 'the half pebble has no hole in it')

const normal = pebble.attributes.normal, round = new Map(), faces = new Set()
for (let i = 0; i < y.count; i++) { const n = [normal.getX(i), normal.getY(i), normal.getZ(i)].map((v) => v.toFixed(3)).join(); round.set(at(i), (round.get(at(i)) ?? new Set()).add(n)); faces.add(n) }
check([...round.values()].every((n) => n.size === 1) && faces.size > 4, 'the pebble is smooth shaded', `${faces.size} normals at ${round.size} corners`)

const [a, b] = [plots[0], plots[1]].map((p) => things('grass', p))
check(JSON.stringify(a) === JSON.stringify(plots[0].has.grass) && JSON.stringify(b) === JSON.stringify(plots[1].has.grass), 'a square grows the same whenever it is worked out')

{ // the worker's squares, each from a brief that has been through a message, on maps whose every texel differs, with sectors' borders and the coast among them
  const speck = (map, salt) => { const at = (a, b) => [0, 1, 2].map((c) => Math.floor(256 * rand2(a, b, salt + c))); return {
    cut: (x, z, side) => { const a = Math.min(map.w - 1, Math.max(0, Math.floor((x - map.x0) / map.res))), b = Math.min(map.h - 1, Math.max(0, Math.floor((z - map.z0) / map.res))), w = Math.min(map.w - a, Math.ceil(side / map.res) + 2), h = Math.min(map.h - b, Math.ceil(side / map.res) + 2); return { data: Uint8ClampedArray.from({ length: 4 * w * h }, (_, n) => (n % 4 === 3 ? 255 : at(a + ((n >> 2) % w), b + Math.floor((n >> 2) / w))[n % 4])), w, h, x0: map.x0 + a * map.res, z0: map.z0 + b * map.res, res: map.res } },
    read: (x, z) => { const u = Math.min(map.w - 1, Math.max(0, (x - map.x0) / map.res)), v = Math.min(map.h - 1, Math.max(0, (z - map.z0) / map.res)), i = Math.floor(u), j = Math.floor(v), [p, q, r, s] = [at(i, j), at(i + 1, j), at(i, j + 1), at(i + 1, j + 1)]; return [0, 1, 2].map((c) => ((p[c] * (1 - u + i) + q[c] * (u - i)) * (1 - v + j) + (r[c] * (1 - u + i) + s[c] * (u - i)) * (v - j)) / 255) },
  } }
  const held = packs.map((p, s) => { const { index } = p.ground, floor = speck(index.map, 40), light = speck(index.map, 50); return { index, land: file(`${p.name}/land.bin`), mask: masks.get(p.name), floor, light, owns: (x, z) => sectorAt(x, z) === s } }), as = (way) => held.map((h) => ({ ...h, floor: h.floor[way], light: h.light[way] }))
  const land = new CoverLand(as('cut'), world.stands, lines), here = { ...world, ground: new CoverGround(as('read'), vergeOf(lines)) }, spots = plots.filter((_, k) => k % 9 === 0).map((p) => [(p.i + 0.5) * SIDE, (p.j + 0.5) * SIDE])
  const borders = []
  for (let x = -2000; x < 2000; x += 40) for (let z = -2000; z < 2000; z += 40) if (sectorAt(x, z) !== sectorAt(x + 8, z) && ground.at(x, z) && ground.at(x + 8, z)) borders.push([x + 4, z])
  let same = 0, seen = 0
  const wrong = []
  for (const [x, z] of [...spots, ...borders.filter((_, k) => k % Math.ceil(borders.length / 40) === 0)]) for (const [kind, { side }] of Object.entries(COVER)) {
    const i = Math.floor(x / side), j = Math.floor(z / side), want = coverSquare(kind, i, j, here), brief = land.brief(kind, i, j), got = brief ? squareFrom(structuredClone(brief), LOOKS) : new Float32Array(0)
    seen += want.length / STRIDE
    if (want.length === got.length && want.every((v, n) => Math.abs(v - got[n]) < 1e-3)) same++; else wrong.push(`${kind} ${i},${j}: ${want.length / STRIDE} and ${got.length / STRIDE}`)
  }
  check(wrong.length === 0 && borders.length > 20 && seen > 3000, "the worker's squares, from what it is sent, are those the whole ground gives", wrong.slice(0, 3).join('; ') || `${same} squares, ${seen} things, ${Math.min(40, borders.length)} places on sectors' borders`)
}

// One kind as Cover holds it, with every square about (x, z) grown.
const heldAt = (kind, x, z) => {
  const { side, reach, fades } = COVER[kind], squares = new Map()
  const pool = (most) => {
    const m = new THREE.InstancedMesh(new THREE.BufferGeometry(), null, most)
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(most * 3), 3)
    for (const slot of ['aTipMul', 'aPropFade']) m.geometry.setAttribute(slot, new THREE.InstancedBufferAttribute(new Float32Array(most), 1))
    return m
  }
  for (let i = Math.floor((x - reach) / side); i <= (x + reach) / side; i++) for (let j = Math.floor((z - reach) / side); j <= (z + reach) / side; j++) squares.set(`${i},${j}`, squareOf(kind, i, j, world))
  return { mesh: pool(CAPS[kind][0]), fading: fades ? pool(FADING) : null, squares, side, reach, near: Infinity, far: 0, carded: 0 }
}
// What a mesh draws, by its place.
const drawn = (mesh) => { const out = new Map(); for (let n = 0; n < mesh.count; n++) { const m = mesh.instanceMatrix.array.subarray(n * 16, n * 16 + 16); out.set([m[12], m[13], m[14]].join(), [...m, ...mesh.instanceColor.array.subarray(n * 3, n * 3 + 3), mesh.geometry.attributes.aTipMul.array[n]].join()) } return out }
const drawnFrom = (kind, x, y, z, turn) => { const k = heldAt(kind, x, z); gather(k, new THREE.Vector3(x, y, z), new THREE.Vector3(Math.cos(turn), 0, Math.sin(turn)), 0, true); return drawn(k.mesh) }
for (const kind of ['grass', 'pebble']) {
  const p = of('forest')[0], x = (p.i + 0.5) * SIDE, z = (p.j + 0.5) * SIDE, up = [], walk = [0, 1, 2, 3, 4, 5, 6].map((k) => { ground.surface(ground.at(x, z).pack, x, z, up); return drawnFrom(kind, x + 2.5 * k, up[0] + 1.7, z, 0.3 * k) })
  let same = 0, changed = 0
  for (let k = 1; k < walk.length; k++) for (const [place, look] of walk[k]) if (walk[k - 1].has(place)) walk[k - 1].get(place) === look ? same++ : changed++
  check(changed === 0 && same > 500, `${kind} keeps its place, size and colours as she walks`, `${same} the same and ${changed} changed over ${walk.length - 1} steps`)
}
{ // a step to the side, and a quarter of a second after it, of the grass well within the cone she looks along
  const p = of('forest')[0], x = (p.i + 0.5) * SIDE, z = (p.j + 0.5) * SIDE, up = [], k = heldAt('grass', x, z), ahead = new THREE.Vector3(1, 0, 0), fore = (m) => new Map([...m].filter(([q]) => { const [a, , c] = q.split(','); return a - x > Math.abs(c - z) + 1.5 }))
  ground.surface(ground.at(x, z).pack, x, z, up)
  const at = (dz, clock, cut) => { gather(k, new THREE.Vector3(x, up[0] + 1.7, z + dz), ahead, clock, cut); return [fore(drawn(k.mesh)), fore(drawn(k.fading)), new Map([...drawn(k.fading).keys()].map((q, n) => [q, k.fading.geometry.attributes.aPropFade.array[n]]))] }
  const [before, none] = at(0, 10, true), [held, moving, slots] = at(1.5, 10, false), [after, left] = at(1.5, 10 + PROP_FADE_SECONDS / 2, false).slice(0, 2), [settled, over] = at(1.5, 10.01 + PROP_FADE_SECONDS, false)
  const came = [...settled.keys()].filter((q) => !before.has(q)), went = [...before.keys()].filter((q) => !settled.has(q))
  check(none.size === 0 && over.size === 0 && came.length > 5 && went.length > 5 && [...came, ...went].every((q) => moving.has(q) && left.has(q) && !held.has(q) && !after.has(q)) && moving.size === came.length + went.length, 'grass dissolves in and out in its own small pool', `${came.length} coming and ${went.length} going`)
  check(came.every((q) => slots.get(q) === -(10 + 4096)) && went.every((q) => slots.get(q) === -(10 + 1)), 'what comes fades in and what goes fades out')
}
{ // a gathering a slice at a time, after a turn that changes what is drawn
  const p = of('forest')[0], x = (p.i + 0.5) * SIDE, z = (p.j + 0.5) * SIDE, up = [], k = heldAt('grass', x, z), other = heldAt('grass', x, z)
  ground.surface(ground.at(x, z).pack, x, z, up)
  for (const one of [k, other]) delete one.mesh.geometry.attributes.aPropFade // nor has the drawn one
  const head = new THREE.Vector3(x, up[0] + 1.7, z), back = new THREE.Vector3(-1, 0, 0)
  for (const one of [k, other]) gather(one, head, new THREE.Vector3(1, 0, 0), 10, true)
  const state = () => [k.mesh, k.fading].map((m) => [m.count, m.instanceMatrix.version, m.instanceColor.version, m.geometry.attributes.aPropFade?.version].join()).join(' '), before = state(), next = head.clone().add(new THREE.Vector3(-1.5, 0, 0)), steps = gathering(k, next, back, 11, false)
  let n = 1, touched = 0
  for (; !steps.next().done; n++) if (state() !== before) touched++
  gather(other, next, back, 11, false)
  check(n > 3 && touched === 0 && state() !== before, 'a gathering in slices sends nothing to the GPU until it is whole', `${n} slices`)
  check(['mesh', 'fading'].every((m) => JSON.stringify([...drawn(k[m])]) === JSON.stringify([...drawn(other[m])])), 'and draws what one done at once does')
}
{ // the light on grass: a floor in the light map's sun and shade, then a wall turned to the sun and one from it
  const lit = (n, floor, open, sun, snowy) => CoverGround.prototype.light({ light: () => [open, sun] }, 0, 0, [0, 0, 1, 0, 0, 0, 0, 0, ...n, open, sun, floor], snowy).reduce((a, c) => a + c) / 3
  const sunny = lit([0, 1, 0], 1, 1, 1), shady = lit([0, 1, 0], 1, 0.7, 0), facing = lit([-0.6, 0.4, 0.7], 0, 1, 1), turned = lit([0.6, 0.4, -0.7], 0, 1, 1)
  check(shady < 0.45 * sunny && turned < 0.5 * facing && lit([0, 1, 0], 1, 0.7, 0, true) < 0.4 * lit([0, 1, 0], 1, 1, 1, true), 'grass is as dark as the shaded or turned ground it stands on', [sunny, shady, facing, turned].map((v) => v.toFixed(2)).join(', '))
}
{ // the share of it a fern, bush or pebble takes, whose own material the scene's sun lights
  const on = (n, open, sun, snowy) => CoverGround.prototype.shade({ light: () => [open, sun] }, 0, 0, [0, 0, 1, 0, 0, 0, 0, 0, ...n, open, sun, 1], snowy), most = (v) => Math.max(...v)
  check([false, true].every((snowy) => on([0, 1, 0], 1, 1, snowy).every((v) => Math.abs(v - 1) < 1e-6) && most(on([0, 1, 0], 0.7, 0, snowy)) < 0.6), 'ferns, bushes and pebbles are their own colour in full sun and darken with the ground in shade', on([0, 1, 0], 0.7, 0, false).map((v) => v.toFixed(2)).join(' '))
}
{ // a ledge whose lip, x over 0, the floor map gives half the sand's colour below it
  const GREEN = [0.4, 0.55, 0.2], SAND = [0.9, 0.85, 0.65], floor = (x) => GREEN.map((c, k) => c + (SAND[k] - c) * Math.min(1, Math.max(0, x / 2 + 0.25))), got = CoverGround.prototype.turf({ floor }, 0.5, 0)
  check(got.every((c, k) => Math.abs(c - GREEN[k] ** 2.2) < 0.01), "grass on a ledge's lip is the ledge's green, not the sand's below", got.map((c) => c.toFixed(2)).join(' '))
}

// The most she could have drawn at once, all round her: more than the cone ahead ever holds.
const most = Object.fromEntries(Object.keys(COVER).map((k) => [k, [0, 0]])), kept = new Map()
for (const p of plots.filter((_, k) => k % 4 === 0)) for (const [kind, { side, reach, mesh = Infinity }] of Object.entries(COVER)) {
  const x = (p.i + 0.5) * SIDE, z = (p.j + 0.5) * SIDE, n = [0, 0], up = [0, 0, 0, 0]
  if (!ground.surface(ground.at(x, z).pack, x, z, up)) continue
  for (let i = Math.floor((x - reach) / side); i <= (x + reach) / side; i++) for (let j = Math.floor((z - reach) / side); j <= (z + reach) / side; j++) {
    const key = `${kind} ${i} ${j}`
    if (!kept.has(key)) kept.set(key, coverSquare(kind, i, j, world))
    const l = kept.get(key)
    for (let o = 0; o < l.length; o += STRIDE) { const d = Math.hypot(l[o + 9] - x, l[o + 10] - up[0] - 1.7, l[o + 11] - z); if (d < l[o + 15]) n[d < mesh ? 0 : 1]++ }
  }
  most[kind] = most[kind].map((m, k) => Math.max(m, n[k]))
}
check(Object.entries(most).every(([k, n]) => n.every((m, i) => m <= CAPS[k][i])), 'there is room for all that is drawn', Object.entries(most).map(([k, n]) => `${k} ${n.join(' and ')} of ${CAPS[k].join(' and ')}`).join(', '))
{ // Grass costs the Quest by the triangle on screen (props/grass-blades.js), and Aurora's tuft has as many as ours, so tufts within one eye's view are the measure: Aurora's by its own law (v2/render/grass.js) on level ground, against ours.
  const WIDE = Math.tan((49 * Math.PI) / 180), EYE = 1.6, seen = (f, r, y) => f > 0 && Math.abs(r) < f * WIDE && Math.abs(y) < f * WIDE
  let aurora = 0
  for (let f = 0.1; f < 30; f += 0.2) for (let r = -29.9; r < 30; r += 0.2) { const d = Math.hypot(f, r, EYE); if (d < 30 && seen(f, r, EYE)) aurora += 8 * 0.04 * Math.min(1, 6.5 / d) ** 3 }
  const { side, reach } = COVER.grass, up = [], mid = EVEN.map((b) => {
    const n = []
    for (const p of of(b).filter((_, k) => k % 3 === 0)) {
      const x = (p.i + 0.5) * SIDE, z = (p.j + 0.5) * SIDE, views = [0, 0, 0, 0]
      if (!ground.surface(ground.at(x, z).pack, x, z, up)) continue
      for (let i = Math.floor((x - reach) / side); i <= (x + reach) / side; i++) for (let j = Math.floor((z - reach) / side); j <= (z + reach) / side; j++) {
        const l = coverSquare('grass', i, j, world)
        for (let o = 0; o < l.length; o += STRIDE) { const a = l[o + 9] - x, y = l[o + 10] - up[0] - EYE, c = l[o + 11] - z; if (Math.hypot(a, y, c) < l[o + 15]) [[a, c], [c, -a], [-a, -c], [-c, a]].forEach(([f, r], k) => { if (seen(f, r, y)) views[k]++ }) }
      }
      n.push(...views)
    }
    return n.sort((p, q) => p - q)[n.length >> 1]
  })
  check(mid.every((n) => n < 1.25 * aurora), "a usual view of a green biome draws about the grass triangles Aurora's does", `${EVEN.map((b, k) => `${b} ${mid[k]}`).join(', ')} tufts on screen, Aurora ${aurora.toFixed(0)}`)
}
if (process.argv.includes('--spots')) for (const name of Object.keys(need)) console.log(name, of(name).sort((p, q) => q.has.grass.length + 30 * q.has.bush.length - p.has.grass.length - 30 * p.has.bush.length).slice(0, 4).map((p) => `${(p.i + 0.5) * SIDE},${(p.j + 0.5) * SIDE}`).join('  '))
if (failures) { console.error(`${failures} failed`); process.exit(1) }
