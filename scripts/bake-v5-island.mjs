// Bakes the v5 island (bible §9 build step 4) for v5-island.html: every room of the room map sculpted and meshed as the lab does it, its top surface, colours, ownership and trees written to public/world-v5/r<id>.bin, and index.json listing each room's patch, exits and faults. Rooms run one per process, a few at a time, to stay under the memory cap.
//   node scripts/bake-v5-island.mjs [--jobs 3] [--only 4,17]
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { planGraph } from '../src/v4/graph.js'
import { loadMacroNode } from './lib/v4-macro.mjs'
import { ROOM5 } from '../src/v5/room-lab.js'
import { terraRoom } from '../src/v5/terra.js'
import { meshField } from '../src/v5/mesh.js'
import { scatter } from '../src/v5/scatter.js'
import { ownership, topSurface, topColour } from '../src/v5/island.js'

const OUT = new URL('../public/world-v5/', import.meta.url), SEED = 1, ROOMS = 90
const args = process.argv.slice(2), opt = (k) => (args.includes(k) ? args[args.indexOf(k) + 1] : undefined)
mkdirSync(OUT, { recursive: true })

if (opt('--room') !== undefined) {
  // One room: write its binary and print its index entry as JSON.
  const id = +opt('--room'), macro = await loadMacroNode(), graph = planGraph(macro, { seed: SEED, rooms: ROOMS, minExits: ROOM5.minExits, shares: ROOM5.shares })
  const { lab, field, dropped } = terraRoom(graph, macro, id), grid = field.fillGrid()
  const mesh = meshField(field, grid, { haze: false }), own = ownership(lab), top = topSurface(field, grid), rgb = topColour(field, top, mesh), flora = scatter(field, grid)
  const n = field.n, [ox, oz] = lab.room.origin
  const keep = (list) => {
    const out = []
    for (let t = 0; t < list.length; t += 4) if (own[Math.round(list[t + 2]) * n + Math.round(list[t])] === 1) out.push(list[t] + ox, list[t + 1], list[t + 2] + oz, list[t + 3])
    return new Float32Array(out)
  }
  const trees = keep(flora.trees), bushes = keep(flora.bushes)
  const parts = [top, rgb, own, trees, bushes]
  writeFileSync(new URL(`r${id}.bin`, OUT), Buffer.concat(parts.map((a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength))))
  let sx = 0, sz = 0, m = 0
  for (let k = 0; k < n * n; k++) if (own[k] === 1) { sx += k % n; sz += (k / n) | 0; m++ }
  const exits = lab.nodes.filter((d) => d.kind === 'exit')
  console.log(JSON.stringify({
    id, biome: lab.biome, origin: [ox, oz], n, centre: [ox + sx / m, oz + sz / m], trees: trees.length / 4, bushes: bushes.length / 4,
    exits: exits.map((d) => ({ at: [ox + d.at[0], oz + d.at[1]], y: +field.F[d.at[1] * n + d.at[0]].toFixed(2), to: d.to, via: d.via, door: d.door ? { at: [ox + d.door.at[0], oz + d.door.at[1]], y: +d.door.y.toFixed(2), match: d.door.match } : null })),
    places: lab.places.map((p) => ({ ...p, at: [ox + p.at[0], oz + p.at[1]], y: +p.y.toFixed(2) })),
    docks: lab.docks.map((d) => ({ at: [+(ox + d.at[0]).toFixed(2), +(oz + d.at[1]).toFixed(2)], dir: d.dir.map((v) => +v.toFixed(3)), len: +d.len.toFixed(2), y: +d.y.toFixed(2) })),
    lost: lab.room.lost, dropped, tris: mesh.index.length / 3,
  }))
  process.exit(0)
}

// The driver: every room in its own process, `jobs` at once, then index.json.
const only = opt('--only')?.split(',').map(Number), jobs = +(opt('--jobs') ?? 3), self = fileURLToPath(import.meta.url)
const indexFile = new URL('index.json', OUT), prior = only && existsSync(indexFile) ? JSON.parse(readFileSync(indexFile, 'utf8')).rooms : []
const ids = only ?? [...Array(ROOMS).keys()], rooms = new Map(prior.map((r) => [r.id, r])), failed = []
const t0 = Date.now()
const run = (id) => new Promise((done) => {
  const p = spawn(process.execPath, [self, '--room', String(id)], { stdio: ['ignore', 'pipe', 'inherit'] })
  let out = ''
  p.stdout.on('data', (b) => (out += b))
  p.on('close', (code) => {
    if (code === 0) { const r = JSON.parse(out.trim().split('\n').pop()); rooms.set(id, r); console.log(`room ${id} ${r.biome}: ${(r.tris / 1000).toFixed(0)}k tris, ${r.trees} trees${r.lost.length ? `, lost exits to ${r.lost.join(' ')}` : ''}`) }
    else { failed.push(id); console.log(`room ${id} FAILED (exit ${code})`) }
    done()
  })
})
const queue = [...ids]
await Promise.all(Array.from({ length: jobs }, async () => { while (queue.length) await run(queue.shift()) }))
writeFileSync(indexFile, JSON.stringify({ seed: SEED, rooms: [...rooms.values()].sort((a, b) => a.id - b.id) }))
console.log(`${rooms.size} rooms in ${((Date.now() - t0) / 1000).toFixed(0)} s${failed.length ? `, FAILED: ${failed.join(' ')}` : ''}`)
process.exit(failed.length ? 1 : 0)
