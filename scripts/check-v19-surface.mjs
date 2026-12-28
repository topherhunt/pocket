// The sea is open exactly where a river's surface lies over it, and under no other inland water, in the packs as they ship. Usage: node scripts/check-v19-surface.mjs
import fs from 'node:fs'
import { basins, makeOver, mouth, seaGeometry } from '../src/v19/surface.js'

const read = (s) => { const d = `public/world-v19/s${s}/`, b = fs.readFileSync(d + 'water.bin'); return JSON.parse(fs.readFileSync(d + 'index.json')).water.map((w) => ({ kind: w.kind, pos: new Float32Array(b.buffer.slice(b.byteOffset + w.at, b.byteOffset + w.at + w.n * 4)) })) }
const runs = Array.from({ length: 10 }, (_, s) => read(s)).flat(), g = seaGeometry(runs), p = g.attributes.position.array, sea = Float32Array.from([...g.index.array].flatMap((i) => [p[i * 3], 1, p[i * 3 + 2]]))
const STEP = 0.31, NEAR = 0.05
let bad = 0, open = 0
const fail = (m) => { if (bad++ < 12) console.log(`  FAIL ${m}`) }
const rivers = runs.filter((r) => r.kind === 'river' && mouth(r.pos))
if (rivers.length !== 5) fail(`${rivers.length} rivers reach the sea, not 5`)
const seaOver = makeOver([{ kind: 'sea', pos: sea }])
for (const r of rivers) {
  const hole = mouth(r.pos), over = makeOver([r]), x = hole.map((q) => q[0]), z = hole.map((q) => q[1]), top = Math.max(...r.pos.filter((_, i) => i % 3 === 1))
  // How near (m) a point lies to the hole's edge, where rounding decides.
  const edge = (a, b) => Math.min(...hole.map(([x0, z0], i) => { const [x1, z1] = hole[(i + 1) % hole.length], dx = x1 - x0, dz = z1 - z0, t = Math.max(0, Math.min(1, ((a - x0) * dx + (b - z0) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(a - x0 - dx * t, b - z0 - dz * t) }))
  let area = 0, wrong = 0
  for (let a = Math.min(...x) - 5; a < Math.max(...x) + 5; a += STEP) for (let b = Math.min(...z) - 5; b < Math.max(...z) + 5; b += STEP) {
    const under = !Number.isNaN(over(a, 0, b)), wet = !Number.isNaN(seaOver(a, 0, b))
    if (!wet) area += STEP * STEP
    // Further up, past a fall, the river is another reach and the sea under it lies deep in the rock.
    if (under === wet && edge(a, b) > NEAR && !(under && over(a, 0, b) > Math.max(...[...hole.keys()].map((i) => over(hole[i][0], 0, hole[i][1]) || 0)) + 0.3)) { wrong++; if (wrong < 4) fail(`${a.toFixed(1)}, ${b.toFixed(1)}: ${under ? 'the sea lies under the river' : 'the sea is open and no river lies over it'}`) }
  }
  open += area
  console.log(`  mouth at ${x[0].toFixed(0)}, ${z[0].toFixed(0)}: ${hole.length} corners, ${area.toFixed(0)} m2 open, ${wrong} samples wrong; river's top ${top.toFixed(0)} m`)
}
// The ground under the sea's level, by the corners of the finest tiles: where inland water lies over it the sea is open, and nowhere else.
const inland = makeOver(runs), hulls = basins(runs), within = (h, x, z) => h.every(([a, b], i) => { const [c, d] = h[(i + 1) % h.length]; return (c - a) * (z - b) - (d - b) * (x - a) >= 0 }), seen = hulls.map(() => 0)
let shows = 0, missing = 0
for (let s = 0; s < 10; s++) {
  const d = `public/world-v19/s${s}/`, b = fs.readFileSync(d + 'land.bin'), land = b.buffer.slice(b.byteOffset, b.byteOffset + b.length)
  for (const t of JSON.parse(fs.readFileSync(d + 'index.json')).tiles) if (t.l === 0 && t.y0 < 0) {
    const raw = new Uint16Array(land, t.at, t.nv * 4), w = t.s * 1.25
    for (let i = 0; i < t.nv; i++) {
      const y = t.y0 + (raw[i * 4 + 1] / 65535) * (t.y1 - t.y0), x = t.x - t.s / 8 + (raw[i * 4] / 65535) * w, z = t.z - t.s / 8 + (raw[i * 4 + 2] / 65535) * w
      if (y > -NEAR) continue
      const wet = !Number.isNaN(seaOver(x, 0, z)), covered = !Number.isNaN(inland(x, 0, z)), at = hulls.findIndex((h) => within(h, x, z))
      if (covered && at >= 0) seen[at]++
      if (covered && wet && !rivers.some((r) => !Number.isNaN(makeOver([r])(x, 0, z)))) { shows++; if (shows < 5) fail(`${x.toFixed(1)}, ${z.toFixed(1)}: the sea shows under inland water, over a bed at ${y.toFixed(2)}`) }
      // A bank may be hollowed out under the rock, up to a metre past the water's sheet.
      if (at >= 0 && !covered && ![0, 1, 2, 3, 4, 5, 6, 7].some((q) => !Number.isNaN(inland(x + Math.cos((q * Math.PI) / 4), 0, z + Math.sin((q * Math.PI) / 4))))) { missing++; if (missing < 5) fail(`${x.toFixed(1)}, ${z.toFixed(1)}: the sea is open over ground at ${y.toFixed(2)} with no inland water over it`) }
    }
  }
}
hulls.forEach((h, i) => console.log(`  standing water at ${h[0].map((v) => v.toFixed(0))}: ${h.length} corners, ${seen[i]} points of its bed under the sea's level`))
console.log(`  the sea shows under inland water at ${shows} points, and is missing at ${missing}`)
if (!(open > 0)) fail('the sea is open nowhere')
// The sea looks up, all of it.
for (let i = 0; i < sea.length; i += 9) if ((sea[i + 5] - sea[i + 2]) * (sea[i + 6] - sea[i]) - (sea[i + 3] - sea[i]) * (sea[i + 8] - sea[i + 2]) < 0) fail('a triangle of the sea faces down')
console.log(`${bad ? 'FAIL' : 'ok'}: the sea is ${sea.length / 9} triangles`)
process.exitCode = bad ? 1 : 0
