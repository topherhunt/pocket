// Every settlement has beds (design/pocket/00-requirements.md): two, on land (the Mirefolk's home stands in the shallows, so theirs lie on the water), on the walk graph, and sleeping there heals and is saved as her bed.
import { readPackage } from './lib/world-package.mjs'
import { worldGround } from '../src/game/play/adapter.js'
import { bedAt, settlementBed, settlementBeds, sleepAt } from '../src/game/play/rest.js'

let failed = 0
const check = (ok, what, detail = '') => { console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? `   ${detail}` : ''}`); if (!ok) failed++ }

const pkg = readPackage(), { world } = pkg, ground = worldGround(pkg)
const sites = world.places.settlements
check(sites.length > 0, 'the world has settlements', `${sites.length}`)
for (const s of sites) {
  const beds = settlementBeds(world, s), far = Math.hypot(beds[0].x - s.x, beds[0].z - s.z)
  check(beds.length === 2, `${s.id} has two beds`)
  check(s.people === 'mirefolk' || beds.every((b) => ground.surface(b.x, b.z) > ground.waterLevel(b.x, b.z)), `${s.id}'s beds lie on land`)
  check(far <= s.r + 20, `${s.id}'s beds are at the settlement`, `${far.toFixed(0)} m from its centre, r ${s.r}`)
  check(world.walk.nodes.some((n) => n.x === beds[0].x && n.z === beds[0].z), `${s.id}'s bed stands on the walk graph`)
  check(bedAt(world, { place: s.id, bed: 1 }).x === beds[1].x, `a sleep event finds ${s.id}'s bed`)
  check(settlementBed(world, beds[0]).place === s.id, `she sleeps in ${s.id}'s bed when she stands there`)
  const healed = []
  sleepAt({ world, bed: { place: s.id, bed: 0 }, at: beds[0], health: { heal: () => healed.push('her') }, party: { healAll: () => healed.push('party') }, clock: { hour: 0 }, skip: false })
  check(healed.join() === 'her,party', `sleeping at ${s.id} heals her and her party`)
}
if (failed) { console.log(`check-game-beds: ${failed} FAILED`); process.exit(1) }
console.log('check-game-beds: all ok')
