// The walk gate of a baked v17 sector, on the triangles it ships: node scripts/check-v17-walk.mjs [name=s0] [--list]. Fails on a trap, on ground that disagrees with the pathability graph, and on a crossing to a dead end of one room. What it holds and how: design/pocket/23-terrain-v17.md, The gates.
import { writeFileSync } from 'node:fs'
import { makeGround, traps, disputes, RES, BROAD, LAYERS } from './v17-mesh.mjs'

const name = process.argv[2]?.startsWith('-') ? 's0' : process.argv[2] ?? 's0', all = process.argv.includes('--list')
const TRAP = 1, PATCH = 30 // the least ground (m2) that counts as a trap, and as a place the graph must know
const failed = []
const say = (ok, what, list = []) => { if (!ok) failed.push(what); console.log(`  ${ok ? 'ok  ' : 'FAIL'}  ${what}`); for (const l of all ? list : list.slice(0, 8)) console.log(`          ${l}`) }
const G = makeGround(`public/world-v17/${name}`), { nodes, ways, drops, slides, built } = G.walk, { FLAG, kind } = G, links = G.index.built
const url = ([x, y, z]) => `http://localhost:6271/v17.html?w=${name}&cam=${[x - 12, y + 14, z - 12, x, y, z].map((v) => v.toFixed(0)).join(',')}`

const T = disputes(G, G.walk, links, G.of), { A, holds } = T, told = (list) => list.map((d) => `${d.what}: ${url(d.at)}`)
say(!T.lost.length, `every room stands on the mesh (${nodes.length - T.lost.length} of ${nodes.length})`, told(T.lost))
say(!T.unsaid.length, 'ground walked between two rooms is on the graph', told(T.unsaid))
say(!T.shut.length, `every way is walked both ways on the mesh (${ways.length})`, told(T.shut))
say(!T.flat.length, `and within ${BROAD} m of its line`, told(T.flat))
for (const [what, n] of [['drop', drops.length], ['slide', slides.length]]) {
  const { loose, no, both } = T[what]
  say(!loose.length, `every ${what} joins two rooms (${n})`, told(loose))
  say(!no.length, `every ${what} is taken on the mesh`, told(no))
  say(!both.length, `no ${what} is climbed back up`, told(both))
  if (what === 'slide') say(!T.slide.spilt.length, 'no slide ends at a drop that could kill, nor spills over one', told(T.slide.spilt))
}

// A crossing's two sides, with it taken away: each holds two rooms or more. One wholly on a neighbour's ground is that one's to check.
const dead = [], mine = (x, z) => kind[Math.round((z - G.z0) / RES) * G.N + Math.round((x - G.x0) / RES)] !== 4
built.forEach(([a, b], i) => {
  if (!mine(links[i].ax, links[i].az) && !mine(links[i].bx, links[i].bz)) return
  if (a < 0 || b < 0) { dead.push(`${links[i].kind} ${i} ends in no room: ${url([links[i].ax, links[i].ay, links[i].az])}`); return }
  for (const s of [a, b]) if (![...ways, ...built.filter((_, j) => j !== i)].some(([p, q]) => (p === s) !== (q === s))) dead.push(`${links[i].kind} ${i} to room ${s}: ${url(nodes[s])}`)
})
say(!dead.length, `no crossing leads to a dead end of one room (${built.length})`, dead)

// Traps: ground a fall perhaps survived leads to, that no climb, crossing or sure drop leads back from.
const { out, off, places, ground, reached, held } = traps(G, links, G.index.start, G.walk.beyond), real = places.filter((t) => t.m2 >= TRAP)
say(!off.length, 'both ends of every bridge and ladder stand on the mesh', off.map((l) => `${l.kind}: ${url([l.ax, l.ay, l.az])}`))
console.log(`        ${(ground * RES * RES / 1e4).toFixed(1)} ha stood on, ${(reached / ground * 100).toFixed(1)}% reached`)
say(!real.length, `no trap (${real.length} places of ${TRAP} m2 or more, ${(held / ground * 100).toFixed(3)}% of the ground; ${places.length} in all)`, real.map((t) => `${t.m2.toFixed(1)} m2, node ${G.of[t.cells[0]]}: ${url(G.pos(t.at))}`))

// Places reached on foot that the graph has no room on.
const wild = new Map()
for (let k = 0; k < G.M; k++) if (FLAG[k] === 1 && out[k] && kind[Math.floor(k / LAYERS)] !== 4 && !holds.has(A.of[k]) && A.size[A.of[k]] >= PATCH && !wild.has(A.of[k])) wild.set(A.of[k], k)
say(!wild.size, `no place of ${PATCH} m2 is reached that the graph has no room on`, [...wild].map(([p, k]) => `${A.size[p].toFixed(0)} m2: ${url(G.pos(k))}`))
writeFileSync(`public/world-v17/${name}/walk-gate.json`, JSON.stringify(failed)) // the viewer tells it
console.log(failed.length ? `${failed.length} checks failed` : 'all clear'); process.exit(failed.length ? 1 : 0)
