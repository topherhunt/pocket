// The human villages laid out on v19's ground (scripts/lib/village-layout.mjs; design/pocket/27-placing-content.md "Villages"): what each holds, that its houses stand apart, on the ground and open to a way, and that the bake on disk is this rule on this ground.
//
//   node scripts/check-villages.mjs
import { file, groundPacks, sectorAt, townsJson, villagesOn } from './lib/content-placement.mjs'
import { HOMES, SHOPS, placeAt } from './lib/village-layout.mjs'

let failures = 0
const check = (ok, label, detail = '') => { if (!ok) failures++; console.log(`${ok ? '  ok  ' : '  FAIL '} ${label}${detail ? `   ${detail}` : ''}`) }
const packs = groundPacks(), villages = villagesOn(packs), houses = villages.flatMap((v) => v.buildings.map((b) => ({ ...b, v }))), counts = villages.map((v) => v.buildings.length)
const topAt = (x, z) => { const g = packs[sectorAt(x, z)].ground, { plan: p } = g; return p.top[Math.round((z - g.z0) / p.res) * p.w + Math.round((x - g.x0) / p.res)] }
const corners = (b, more = 0) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => placeAt(b, u * (b.hx + more), v * (b.hz + more)))
/** Whether two turned rectangles overlap: no side of either parts them. */
const overlap = (a, b) => { const [p, q] = [corners(a), corners(b)]; return [a, a, b, b].every(({ yaw }, i) => { const [ux, uz] = i % 2 ? [Math.cos(yaw), -Math.sin(yaw)] : [Math.sin(yaw), Math.cos(yaw)], [s, t] = [p, q].map((l) => l.map(([x, z]) => x * ux + z * uz)); return Math.min(...s) < Math.max(...t) - 0.05 && Math.min(...t) < Math.max(...s) - 0.05 }) }

check(villages.length === 12 && counts.every((n) => n >= 12 && n <= 20), 'twelve villages of 12 to 20 buildings', counts.join(', '))
check(villages.every((v) => SHOPS.every((s) => v.buildings.some((b) => b.name === s))), 'each has every shop', SHOPS.join(', '))
check(houses.every((b) => [...SHOPS, ...HOMES[b.v.biome]].includes(b.name) && b.id.startsWith(`${b.v.biome}-`)), "every building is a shop or home of the village's own biome")
check(villages.every((v) => v.props.some((p) => p.id === 'quest-board') && v.yards.length > 0), 'each has a quest board and a fenced yard')
const pairs = villages.flatMap((v) => v.buildings.flatMap((a, i) => v.buildings.slice(i + 1).map((b) => [a, b]))), copies = pairs.filter(([a, b]) => a.id === b.id), apart = copies.map(([a, b]) => Math.hypot(a.x - b.x, a.z - b.z))
check(apart.every((d) => d >= 28) && villages.every((v) => HOMES[v.biome].every((h) => { const l = v.buildings.filter((b) => b.name === h); return l.length < 2 || new Set(l.map((b) => b.mirrored)).size === 2 })), 'copies of one house stand at least 28 m apart, and one of them is mirrored', `${copies.length} pairs, nearest ${Math.min(...apart).toFixed(1)} m`)
check(pairs.every(([a, b]) => !overlap(a, b)), 'no two buildings overlap', `${pairs.length} pairs`)
const wayTo = (x, z) => packs[sectorAt(x, z)].ground.wayFrom(x, z), inOn = houses.filter((b) => { for (let u = -4; u <= 4; u++) for (let v = -4; v <= 4; v++) if (wayTo(...placeAt(b, (u / 4) * b.hx, (v / 4) * b.hz)) < 1) return true; return false })
check(inOn.length === 0, 'no way runs through a building', inOn.map((b) => `${b.v.id} ${b.name}`).join(', '))
const shut = houses.filter((b) => { const { v } = b, ends = v.lanes.filter((l) => Math.hypot(l.x - b.door[0], l.z - b.door[1]) < 1).map((l) => [l.x + Math.sin(l.yaw) * l.long, l.z + Math.cos(l.yaw) * l.long]); return ![b.door, ...ends].some(([x, z]) => wayTo(x, z) < 3 || Math.hypot(x - v.plaza.x, z - v.plaza.z) < v.plaza.r + 2) })
check(shut.length === 0, "every door's path reaches a way or the plaza", shut.map((b) => `${b.v.id} ${b.name}`).join(', '))
const falls = houses.map((b) => Math.min(...[...corners(b), [b.x, b.z]].map(([x, z]) => topAt(x, z))) - (b.y + b.low))
check(falls.every((d) => d > -0.7), "every building's footing reaches the ground under it", `least ${Math.min(...falls).toFixed(2)} m`)
check(Buffer.from(file('towns.json')).toString() === townsJson({ packs, villages }), 'the bake on disk is this rule on this ground: node scripts/bake-content.mjs')
console.log(failures ? `\n${failures} failed` : '\nall passed')
process.exit(failures ? 1 : 0)
