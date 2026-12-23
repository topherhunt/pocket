// The last touches to a baked v18 pack, read off the triangles it ships: node scripts/v18-finish.mjs <pack> ... Leans its ladders (src/v18/ladders.js) into index.json, and draws graph.bin, the map of paths the viewer shows, from walk.json with crowded rooms as one (src/v18/overlay.js). The bake runs it; run again it does the same.
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { lean } from '../src/v18/ladders.js'
import { packGraph } from '../src/v18/graph.js'
import { thin } from '../src/v18/overlay.js'

/** Level 0's triangles, by tile: near(x0, z0, x1, z1) -> [[x, y, z] x 3] whose boxes meet that box. */
export function ground(dir, index) {
  const land = readFileSync(`${dir}/land.bin`), buf = land.buffer.slice(land.byteOffset, land.byteOffset + land.byteLength), tiles = index.tiles.filter((t) => t.l === 0), kept = new Map()
  const faces = (t) => {
    if (!kept.has(t)) {
      const raw = new Uint16Array(buf, t.at, t.nv * 4), idx = new Uint16Array(buf, t.at + t.nv * 20 + t.is[1] * 2, t.is[2] - t.is[1]), w = t.s * 1.25, P = (i) => [t.x - t.s / 8 + (raw[i * 4] / 65535) * w, t.y0 + (raw[i * 4 + 1] / 65535) * (t.y1 - t.y0), t.z - t.s / 8 + (raw[i * 4 + 2] / 65535) * w], out = []
      for (let i = 0; i < idx.length; i += 3) out.push([P(idx[i]), P(idx[i + 1]), P(idx[i + 2])])
      kept.set(t, out)
    }
    return kept.get(t)
  }
  return (x0, z0, x1, z1) => tiles.filter((t) => t.x < x1 && t.x + t.s > x0 && t.z < z1 && t.z + t.s > z0).flatMap((t) => faces(t).filter((f) => Math.min(f[0][0], f[1][0], f[2][0]) <= x1 && Math.max(f[0][0], f[1][0], f[2][0]) >= x0 && Math.min(f[0][2], f[1][2], f[2][2]) <= z1 && Math.max(f[0][2], f[1][2], f[2][2]) >= z0))
}

export function finish(name) {
  const dir = `public/world-v18/${name}`, index = JSON.parse(readFileSync(`${dir}/index.json`, 'utf8')), near = ground(dir, index), r = (p) => p.map((v) => +v.toFixed(3)), bad = [], leans = []
  let n = 0
  for (const l of index.built) if (l.kind === 'ladder') {
    n++
    const f = lean(l, near(Math.min(l.ax, l.bx) - 7, Math.min(l.az, l.bz) - 7, Math.max(l.ax, l.bx) + 7, Math.max(l.az, l.bz) + 7))
    delete l.feet; delete l.tops
    if (f) { l.feet = f.feet.map(r); l.tops = f.tops.map(r); leans.push(f.lean) } else bad.push(l)
  }
  writeFileSync(`${dir}/index.json`, JSON.stringify(index))
  leans.sort((a, b) => a - b)
  console.log(`${name}: ${n} ladders, ${n - bad.length} leant (middle lean ${leans[leans.length >> 1]}, most ${leans.at(-1)} degrees)`)
  for (const l of bad) console.log(`  no fit, ${(l.by - l.ay).toFixed(1)} m tall: http://localhost:6271/tmp/v18/all.html?w=all&pre=t&cam=${[l.ax * 5 - l.bx * 4, l.ay + 4, l.az * 5 - l.bz * 4, l.bx, l.by - 2, l.bz].map((v) => v.toFixed(0)).join(',')}`)
  const walk = JSON.parse(readFileSync(`${dir}/walk.json`, 'utf8')), cells = readFileSync('public/world-v18/sectors.bin'), n1 = Math.sqrt(cells.length), side = 8, owner = (x, z) => cells[Math.floor(z / side + n1 / 2) * n1 + Math.floor(x / side + n1 / 2)]
  const map = thin(walk, owner)
  for (const d of map.nodes) [d.gx, d.gz] = slope(near(d.x, d.z, d.x, d.z), d)
  writeFileSync(`${dir}/graph.bin`, Buffer.from(packGraph(map, []).buffer))
  console.log(`  ${walk.nodes.length} rooms drawn as ${map.nodes.length}, ${walk.ways.length} ways as ${map.ways.length}`)
  return bad
}

/** The slope [dy/dx, dy/dz] of the ground nearest in height to d at its (x, z); level where there is none. */
function slope(tris, d) {
  let best = [0, 0], off = Infinity
  for (const [a, b, c] of tris) {
    const w = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]), u = ((b[2] - c[2]) * (d.x - c[0]) + (c[0] - b[0]) * (d.z - c[2])) / w, v = ((c[2] - a[2]) * (d.x - c[0]) + (a[0] - c[0]) * (d.z - c[2])) / w
    if (!(u >= 0 && v >= 0 && u + v <= 1)) continue
    const y = u * a[1] + v * b[1] + (1 - u - v) * c[1]
    if (Math.abs(y - d.y) >= off) continue
    off = Math.abs(y - d.y)
    const du = (a[1] - c[1]) / w, dv = (b[1] - c[1]) / w
    best = [(b[2] - c[2]) * du + (c[2] - a[2]) * dv, (c[0] - b[0]) * du + (a[0] - c[0]) * dv]
  }
  return best
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) for (const name of process.argv.slice(2)) finish(name)
