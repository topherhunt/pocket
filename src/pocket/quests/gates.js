// The quest gates (design/pocket/quests/gates.md): the world cut into regions along the trail, every door into a region sealed until that region's quest is done. Pure, derived from the world at boot, no bake; the same world gives the same plan.

import { hash32 } from '../../sim/score.js'
import { FORMS } from '../stats.js'
import { KEEPERS, PREMISES } from './gate-vocab.js'

/** Gates between the wreck and the Vault; regions are one more. */
export const GATE_COUNT = 10
const SALT = 0x6a7e
/** A figure stands this far from any guardian, so walking up to them is not a challenge (guardians.js ENGAGE_M), metres. */
const CLEAR_M = 16
/** The keeper's stand-off from the door they hold, metres. */
const KEEPER_M = [14, 40]
/** Early gates ask less: a gate's wanted `ease` runs from the first to the last across the game. */
const EASE = [1, 4]
/** Foes a staged fight may field at `level`: a lone hatchling cannot face three. */
const packAt = (level, pack) => Math.min(pack, 1 + Math.floor(level / 8))

const doorsOf = (world, e) => {
  const doors = world.walk.nodes.filter((n) => n.kind === 'door' && (n.id.startsWith(`r${e.a}:door${e.b}.`) || n.id.startsWith(`r${e.b}:door${e.a}.`)))
  if (doors.length === 0) throw new Error(`gates: edge ${e.id} has no door node`)
  return { edge: e.id, x: doors.reduce((s, d) => s + d.x, 0) / doors.length, z: doors.reduce((s, d) => s + d.z, 0) / doors.length }
}

/** room id -> region, by trail order: each region about the same number of rooms, the Vault's room in the last. */
export function regionsOf(world) {
  const rooms = world.content.rooms.filter((r) => !r.corrupt).sort((a, b) => a.level.lo - b.level.lo || a.id - b.id)
  return new Map(rooms.map((r, i) => [r.id, Math.floor((i * (GATE_COUNT + 1)) / rooms.length)]))
}

/** The rooms she can stand in with gates up to `opened` done and every guardian beaten. */
function reachWith(world, regions, opened) {
  const out = new Set([world.graph.start]), todo = [world.graph.start]
  while (todo.length > 0) {
    const from = todo.pop()
    for (const e of world.graph.edges) {
      if (e.a !== from && (e.oneWay || e.b !== from)) continue
      const to = e.a === from ? e.b : e.a
      if (!regions.has(to) || out.has(to) || Math.max(regions.get(from), regions.get(to)) > opened) continue
      out.add(to)
      todo.push(to)
    }
  }
  return out
}

/** Places a telling can name, by slot kind, each `{ room, x, z, name }`. */
function sitesOf(world, townName) {
  const { places, corruption } = world
  const town = (t) => ({ room: t.room, x: t.x, z: t.z, biome: t.biome, town: townName(t) })
  const hermit = (h) => ({ room: h.room, x: h.x, z: h.z, biome: h.biome })
  const spot = (p) => ({ room: p.room, x: p.x, z: p.z })
  const stones = [...places.ruins, ...places.labyrinths, ...places.portals].map(spot)
  const glade = world.walk.nodes.filter((n) => n.kind === 'glade').map(spot)
  return {
    town: places.towns.map(town), hermit: places.hermitages.map(hermit), cave: places.mouths.map(spot), ruin: stones, zone: corruption.zones.map((z) => ({ room: z.room, x: z.seed.x, z: z.seed.z })),
    wreck: [spot(places.wreck)], glade, hoard: [...places.labyrinths, ...places.mouths, ...places.ruins, ...places.hermitages, ...places.portals, places.wreck].map(spot),
  }
}

/** A node a figure can stand on: open ground (never a door or a lair) clear of every guardian. */
const standable = (world, n) => (n.kind === 'glade' || n.kind === 'feature') && world.places.guardians.every((g) => Math.hypot(g.x - n.x, g.z - n.z) >= CLEAR_M)

const slotKind = (slot) => (slot.startsWith('glade') ? 'glade' : slot)

const fill = (text, slots) => text.replace(/\{(\w+)\}/g, (_, k) => {
  if (slots[k] === undefined) throw new Error(`gates: no slot ${k} for "${text}"`)
  return slots[k]
})

/** The walk node of `site`'s room nearest it and clear of every guardian: where a figure stands, so it can be walked to. */
function standAt(world, site) {
  const clear = (n) => n.room === site.room && standable(world, n)
  let best = null, bd = Infinity
  for (const n of world.walk.nodes) {
    const d = Math.hypot(n.x - site.x, n.z - site.z)
    if (d < bd && clear(n)) { best = n; bd = d }
  }
  if (best === null) throw new Error(`gates: no clear walk node in room ${site.room}`)
  return best
}

/** The element a `show` step asks for: one the rooms she can reach already field in their first tier, so it never needs a far tame. */
function elementFor(world, reach, seed) {
  const biomes = new Set([...reach].map((id) => world.graph.rooms[id].biome))
  const open = [...new Set(Object.values(FORMS).filter((f) => f.tier === 'H' && biomes.has(f.biome)).flatMap((f) => f.elements))].sort()
  return open[seed % open.length]
}

/**
 * The gates in order: `{ n, level, title, tone, premise, element, keeper, doors, steps }`. A door whose rooms lie in regions i < j belongs to gate j and is sealed both ways; a door inside a region is left to its guardian.
 * Throws when a gate's keeper or a step's site cannot be reached before that gate is done: a deadlock is a bug in the plan, never a world to ship.
 */
export function planGates(world, townName = (t) => t.id) {
  const { seed, content, graph } = world
  const regions = regionsOf(world)
  const hard = new Set(content.rooms.filter((r) => r.hard).map((r) => r.id))
  const sites = sitesOf(world, townName)
  const byGate = new Map()
  for (const e of graph.edges) {
    if (!regions.has(e.a) || !regions.has(e.b) || regions.get(e.a) === regions.get(e.b)) continue
    const j = Math.max(regions.get(e.a), regions.get(e.b))
    byGate.set(j, [...(byGate.get(j) ?? []), e])
  }
  const used = new Set(), left = new Set(PREMISES.map((p) => p.id)), names = [...KEEPERS]
  const gates = []
  let lastTone = null
  for (let j = 1; j <= GATE_COUNT; j++) {
    const edges = byGate.get(j)
    if (edges === undefined) throw new Error(`gates: no door leads into region ${j}`)
    const reach = reachWith(world, regions, j - 1)
    const low = (e) => (regions.get(e.a) < regions.get(e.b) ? e.a : e.b)
    const guarded = new Set(content.guardians.map((g) => g.edge))
    const main = edges.filter((e) => reach.has(low(e)) && (!e.oneWay || e.a === low(e))).sort((a, b) => regions.get(low(b)) - regions.get(low(a)) || guarded.has(a.id) - guarded.has(b.id) || a.id - b.id)[0]
    if (main === undefined) throw new Error(`gates: gate ${j}'s doors all lie beyond rooms she can reach`)
    const door = doorsOf(world, main), room = low(main)
    const near = world.walk.nodes.filter((n) => n.room === room && standable(world, n))
    const by = (n) => Math.hypot(n.x - door.x, n.z - door.z)
    const stand = near.filter((n) => by(n) >= KEEPER_M[0] && by(n) <= KEEPER_M[1]).sort((a, b) => by(a) - by(b))[0] ?? near.filter((n) => by(n) >= KEEPER_M[0]).sort((a, b) => by(a) - by(b))[0]
    if (stand === undefined) throw new Error(`gates: no stand for gate ${j}'s keeper in room ${room}`)
    const key = hash32(seed, j, SALT)
    const level = Math.max(...[...regions].filter(([, r]) => r < j).map(([id]) => content.rooms[id].level.lo))

    // Sites nearest the region just before the door; hard rooms and sites an earlier gate used last.
    const pool = (kind) => sites[kind].filter((s) => reach.has(s.room) && !hard.has(s.room)).sort((a, b) => {
      const score = (s) => Math.abs(regions.get(s.room) - (j - 1)) + (used.has(`${kind}:${s.room}:${s.x}`) ? GATE_COUNT : 0)
      return score(a) - score(b) || hash32(key, a.x, a.z) - hash32(key, b.x, b.z)
    })
    const slotsOf = (t) => [...new Set(t.steps.map((s) => s.at).filter((a) => a !== 'keeper'))]
    const fits = (t) => slotsOf(t).every((a) => pool(slotKind(a)).length >= (a === 'hoard' ? t.steps.find((s) => s.at === a).n : a.match(/\d$/) === null ? 1 : 3))
    const want = EASE[0] + ((EASE[1] - EASE[0]) * (j - 1)) / (GATE_COUNT - 1)
    const choices = PREMISES.filter((p) => left.has(p.id) && p.tellings.some(fits)).sort((a, b) => Math.abs(a.ease - want) - Math.abs(b.ease - want) || hash32(key, a.ease, a.id.length) - hash32(key, b.ease, b.id.length) || (a.id < b.id ? -1 : 1))
    if (choices.length === 0) throw new Error(`gates: no premise fits gate ${j}`)
    const premise = choices[0]
    left.delete(premise.id)
    const open = premise.tellings.filter((t) => fits(t) && t.tone !== lastTone)
    const telling = (open.length > 0 ? open : premise.tellings.filter(fits))[key % (open.length > 0 ? open.length : premise.tellings.filter(fits).length)]
    lastTone = telling.tone

    const chosen = new Map()
    const site = (slot) => {
      if (!chosen.has(slot)) {
        const kind = slotKind(slot), s = pool(kind).find((c) => ![...chosen.values()].includes(c))
        chosen.set(slot, s)
        used.add(`${kind}:${s.room}:${s.x}`)
      }
      return chosen.get(slot)
    }
    const element = telling.steps.some((s) => s.do === 'show') ? elementFor(world, reach, key) : null
    const keeperName = names.splice((key >>> 8) % names.length, 1)[0]
    const hoard = telling.steps.find((s) => s.do === 'tokens')
    const slots = {
      keeper: keeperName, gate: `the gate of the ${graph.rooms[room].biome}`, biome: graph.rooms[room].biome, element: element === null ? 'nothing' : element, n: hoard === undefined ? 0 : hoard.n,
      town: slotsOf(telling).includes('town') ? site('town').town : 'the town',
      hermit: slotsOf(telling).includes('hermit') ? `the hermit of the ${site('hermit').biome}` : 'the hermit',
    }
    const keeper = { id: `gate:${j}`, name: keeperName, room, x: stand.x, y: stand.y, z: stand.z, biome: graph.rooms[room].biome, seed: key }
    const steps = telling.steps.map((s, k) => {
      const base = { id: k, kind: s.do === undefined ? 'talk' : s.do, who: fill(s.who, slots), say: fill(s.say, slots) }
      if (s.go !== undefined) base.go = s.go
      if (s.wait !== undefined) base.wait = fill(s.wait, slots)
      if (s.options !== undefined) base.options = s.options.map((o) => ({ ...o, reply: fill(o.reply, slots) }))
      if (s.do === 'fight') Object.assign(base, { waves: s.waves === undefined ? 1 : s.waves, pack: packAt(level, s.pack), level: level + s.over })
      if (s.at === 'keeper') return { ...base, at: [{ x: keeper.x, z: keeper.z, room, biome: keeper.biome }] }
      if (s.do === 'tokens') {
        const rooms = new Set(), picks = pool('hoard').filter((c) => !rooms.has(c.room) && rooms.add(c.room))
        const from = picks.length >= s.n ? picks : pool('hoard')
        return { ...base, take: fill(s.take, slots), at: from.slice(0, s.n).map((c) => ({ ...spotOf(world, c) })) }
      }
      return { ...base, at: [spotOf(world, site(s.at))] }
    })
    gates.push({ n: j, level, title: fill(telling.title, slots), tone: telling.tone, premise: premise.id, element, keeper, doors: edges.map((e) => doorsOf(world, e)), steps })
  }
  return { regions, gates }
}

function spotOf(world, site) {
  const n = standAt(world, site)
  return { x: n.x, z: n.z, room: n.room, biome: world.graph.rooms[n.room].biome }
}
