// How the bridges and ladders of v19's bake are drawn on the content planning page (src/content/crossings.js): every one has a card picture it is hardly stretched from, its card lies along it, and the most that can stand near at once fits the two instanced draws.
//
//   node scripts/check-crossings.mjs
import { readFileSync, readdirSync } from 'node:fs'
import THREE from '../src/three-instance.js'
import { CLEAR, FAR, NEAR, ROOM, alike, awayFrom, layCrossing } from '../src/content/crossings.js'
import { crossingsOf, piecesOf } from '../src/v19/crossings.js'

let failures = 0
const check = (ok, label, detail = '') => { if (!ok) failures++; console.log(`${ok ? '  ok  ' : '  FAIL '} ${label}${detail ? `   ${detail}` : ''}`) }
const world = new URL('../public/world-v19/', import.meta.url)
const all = readdirSync(world).filter((d) => /^s\d+$/.test(d)).flatMap((d) => crossingsOf(JSON.parse(readFileSync(new URL(`${d}/index.json`, world))).built, () => true)).map(layCrossing)
const ladders = all.filter((c) => c.k.kind === 'ladder'), spans = all.filter((c) => c.k.kind !== 'ladder')
check(ladders.length > 100 && spans.length > 50, 'the bake holds bridges and ladders', `${ladders.length} ladders, ${spans.length} bridges`)

const groups = alike(all), pictures = groups.reduce((n, [f]) => n + (f.k.kind === 'ladder' ? 1 : 2), 0)
check(groups.flat().length === all.length && new Set(groups.flat()).size === all.length, 'each has one picture to share')
const worst = Math.max(...groups.flatMap(([f, ...rest]) => rest.map((c) => Math.max(c.length / f.length, f.length / c.length))))
check(worst <= 1.25, 'none is stretched past a quarter from its picture', `${worst.toFixed(2)} at most`)
check(pictures <= 100, 'they share few pictures', `${pictures} for ${all.length}`)

const at = new THREE.Vector3(), tilt = Math.max(...all.map((c) => (c.k.kind === 'ladder' ? at.set(0, c.length, -CLEAR) : at.set(0, 0, c.length / 2)).applyMatrix4(c.frame).distanceTo(c.b)))
check(tilt < 0.01, "each card's frame runs from one end to the other", `${(tilt * 1000).toFixed(1)} mm off at most`)
check(ladders.every((c) => { const e = c.frame.elements; return e[8] * (c.k.ax - c.k.bx) + e[10] * (c.k.az - c.k.bz) > 0 }), "every ladder's card faces out from its wall")

const pieces = all.map((c) => { const p = piecesOf(c.k), logs = p.filter((q) => q.shape).length; return [p.length - logs, logs] }), most = [0, 0]
let cards = 0
for (const c of all) for (const end of [c.a, c.b]) {
  const n = [0, 0]
  let far = 0
  all.forEach((d, i) => { const away = awayFrom(d, end); if (away < NEAR + 10) { n[0] += pieces[i][0]; n[1] += pieces[i][1] } else if (away < FAR) far++ })
  most.forEach((m, i) => { most[i] = Math.max(m, n[i]) })
  cards = Math.max(cards, far)
}
check(most.every((m, i) => m * 1.3 <= ROOM[i]), 'the most that stand near fit, with room over', `${most.join(' boxes and ')} logs of ${ROOM.join(' and ')}; at most ${cards} cards`)
if (failures) { console.error(`check-crossings: ${failures} failed`); process.exit(1) }
