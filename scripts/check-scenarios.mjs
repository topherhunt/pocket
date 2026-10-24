// Holds the debug scenarios (src/v2/debug/scenarios.js, design/pocket/systems/debug-scenarios.md) to the baked island: every
// resolver finds a standing place that is dry and outside the corruption zones, each place meets its scenario's key
// condition, and every state builder yields a save the game's own loaders accept. Needs `npm run bake:v3`.
//
//   node scripts/check-scenarios.mjs

import { Labyrinths } from '../src/v2/layers/labyrinths.js'
import { SEED, WORLD_HALF } from '../src/v2/config.js'
import { Party } from '../src/v2/fight/party.js'
import { loadPurse } from '../src/v2/shops/economy.js'
import { emptyBook } from '../src/pocket/egg-book.js'
import { corruptionAt, planIslandCorruption } from '../src/pocket/corruption.js'
import { load as loadClearing } from '../src/pocket/clearing.js'
import { load as loadMain } from '../src/pocket/quests/main.js'
import { siteVault } from '../src/pocket/vault.js'
import { SCENARIOS, docOf, elapsedOf, placeOf } from '../src/v2/debug/scenarios.js'
import { cellGroup, SPAWN } from '../src/pocket/spawn.js'
import { reactionOf } from '../src/pocket/habitat.js'
import { loadWildIsland, rosterBodies } from './lib/wild-island.mjs'

let failures = 0
const check = (ok, label, detail = '') => {
  if (!ok) failures++
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${label}${detail ? `   ${detail}` : ''}`)
}
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)

const w = await loadWildIsland()
const { plan, field, layers, coast, height, site } = w
const spawn = plan.spawn
const { zones, grid } = planIslandCorruption({ seed: SEED, biome: w.biome, coast, field, layers, towns: plan.townPlan.towns, opening: spawn, half: WORLD_HALF })
const wet = (x, z) => { const l = layers.waterLevelAt(x, z); return l !== null && field.heightAt(x, z) < l + 0.3 }
const vault = siteVault({ half: WORLD_HALF, spawn, heightAt: height, land: (x, z) => coast.at(x, z) >= 0 && !wet(x, z), goo: (x, z) => corruptionAt(grid, x, z) !== null, avoid: [...plan.settlements, ...plan.townPlan.towns].map((o) => ({ x: o.x, z: o.z })) })
const labs = new Labyrinths({ seed: SEED, ground: field })
const zoneAt = (x, z) => (Math.abs(x) >= WORLD_HALF || Math.abs(z) >= WORLD_HALF ? null : corruptionAt(grid, x, z))
const ctx = {
  seed: SEED, half: WORLD_HALF, spawn, height, site, bodies: rosterBodies(), towns: plan.townPlan.towns, hermitages: plan.hermitages.sites,
  labyrinths: { sites: plan.labyrinthPlan.sites, mazeOf: (s) => labs.mazeOf(s) }, mouths: plan.mouths, zones, zoneAt, vault,
}

// A fresh game's doc as saveGame writes it, to merge each scenario onto.
const base = {
  x: 0, y: 0, z: 0, house: null, room: 'overworld', rigYaw: 0, camYaw: 0, camPitch: 0, backpack: [], held: null, hour: 6, door: null,
  shops: { coins: 0, items: {}, slots: 4, sold: {}, mail: [], known: [], eggs: emptyBook() },
  pocket: { townNames: 1, quests: JSON.stringify({ main: null, quests: [], runs: [], byTown: [] }), log: [], seq: 0, minute: 0, flags: {}, owed: [], seen: [], found: [], marks: [], tips: [] },
  party: null, labyrinthsLooted: [], clearing: null,
}

check(SCENARIOS.length >= 8 && SCENARIOS.length <= 10, 'there are 8-10 scenarios', `${SCENARIOS.length}`)
check(new Set(SCENARIOS.map((s) => s.id)).size === SCENARIOS.length, 'scenario ids are unique')

for (const sc of SCENARIOS) {
  let place
  try { place = placeOf(ctx, sc) } catch (e) { check(false, `${sc.id}: finds a place`, e.message); continue }
  const s = site(place.x, place.z)
  check(true, `${sc.id}: finds a place`, `(${place.x.toFixed(0)}, ${place.z.toFixed(0)}) ${s.biome}`)
  check(s.dry === 1 && !wet(place.x, place.z), `${sc.id}: the place is dry`)
  check((zoneAt(place.x, place.z) === null) !== (sc.id === 'zone-guardian'), `${sc.id}: the place is ${sc.id === 'zone-guardian' ? 'inside a corruption zone' : 'outside every corruption zone'}`)
  check(Math.abs(Math.hypot(place.fx, place.fz) - 1) < 1e-9, `${sc.id}: it faces along a unit direction`)

  let st
  try { st = sc.state(ctx, place) } catch (e) { check(false, `${sc.id}: builds its state`, e.message); continue }
  const doc = docOf(base, sc, place, st)
  let ok = true, why = ''
  try {
    const party = Party.load(doc.party)
    loadPurse(doc.shops)
    loadClearing(doc.clearing, zones)
    loadMain(JSON.parse(doc.pocket.quests).main)
    if (doc.shops.slots !== party.pocket.slots) throw new Error(`purse slots ${doc.shops.slots} vs party slots ${party.pocket.slots}`)
    if (!Number.isFinite(doc.rigYaw) || !(doc.hour >= 0 && doc.hour < 24)) throw new Error('bad yaw or hour')
  } catch (e) { ok = false; why = e.message }
  check(ok, `${sc.id}: its save loads through the game's validators`, why)

  const near = (x, z, r) => dist(place, { x, z }) <= r
  if (sc.id === 'forest-fight') {
    const lead = place.lead, d = dist(place, lead)
    check(d >= 20 && d <= 30, 'forest-fight: the lead creature stands 20-30 m ahead', `${d.toFixed(1)} m`)
    check(place.fx * (lead.x - place.x) + place.fz * (lead.z - place.z) > 0.99 * d, 'forest-fight: she faces it')
    check(['defend', 'stalk'].includes(reactionOf(cellGroup(SEED, site, Math.floor(lead.x / SPAWN.cell), Math.floor(lead.z / SPAWN.cell), { day: Math.floor(elapsedOf(sc) / 24), hour: sc.hour }).family, lead.form)), 'forest-fight: the creature is one that charges')
  }
  if (sc.id === 'labyrinth-door') check(near(place.gate.x, place.gate.z, 14) && near(place.gate.mouth[0], place.gate.mouth[1], 12), 'labyrinth-door: the gate is within 14 m', `${dist(place, place.gate).toFixed(1)} m`)
  if (sc.id === 'cave-mouth') check(near(place.mouth.x, place.mouth.z, 11), 'cave-mouth: the mouth is within 11 m', `${dist(place, place.mouth).toFixed(1)} m`)
  if (sc.id === 'vault-summit' || sc.id === 'vault-hall') {
    const d = dist(place, vault)
    check(d > 60 && d < 80, `${sc.id}: she stands outside the Vault's 60 m reach`, `${d.toFixed(1)} m`)
    const party = Party.load(doc.party)
    check(party.pocket.six.size === 6, `${sc.id}: six creatures hold the six slots`, `${party.pocket.six.size}`)
    check(party.pocket.walking.size === 3, `${sc.id}: three walk beside her`)
  }
  if (sc.id === 'vault-summit') check('door.ready' in loadMain(JSON.parse(doc.pocket.quests).main).done && !('door.open' in loadMain(JSON.parse(doc.pocket.quests).main).done), 'vault-summit: the door is ready and still shut')
  if (sc.id === 'vault-hall') check(loadClearing(doc.clearing, zones).carried.length === 1, 'vault-hall: one seed is carried to the well')
  if (sc.id === 'zone-guardian') check(zones.some((z) => z.id === place.zone && dist(place, z.seed) < 160), 'zone-guardian: she stands within 160 m of the Guardian at its seed')
}

console.log(failures === 0 ? '\nall scenario checks passed' : `\n${failures} scenario checks FAILED`)
process.exit(failures === 0 ? 0 : 1)
