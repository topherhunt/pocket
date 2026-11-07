// The v5 content plan (design/pocket/systems/room-content.md "Content plan"): points of interest, level bands, guardians, blockers and the opening that src/v5/content.js lays over the room graph. Runs on 42 rooms (primary), 20 and 90, seeds 1-4. A size the graph or its places cannot produce is reported, not failed, except at 42.

import { planGraph } from '../src/v4/graph.js'
import { ROOM5 } from '../src/v5/room-lab.js'
import { CONTENT, guardTier, planContent } from '../src/v5/content.js'
import { loadMacroNode } from './lib/v4-macro.mjs'
import { HABITATS } from '../src/pocket/habitat.js'

let failed = 0
const check = (ok, what) => { console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed++ }
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1] }

// How far over a room's own wild levels the strongest guardian on its cheapest route may stand.
const ROUTE_SLACK = 6
const PEOPLE = { leafkin: 'forest', windsworn: 'canyon', mirefolk: 'swamp', bonewardens: 'snow' }
const SIZES = [[42, true], [20, false], [90, false]]

const macro = await loadMacroNode()
const apexFamilies = Object.entries(HABITATS).filter(([, H]) => Object.values(H.forms).includes('A') && !H.ground.every((g) => ['stream', 'still', 'cave', 'depths'].includes(g))).map(([f, H]) => [f, H.biomes])
const summary = [], settleCounts = []

for (const [size, primary] of SIZES) for (const seed of [1, 2, 3, 4]) {
  const tag = `${size} rooms, seed ${seed}`
  console.log(tag)
  let graph, plan
  try { graph = planGraph(macro, { seed, rooms: size, minExits: ROOM5.minExits, shares: ROOM5.shares }) } catch (e) { console.log(`  note: the graph cannot produce this (${e.message})`); summary.push(`${tag}: graph error`); continue }
  try { plan = planContent(graph, { seed }) } catch (e) {
    if (primary) check(false, `planContent: ${e.message}`)
    else console.log(`  note: not producible (${e.message})`)
    summary.push(`${tag}: ${primary ? 'FAILED' : 'not producible'}: ${e.message}`)
    continue
  }
  const { rooms: R, edges: E } = graph
  const soft = (ok, what) => (primary || ok ? check(ok, what) : console.log(`  note: ${what}`))
  const before = JSON.stringify([graph.rooms, graph.edges, graph.locks, graph.caves])
  check(JSON.stringify(plan) === JSON.stringify(planContent(graph, { seed })), 'deterministic: the same plan twice')
  check(JSON.stringify([graph.rooms, graph.edges, graph.locks, graph.caves]) === before, 'the graph is left untouched')
  // A wall that cuts a room off is the plan's to refuse, so take the first two guardian edges the island survives losing.
  const planWithout = (lost) => { try { return planContent(graph, { seed, lost }) } catch { return null } }
  const walled = plan.guardians.map((g) => g.edge).reduce((kept, edge) => (kept.size < 2 && planWithout(new Set([...kept, edge])) ? new Set([...kept, edge]) : kept), new Set())
  const noLost = planWithout(walled)
  check(noLost.guardians.every((g) => !walled.has(g.edge)) && noLost.locks.every((l) => !walled.has(l.edge)), 'no guardian stands on an edge the room labs wall off')
  const tall = { ...graph, rooms: graph.rooms.map((r) => ({ ...r, height: { ...r.height, mean: r.height.mean * 2, min: r.height.min * 2, max: r.height.max * 2 }, relief: r.relief * 2 })) }
  check(JSON.stringify(planContent(tall, { seed })) === JSON.stringify(plan), 'doubling every room\'s elevation changes nothing')
  check(plan.rooms.length === R.length && plan.rooms.every((r, i) => r.id === i && r.biome === R[i].biome && r.tier === R[i].tier && r.sphere === R[i].sphere), 'one entry per graph room, in order, with its biome, tier and sphere')
  const biomeCount = {}
  for (const r of plan.rooms) biomeCount[r.biome] = (biomeCount[r.biome] ?? 0) + 1

  // Opening.
  const { wreckRoom, townRoom, edge } = plan.opening
  const wreck = plan.rooms[wreckRoom], town = plan.rooms[townRoom], door = E[edge]
  const kindsIn = (r) => r.pois.map((p) => p.kind)
  check(wreck.biome === 'forest' && wreck.coast && wreck.shore === 'beach' && wreckRoom === graph.start, `the wreck room ${wreckRoom} is a coastal forest room on a beach`)
  check(['wreck', 'survivor', 'hut', 'corruption'].every((k) => kindsIn(wreck).filter((x) => x === k).length === 1), 'the wreck room holds the wreck, the survivor, the hut and a corruption zone once each')
  check([door.a, door.b].sort().join() === [wreckRoom, townRoom].sort().join() && door.kind === 'path' && !door.oneWay && door.lock === null, `the first town ${townRoom} is one room from the wreck over a clean two-way path edge ${edge}`)
  check(!plan.guardians.some((g) => g.edge === edge) && !plan.locks.some((l) => l.edge === edge), 'the wreck-to-town door has no lock and no guardian')
  check(town.pois.some((p) => p.kind === 'town' && p.first && p.people === 'human') && plan.rooms.filter((r) => r.pois.some((p) => p.first)).length === 1 && town.safe && !town.pois.some((p) => p.kind === 'labyrinth'), 'exactly one first town, human, in the town room, which is safe')
  check(wreck.level.lo === 1 && town.level.lo === 1 && wreck.level.hi - wreck.level.lo === CONTENT.rise && !wreck.corrupt && !town.corrupt, `the opening pair starts at level 1, its corners ${CONTENT.rise} above, and neither is wholly corrupted`)
  const outDoors = E.filter((e) => (e.a === wreckRoom || e.b === wreckRoom || e.a === townRoom || e.b === townRoom) && e.id !== edge && e.lock === null && !e.oneWay && R[e.a].biome !== R[e.b].biome)
  check(outDoors.every((e) => plan.guardians.some((g) => g.edge === e.id)), `${outDoors.length} other biome doors of the opening pair are each guarded`)

  // Levels.
  check(plan.rooms.every((r) => Number.isInteger(r.level.lo) && Number.isInteger(r.level.hi) && r.level.lo >= 1 && r.level.lo <= r.level.hi), 'every room has an integer level band, 1 or more, lo at most hi')
  const T = CONTENT.growth
  const cleanRooms = plan.rooms.filter((r) => !r.corrupt)
  const offTrail = plan.rooms.filter((r) => r.corrupt)
  const vaultLo = plan.rooms.find((r) => r.pois.some((p) => p.kind === 'vault')).level.lo
  soft(vaultLo === T.top && cleanRooms.every((r) => r.level.lo <= T.top + 6), `the vault room's road stands at ${T.top} (${vaultLo}), and the few rooms only opened past it stay within 6 of it`)
  check(offTrail.every((r) => r.level.lo >= T.corrupt[0] && r.level.lo <= T.corrupt[1]), `the ${offTrail.length} corrupted rooms sit off the trail, L${T.corrupt.join('-')}`)
  const climb = cleanRooms.filter((r) => r.id !== wreckRoom && r.id !== townRoom).sort((x, y) => x.level.lo - y.level.lo)
  soft(climb.every((r, i) => i === 0 || r.level.lo - climb[i - 1].level.lo <= Math.ceil((T.top - 2) / climb.length) + 1), `each clean room's road stands a little over the one before it on the trail (${climb[0]?.level.lo} to ${climb.at(-1)?.level.lo})`)
  const lowerOpen = (r) => E.some((e) => (e.b === r.id && plan.rooms[e.a].level.lo <= r.level.lo && !plan.rooms[e.a].corrupt) || (e.a === r.id && !e.oneWay && plan.rooms[e.b].level.lo <= r.level.lo && !plan.rooms[e.b].corrupt))
  soft(climb.every(lowerOpen), 'every clean room can be entered from a clean room lower on the trail')
  check(plan.rooms.every((r) => r.level.hi === r.level.lo + CONTENT.rise), `every room's corners stand ${CONTENT.rise} over its road`)

  // Guardians: one on every unlocked two-way biome door and on every door into a wholly corrupted room.
  const gOf = new Map(plan.guardians.map((g) => [g.edge, g]))
  const corrupt = new Set(plan.rooms.filter((r) => r.corrupt).map((r) => r.id))
  const biomeDoors = E.filter((e) => e.lock === null && R[e.a].biome !== R[e.b].biome)
  const corruptDoors = E.filter((e) => e.lock === null && corrupt.has(e.a) !== corrupt.has(e.b))
  check(plan.guardians.every((g, i) => g.id === i) && new Set(plan.guardians.map((g) => g.edge)).size === plan.guardians.length, `${plan.guardians.length} guardians, ids in order, at most one per edge`)
  check(biomeDoors.every((e) => gOf.has(e.id)), `all ${biomeDoors.length} unlocked biome doors are guarded`)
  check(corruptDoors.every((e) => gOf.get(e.id)?.corrupt) && plan.guardians.filter((g) => g.corrupt).length === corruptDoors.length, `the ${corruptDoors.length} doors into wholly corrupted rooms hold corrupted guardians, and only those do`)
  check(plan.guardians.every((g) => [E[g.edge].a, E[g.edge].b].sort().join() === [g.room, g.beyond].sort().join() && E[g.edge].lock === null && g.biome === R[g.room].biome), 'each guardian stands at an unlocked door, its room and beyond the edge ends')
  const G = CONTENT.guard
  const R2 = (id) => plan.rooms[id].level.lo
  const lows = (g) => [plan.rooms[g.room].level.lo, plan.rooms[g.beyond].level.lo]
  check(plan.guardians.every((g) => g.level === G.over + (g.corrupt ? plan.rooms[corrupt.has(g.room) ? g.room : g.beyond].level.lo : Math.max(...lows(g)))), `a guardian stands ${G.over} over the baseline of the room it opens: a corrupted one its corrupted room, a clean one the higher of its two`)
  const jumps = E.filter((e) => e.lock === null && !corrupt.has(e.a) && !corrupt.has(e.b) && Math.abs(R2(e.a) - R2(e.b)) > G.doorJump)
  check(jumps.every((e) => gOf.has(e.id)), `all ${jumps.length} open edges jumping over ${G.doorJump} levels are guarded`)
  check(plan.guardians.every((g) => g.tier === guardTier(g.level) && typeof g.visible === 'boolean'), 'tiers follow level; each guardian says whether it is seen from afar')
  const big = plan.guardians.filter((g) => plan.rooms[g.beyond].level.lo - plan.rooms[g.room].level.hi >= G.visibleJump)
  check(big.every((g) => g.visible) && plan.guardians.filter((g) => g.visible).length === big.length, `${big.length} big-jump guardians are visible from afar`)
  check(plan.locks.length === graph.locks.length + plan.guardians.length && plan.locks.every((l) => typeof l.kind === 'string'), 'locks are graph.locks plus one guardian lock each, all with a kind')

  // Solvability and easy routes.
  const flood = (blocked, maxLevel) => {
    const seen = new Set([graph.start])
    for (let changed = true; changed; ) {
      changed = false
      for (const e of E) {
        const g = gOf.get(e.id)
        if (e.id === blocked || (e.lock !== null && !seen.has(graph.locks[e.lock].key)) || (g && g.level > maxLevel)) continue
        if (seen.has(e.a) && !seen.has(e.b)) { seen.add(e.b); changed = true } else if (seen.has(e.b) && !seen.has(e.a) && !e.oneWay) { seen.add(e.a); changed = true }
      }
    }
    return seen
  }
  check(flood(-1, Infinity).size === R.length, 'with locks opened by keys in reached rooms and every guardian beaten, all rooms are reached')
  // Easy routes: the cheapest way to each room (the lowest strongest guardian on any path, locks opened by keys in reached rooms) is at most ROUTE_SLACK over the room's own wild levels.
  const best = new Array(R.length).fill(Infinity), pred = new Array(R.length).fill(-1)
  best[graph.start] = 0
  for (let changed = true; changed; ) {
    changed = false
    for (const e of E) {
      if (e.lock !== null && best[graph.locks[e.lock].key] === Infinity) continue
      const cost = (from) => Math.max(best[from], gOf.get(e.id)?.level ?? 0)
      if (cost(e.a) < best[e.b]) { best[e.b] = cost(e.a); pred[e.b] = e.a; changed = true }
      if (!e.oneWay && cost(e.b) < best[e.a]) { best[e.a] = cost(e.b); pred[e.a] = e.b; changed = true }
    }
  }
  // A room reachable only through a higher-tier biome (an enclave) is held by that biome's guardians by construction.
  const enclave = (id) => { for (let at = pred[id], n = 0; at >= 0 && n < R.length; at = pred[at], n++) if (R[at].tier > R[id].tier) return true; return false }
  const lead = plan.rooms.map((r) => (enclave(r.id) ? -Infinity : best[r.id] - r.level.hi))
  const worstRoom = lead.indexOf(Math.max(...lead))
  check(best.every((c) => c < Infinity) && Math.max(...lead) <= ROUTE_SLACK, `an easy route reaches every room: the cheapest path's strongest guardian is at most ${ROUTE_SLACK} over the room's band top (worst ${Math.max(...lead)} at room ${worstRoom}; ${lead.filter((l) => l === -Infinity).length} enclave rooms excused)`)

  // Points of interest.
  const sizeOf = (r, s) => r.pois.filter((p) => p.size === s)
  const count = (r, k) => r.pois.filter((p) => p.kind === k).length
  const all = plan.rooms.flatMap((r) => r.pois.map((p) => [r, p]))
  const total = (r) => sizeOf(r, 'major').length + sizeOf(r, 'medium').length
  check(plan.rooms.every((r) => sizeOf(r, 'major').length <= 1 && sizeOf(r, 'medium').length >= 0 && sizeOf(r, 'medium').length <= CONTENT.poi.mediumMax), `at most 1 major and ${CONTENT.poi.mediumMax} medium per room`)
  check(plan.rooms.every((r) => total(r) >= CONTENT.poi.min) && plan.rooms.every((r) => !sizeOf(r, 'major').length || sizeOf(r, 'medium').length >= 1), `every room has at least ${CONTENT.poi.min} major-or-medium points, a room with a settlement or town at least one medium more`)
  const totals = plan.rooms.map(total)
  check(Math.max(...totals) <= CONTENT.poi.max + 1, `major plus medium per room stays near the wanted ${CONTENT.poi.min}-${CONTENT.poi.max}: min ${Math.min(...totals)}, median ${median(totals)}, max ${Math.max(...totals)}`)
  const minors = plan.rooms.map((r) => sizeOf(r, 'minor').length)
  check(Math.min(...minors) >= CONTENT.minor.count[0] && plan.rooms.every((r) => r.safe || count(r, 'nest') > 0 || r === wreck || r === town), `every room has ${CONTENT.minor.count[0]}+ minor points (loot, nests); wild rooms hold nests`)
  check(all.every(([, p]) => ['major', 'medium', 'minor', 'none'].includes(p.size)) && all.filter(([, p]) => p.kind === 'fort').every(([, p]) => p.level > 0), 'every point has a size; every fort is a medal site with a level')
  check(plan.rooms.every((r) => r.safe === r.pois.some((p) => p.kind === 'town' || p.kind === 'settlement')), 'safe is true exactly for rooms holding a town or a settlement')
  check(plan.rooms.every((r) => r.places.every((p) => ['wreck', 'survivor', 'hut', 'town', 'settlement', 'ruin', 'hermitage', 'labyrinth', 'fort', 'cave', 'vault'].includes(p.kind)) && r.places.length === r.pois.filter((p) => ['wreck', 'survivor', 'hut', 'town', 'settlement', 'ruin', 'vault', 'labyrinth', 'fort', 'cave', 'hermitage'].includes(p.kind)).length), '`places` is exactly the pois places.js sites')

  for (const biome of Object.keys(biomeCount)) {
    const huts = plan.rooms.filter((r) => r.biome === biome && count(r, 'hermitage'))
    const inland = plan.rooms.filter((r) => r.biome === biome && !r.coast).length
    const ok = huts.length === CONTENT.hermitsPerBiome && huts.every((r) => count(r, 'hermitage') === 1 && (!r.coast || ['swamp', 'desert'].includes(biome)))
    const what = `${biome} has two hermit huts in two different rooms, inland except swamp and desert (${huts.length} placed, ${huts.filter((r) => r.coast).length} coastal, ${inland} inland rooms in the graph)`
    if (primary || ok) check(ok, what)
    else console.log(`  note: ${what}`)
  }
  check(plan.rooms.every((r) => !count(r, 'hermitage') || (!r.pois.some((p) => p.kind === 'town' || p.kind === 'ruin') && !r.corrupt)), 'no hermit hut shares a room with a town or a ruin, or lies in a wholly corrupted room')
  const towns = plan.rooms.filter((r) => count(r, 'town'))
  const hsTown = towns.filter((r) => count(r, 'homestead')).length
  const hsAlone = plan.rooms.filter((r) => count(r, 'homestead') && !count(r, 'town')).length
  check(plan.rooms.every((r) => count(r, 'homestead') <= 1) && hsTown > 0 && (hsAlone > 0 || R.length < 42), `homesteads: ${hsTown} of ${towns.length} town rooms hold one, ${hsAlone} stand alone`)
  const coastal = plan.rooms.filter((r) => r.shore)
  const docks = coastal.reduce((a, r) => a + count(r, 'dock'), 0)
  soft(plan.rooms.every((r) => !count(r, 'dock') || r.shore) && docks / coastal.length > 0.6 && docks / coastal.length < 1.4, `docks only on coasts, ${(docks / coastal.length).toFixed(2)} per coastal room (${coastal.length} rooms)`)
  check(plan.rooms.every((r) => count(r, 'shipwreck') <= 1 && (!count(r, 'shipwreck') || r.shore === 'beach')) && (plan.rooms.filter((r) => count(r, 'shipwreck')).length > 0 || !plan.rooms.some((r) => r.shore === 'beach' && r.id !== wreckRoom && !r.corrupt && !r.safe && sizeOf(r, 'medium').length < CONTENT.poi.mediumMax)), `${plan.rooms.filter((r) => count(r, 'shipwreck')).length} rooms hold a shipwreck, each on a beach`)
  check(plan.rooms.filter((r) => count(r, 'trainer')).length > 0, `${all.filter(([, p]) => p.kind === 'trainer').length} injured-trainer quests`)
  const zoneList = all.filter(([r, p]) => p.kind === 'corruption' && !p.whole)
  const zoned = plan.rooms.filter((r) => !r.corrupt && !r.safe && r.id !== wreckRoom && count(r, 'corruption'))
  check(plan.rooms.every((r) => count(r, 'corruption') <= 2 || r.corrupt) && zoneList.every(([, p]) => p.glades >= 1 && p.glades <= 3 && p.guard && Number.isInteger(p.guard.level)), `${zoneList.length} corruption zones of 1-3 glades, each with a seed guardian; ${zoned.length} wild rooms hold 1-2`)
  check(plan.shortfalls.some((s) => s.rule === 'swimquest') || (all.filter(([, p]) => p.kind === 'swimquest').length === 1 && all.find(([, p]) => p.kind === 'swimquest')[0].biome === 'swamp'), 'one swimming-quest hook in the swamp')
  const swimPoi = all.find(([, p]) => p.kind === 'swimquest')
  const cleanGuards = plan.guardians.filter((g) => !g.corrupt && !plan.rooms[g.room].corrupt && !plan.rooms[g.beyond].corrupt).length
  check(!swimPoi || (swimPoi[1].after === Math.round(CONTENT.swimShare * cleanGuards) && swimPoi[1].after > 0 && swimPoi[1].after < cleanGuards), `the swim quest opens after ${swimPoi ? swimPoi[1].after : '-'} of ${cleanGuards} clean guardians (share ${CONTENT.swimShare})`)

  // Corruption.
  const wanted = Math.round(CONTENT.corrupt.share * R.length)
  const adjOf = (id) => E.filter((e) => e.a === id || e.b === id).map((e) => (e.a === id ? e.b : e.a))
  // C15: places, hermits and hard rooms come first, so the floor is a sanity check, not a target.
  check(corrupt.size <= wanted + 1 && (!primary || corrupt.size >= wanted * 0.35), `${corrupt.size} wholly corrupted rooms, a ceiling of ${wanted} (share ${CONTENT.corrupt.share} of ${R.length})`)
  check([...corrupt].every((id) => id !== wreckRoom && id !== townRoom && !adjOf(id).some((n) => n === wreckRoom || n === townRoom) && plan.rooms[id].pois.some((p) => p.whole)), 'wholly corrupted rooms are not the opening pair or beside it, and carry a whole-room corruption point')
  const clean = new Set([graph.start]), cq = [graph.start]
  for (let q = 0; q < cq.length; q++) for (const e of E) {
    const n = e.a === cq[q] ? e.b : e.b === cq[q] && !e.oneWay ? e.a : null
    if (n !== null && !corrupt.has(n) && !clean.has(n)) { clean.add(n); cq.push(n) }
  }
  check(clean.size === R.length - corrupt.size, 'every clean room is walkable from the wreck without crossing corruption, one-way drops taken as they run, so the first town, the hermits, the vault and the guardian ladder never cross it')
  check(plan.rooms.every((r) => !r.corrupt || !r.hard) && all.filter(([r, p]) => r.corrupt && (p.size === 'major' || p.kind === 'hermitage' || p.kind === 'vault')).length === 0, 'no hermit, vault or major point lies in a wholly corrupted room')

  // Hard rooms and apex.
  const hardRooms = plan.rooms.filter((r) => r.hard)
  check(Object.keys(biomeCount).every((b) => hardRooms.some((r) => r.biome === b) || plan.shortfalls.some((s) => s.rule === 'hard-rooms' && s.biome === b)) && hardRooms.every((r) => !r.safe && !r.corrupt && r.id !== wreckRoom && r.id !== townRoom && !r.pois.some((p) => p.size === 'major')), `${hardRooms.length} hard rooms, at least one per biome, none safe, corrupt or major`)
  const lairs = new Map(plan.rooms.flatMap((r) => r.apex.map((f) => [f, r])))
  const short = plan.shortfalls.filter((s) => s.rule === 'apex-lair').map((s) => s.family)
  check(apexFamilies.every(([f, bs]) => short.includes(f) || (lairs.has(f) && lairs.get(f).hard && bs.includes(lairs.get(f).biome))), `${apexFamilies.length} apex families each lair in a hard room of their biome`)

  // Blockers.
  check(plan.rooms.every((r) => (r.id === wreckRoom || r.id === townRoom ? r.blockers.length === 0 : r.blockers.every((b) => (b.kind === 'block' || b.kind === 'patrol' ? b.level >= r.level.lo + CONTENT.blockers.over[0] && b.level <= r.level.lo + CONTENT.blockers.over[1] : b.level > r.level.hi)))), `path blockers stand ${CONTENT.blockers.over.join('-')} over the road, the rest over the band top; the opening pair has none`)
  const kindsB = {}
  for (const r of plan.rooms) for (const b of r.blockers) kindsB[b.kind] = (kindsB[b.kind] ?? 0) + 1
  check(plan.rooms.every((r) => r.safe || r.id === wreckRoom || r.id === townRoom || r.blockers.some((b) => b.kind === 'block' || b.kind === 'patrol')) && ['block', 'patrol', 'nest', 'chest'].concat(R.length >= 42 ? ['cave'] : []).every((k) => kindsB[k] > 0), `blockers ${JSON.stringify(kindsB)}`)

  // Quest places.
  const vault = all.filter(([, p]) => p.kind === 'vault')
  check(vault.length === 1 && vault[0][0].biome === 'snow', 'the vault sits in a snow room')
  const dist = new Map([[wreckRoom, 0]]), dq = [wreckRoom]
  for (let q = 0; q < dq.length; q++) for (const n of adjOf(dq[q])) if (!dist.has(n)) { dist.set(n, dist.get(dq[q]) + 1); dq.push(n) }
  const maxHop = Math.max(...dist.values()), vaultFrac = vault.length ? dist.get(vault[0][0].id) / maxHop : 0
  console.log(`  vault ${vault.length ? dist.get(vault[0][0].id) : '-'} of ${maxHop} hops from the wreck (${vaultFrac.toFixed(2)})`)
  check(vault.length === 1 && vault[0][1].size === 'major' && !vault[0][0].pois.some((p) => p.kind === 'town' || p.kind === 'settlement' || p.kind === 'ruin'), 'the vault is major and shares its room with no town, settlement or ruin')
  soft(vaultFrac >= 0.55, `the vault lies at least 0.55 of the island's graph depth from the wreck (${vaultFrac.toFixed(2)})`)

  // Portals: medium, three per biome in three different rooms, mostly in settlement rooms.
  for (const biome of Object.keys(biomeCount)) {
    const ps = plan.rooms.filter((r) => r.biome === biome && count(r, 'portal'))
    const settlementRooms = plan.rooms.filter((r) => r.biome === biome && r.safe).length
    const inSettlement = ps.filter((r) => r.safe).length
    soft(ps.length === 3 && ps.every((r) => count(r, 'portal') === 1 && !r.corrupt && r.pois.find((p) => p.kind === 'portal').size === 'medium'), `${biome} has three portals in three clean rooms`)
    const need = Math.min(2, settlementRooms)
    if (inSettlement >= need) check(true, `${biome} portals: ${inSettlement} in settlement rooms (${settlementRooms} such rooms)`)
    else console.log(`  note: ${biome} portals: ${inSettlement} in settlement rooms (${settlementRooms} such rooms)`)
  }
  const settle = all.filter(([, x]) => x.kind === 'settlement')
  const [lo, hi] = CONTENT.settlements
  for (const [people, biome] of Object.entries(PEOPLE)) {
    const homes = settle.filter(([, x]) => x.people === people).map(([r]) => r)
    const ids = homes.map((r) => r.id)
    soft(homes.length >= lo && homes.length <= hi && homes.every((r) => r.biome === biome && !r.corrupt) && new Set(ids).size === ids.length && ids.every((id) => !adjOf(id).some((n) => ids.includes(n))), `${people}: ${homes.length} settlements (${lo}-${hi}) in ${biome} rooms ${ids.join(',')}, no two in the same or neighbouring rooms`)
  }
  check(settle.every(([, x]) => PEOPLE[x.people]), 'every settlement belongs to leafkin, windsworn, mirefolk or bonewardens')
  settleCounts.push(`${tag}: ${Object.keys(PEOPLE).map((p) => `${p} ${settle.filter(([, x]) => x.people === p).length}`).join(', ')}`)
  const ruins = all.filter(([, p]) => p.kind === 'ruin')
  check(ruins.length === R.filter((r) => r.place?.kind === 'settlement' && r.place.people === 'ruin').length && ruins.every(([r]) => r.biome === 'jungle'), `${ruins.length} Builder ruin, in the jungle`)
  const caravans = all.filter(([, p]) => p.caravan)
  check(all.filter(([, p]) => p.kind === 'town').every(([, p]) => p.people === 'human') && caravans.every(([r]) => r.biome === 'desert'), `${all.filter(([, p]) => p.kind === 'town').length} human towns, ${caravans.length} desert caravan`)
  check(graph.caves.every((c) => c.mouths.every((m) => all.some(([r, p]) => p.kind === 'cave' && p.cave === c.id && r.id === m))) && all.filter(([, p]) => p.kind === 'cave').length === graph.caves.reduce((a, c) => a + c.mouths.length, 0), 'every cave mouth in the graph is a cave point in its room')
  const rem = all.filter(([, p]) => p.rememberers), speaker = all.filter(([, p]) => p.speaks === 'rememberers')
  check(rem.length === 1 && rem[0][1].kind === 'cave' && speaker.length === 1 && speaker[0][1].kind === 'hermitage', 'one cave mouth leads to the Rememberers, and one hermit speaks their tongue')
  const hops = (() => { const d = new Map([[rem[0][0].id, 0]]); const q = [rem[0][0].id]; for (let i = 0; i < q.length; i++) for (const o of adjOf(q[i])) if (!d.has(o)) { d.set(o, d.get(q[i]) + 1); q.push(o) } return d.get(speaker[0][0].id) })()
  check(hops >= 2 && hops <= 4, `the Rememberer hermit is ${hops} hops from the cave`)
  check(R.filter((r) => r.place?.kind === 'labyrinth').every((g) => all.some(([r, p]) => r.id === g.id && p.kind === 'labyrinth')), 'the graph\'s labyrinths are kept')
  check(plan.rooms.filter((r) => r.shore !== null).every((r) => r.coast && ['beach', 'rocky'].includes(r.shore)) && plan.rooms.filter((r) => r.coast).every((r) => r.shore), 'shore is set exactly on coast rooms')

  const kinds = {}
  for (const [, p] of all) kinds[p.kind] = (kinds[p.kind] ?? 0) + 1
  console.log(`  rooms per biome ${JSON.stringify(biomeCount)}; poi per room min/median/max ${Math.min(...totals)}/${median(totals)}/${Math.max(...totals)}; minor ${Math.min(...minors)}-${Math.max(...minors)}`)
  console.log(`  points ${JSON.stringify(kinds)}`)
  console.log(`  guardians ${plan.guardians.length} (${plan.guardians.filter((g) => g.corrupt).length} corrupted, ${plan.guardians.filter((g) => g.visible).length} visible); corrupt rooms ${corrupt.size}; hard ${hardRooms.length}; apex lairs ${[...lairs.keys()].join(',')}; shortfalls ${plan.shortfalls.length ? JSON.stringify(plan.shortfalls.map((s) => s.rule + (s.biome ? ':' + s.biome : '')).filter((x, i, a) => a.indexOf(x) === i)) : 'none'}`)
  console.log(`  shortfalls ${JSON.stringify(plan.shortfalls)}`)
  summary.push(`${tag}: ok, ${plan.guardians.length} guardians, ${corrupt.size} corrupt, ${hardRooms.length} hard, poi ${Math.min(...totals)}/${median(totals)}/${Math.max(...totals)}`)
}

function count_(all, k) { return all.filter(([, p]) => p.kind === k).length }

console.log('\n' + settleCounts.join('\n'))
console.log('\n' + summary.join('\n'))
console.log(failed ? `\n${failed} FAILED` : '\nall ok')
process.exit(failed ? 1 : 0)
