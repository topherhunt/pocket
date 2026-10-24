// Debug scenarios (design/pocket/systems/debug-scenarios.md): bookmarked game moments the debug panel jumps to. A scenario is data -- an id, a label, the hour, a `place` resolver that finds its spot in the baked world, and a `state` builder for the party, purse, quests and Vault clearing. Three-free, so scripts/check-scenarios.mjs runs every resolver and builder in node.
//
// `ctx` is the world as the resolvers read it: { seed, half (the world's half-extent), spawn, height(x, z), site(x, z) (spawn.js siteQuery), bodies (roster.json forms), towns, hermitages, labyrinths: { sites, mazeOf(site) }, mouths, zones, zoneAt(x, z) -> { zone, depth } | null, vault }.
// A place is { x, z, fx, fz } (feet, and the unit direction she faces), plus `y` once resolved.

import { Party, apexBiome, starterForm } from '../fight/party.js'
import { createMain, record, save as saveMain } from '../../pocket/quests/main.js'
import { createClearing, defeatGuardian, save as saveClearing, takeSeed } from '../../pocket/clearing.js'
import { FORMS, levelScale } from '../../pocket/stats.js'
import { SPAWN, cellGroup } from '../../pocket/spawn.js'
import { reactionOf } from '../../pocket/habitat.js'
import { leashOf } from '../../pocket/wild-world.js'

const TAU = 2 * Math.PI
// Every scenario's clock is day DAY at its hour, so the wild roster rolls the same each jump.
const DAY = 2
export const elapsedOf = (sc) => DAY * 24 + sc.hour

const fail = (id, why) => { throw new Error(`scenario ${id}: ${why}`) }
const face = (fromX, fromZ, toX, toZ) => { const d = Math.hypot(toX - fromX, toZ - fromZ); return { fx: (toX - fromX) / d, fz: (toZ - fromZ) / d } }
const near = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)

// Dry, gentle, off the coast and outside every corruption zone.
const standable = (ctx, x, z) => {
  const s = ctx.site(x, z)
  return s.dry === 1 && s.slope < 0.35 && s.coastM > 40 && ctx.zoneAt(x, z) === null
}

// The first of `list` by distance from the opening cove that has a standable place, as { item, at }.
const nearestSpawn = (ctx, id, list, spot) => {
  for (const item of [...list].sort((a, b) => near(a, ctx.spawn) - near(b, ctx.spawn))) {
    const at = spot(item)
    if (at !== null) return { item, at }
  }
  return fail(id, 'no candidate has a standable place')
}

// A ring of `n` bearings round (x, z) at `r` metres: the first whose point passes `ok`, as [x, z, bearing], else null.
const ringPoint = (x, z, r, n, ok) => {
  for (let k = 0; k < n; k++) {
    const a = (k * TAU) / n, px = x + r * Math.cos(a), pz = z + r * Math.sin(a)
    if (ok(px, pz, a)) return [px, pz, a]
  }
  return null
}

// True when no terrain between her eye at (x, z) and the point (tx, tz) at height `aim` rises into the sight line; `stop` metres short of the target are left unchecked.
const sees = (ctx, x, z, tx, tz, aim, stop = 0) => {
  const eye = ctx.height(x, z) + 1.7, reach = (Math.hypot(tx - x, tz - z) - stop) / Math.hypot(tx - x, tz - z)
  for (let t = 1; t < 20; t++) {
    const u = (t / 20) * reach
    if (ctx.height(x + (tx - x) * u, z + (tz - z) * u) > eye + (aim - eye) * u - 0.5) return false
  }
  return true
}

// --- wild spots ----------------------------------------------------------------------------------------------------

const SPOT_RINGS = 60
const ZONE_CLEAR_M = 250

// The cell's lead creature if the same group stands at every hour of `hours` ({ day, hour }), active and in `regime`.
const steady = (ctx, i, j, hours, regime) => {
  const first = cellGroup(ctx.seed, ctx.site, i, j, hours[0])
  if (first === null) return null
  const lead = first.members[0]
  for (const t of hours) {
    const g = cellGroup(ctx.seed, ctx.site, i, j, t)
    if (g === null || !g.active || g.regime !== regime || g.members[0].form !== lead.form || g.x !== first.x || g.z !== first.z) return null
  }
  return { g: first, lead }
}

/**
 * A group's lead `dist` metres ahead of a standing place: the first cell outward from the cove whose lead holds through
 * `hours` consecutive in-world hours from `from` as a `regime` creature of one of `reactions` in `biome` (cover at least
 * `cover`), with a leash of at most `leash` m so it stays within `dist` +- leash, and a standable, wooded-enough place to
 * stand. Returns { x, z, fx, fz, lead }.
 */
function wildSpot(ctx, id, { from, hours, regime, reactions, biome, cover, dist, leash }) {
  const times = Array.from({ length: hours }, (_, k) => { const e = from + k; return { day: Math.floor(e / 24), hour: e - Math.floor(e / 24) * 24 } })
  const C = SPAWN.cell, i0 = Math.floor(ctx.spawn.x / C), j0 = Math.floor(ctx.spawn.z / C)
  for (let r = 0; r <= SPOT_RINGS; r++) {
    for (let j = j0 - r; j <= j0 + r; j++) for (let i = i0 - r; i <= i0 + r; i++) {
      if (Math.max(Math.abs(i - i0), Math.abs(j - j0)) !== r) continue
      if (Math.max(Math.abs(i + 0.5), Math.abs(j + 0.5)) * C > ctx.half - SPAWN.cell * 4) continue
      const found = steady(ctx, i, j, times, regime)
      if (found === null) continue
      const { g, lead } = found
      if (!reactions.includes(reactionOf(g.family, lead.form))) continue
      const body = ctx.bodies[lead.form.toLowerCase()]
      if (body === undefined || leashOf(body.sizeM * levelScale(lead.level)) > leash) continue
      const s = ctx.site(lead.x, lead.z)
      if (s.biome !== biome || s.cover < cover || s.dry !== 1 || s.ring || s.townM < 250 || s.coastM < 100) continue
      if (ctx.zones.some((z) => near(z.seed, lead) < ZONE_CLEAR_M)) continue
      const stand = ringPoint(lead.x, lead.z, dist, 8, (x, z) => {
        const p = ctx.site(x, z), m = ctx.site((x + lead.x) / 2, (z + lead.z) / 2)
        return standable(ctx, x, z) && p.biome === biome && p.cover >= cover * 0.6 && m.dry === 1 && m.slope < 0.6 && sees(ctx, x, z, lead.x, lead.z, ctx.height(lead.x, lead.z) + 1.5)
      })
      if (stand === null) continue
      return { x: stand[0], z: stand[1], ...face(stand[0], stand[1], lead.x, lead.z), lead, reaction: reactionOf(g.family, lead.form) }
    }
  }
  return fail(id, `no ${regime} ${reactions.join('/')} creature in ${biome} within ${SPOT_RINGS} cells of the cove`)
}

// --- places --------------------------------------------------------------------------------------------------------

// The labyrinth's gate: between its torches, with the outward unit that world-plan.js's trail leaves by.
const labyrinthGate = (ctx, site) => {
  const { torches: [[ax, az], [bx, bz]], mouth } = ctx.labyrinths.mazeOf(site)
  const x = (ax + bx) / 2, z = (az + bz) / 2, d = Math.hypot(mouth[0] - x, mouth[1] - z)
  return { x, z, nx: (mouth[0] - x) / d, nz: (mouth[1] - z) / d, mouth }
}

const placeLabyrinth = (ctx) => {
  const { item: site, at } = nearestSpawn(ctx, 'labyrinth-door', ctx.labyrinths.sites.map((s) => ({ ...s, x: s.cx, z: s.cz, site: s })), (s) => {
    const g = labyrinthGate(ctx, s.site)
    const x = g.mouth[0] + g.nx * 10, z = g.mouth[1] + g.nz * 10
    return standable(ctx, x, z) ? { x, z, ...face(x, z, g.x, g.z), gate: g } : null
  })
  return { ...at, site: site.site, gate: at.gate }
}

const placeCave = (ctx) => {
  const { at } = nearestSpawn(ctx, 'cave-mouth', ctx.mouths, (m) => {
    const x = m.x + m.nx * 10, z = m.z + m.nz * 10
    return standable(ctx, x, z) ? { x, z, fx: -m.nx, fz: -m.nz, mouth: m } : null
  })
  return at
}

// Outside the Vault's 60 m reach with its plinth rim in sight.
const VAULT_R = 22 // layers/settlements.js VAULT.r
const placeSummit = (ctx) => {
  const v = ctx.vault
  let best = null
  for (let r = 64; r <= 120; r += 4) for (let k = 0; k < 24; k++) {
    const a = (k * TAU) / 24, x = v.x + r * Math.cos(a), z = v.z + r * Math.sin(a)
    if (!standable(ctx, x, z) || !sees(ctx, x, z, v.x, v.z, v.y + 1, VAULT_R + 2)) continue
    const rise = Math.abs(ctx.height(x, z) - v.y)
    if (best === null || r < best.r || (r === best.r && rise < best.rise)) best = { x, z, r, rise }
  }
  if (best === null) fail('vault-summit', 'no standable place 64-120 m from the Vault with its plinth in view')
  return { x: best.x, z: best.z, ...face(best.x, best.z, v.x, v.z) }
}

// The square of the town nearest the cove, from the first road out of it.
const placeTown = (ctx) => {
  const t = [...ctx.towns].sort((a, b) => near(a, ctx.spawn) - near(b, ctx.spawn))[0]
  const road = t.roads.find((pts) => pts.some(([x, , z]) => Math.hypot(x - t.x, z - t.z) >= 14))
  if (road === undefined) fail('town-dusk', `${t.id} has no road reaching 14 m from its square`)
  const [x, , z] = road.find(([px, , pz]) => Math.hypot(px - t.x, pz - t.z) >= 14)
  return { x, z, ...face(x, z, t.x, t.z), town: t.id }
}

// Inside the zone, the nearest ring (50 m out, then 10 m steps) from which the seed's Guardian is in sight, facing it.
const ZONE_STAND_M = [50, 130]
const placeZone = (ctx, biome) => {
  const zones = ctx.zones.filter((z) => z.biome === biome)
  if (zones.length === 0) fail('zone-guardian', `no ${biome} zone`)
  for (const z of [...zones].sort((a, b) => near(a.seed, ctx.spawn) - near(b.seed, ctx.spawn))) {
    for (let r = ZONE_STAND_M[0]; r <= ZONE_STAND_M[1]; r += 10) {
      const p = ringPoint(z.seed.x, z.seed.z, r, 24, (x, zz) => {
        const s = ctx.site(x, zz), h = ctx.zoneAt(x, zz)
        return s.dry === 1 && s.slope < 0.35 && h !== null && ctx.zones[h.zone].id === z.id && sees(ctx, x, zz, z.seed.x, z.seed.z, ctx.height(z.seed.x, z.seed.z) + 3)
      })
      if (p !== null) return { x: p[0], z: p[1], ...face(p[0], p[1], z.seed.x, z.seed.z), zone: z.id }
    }
  }
  return fail('zone-guardian', `no ${biome} zone has dry ground ${ZONE_STAND_M[0]}-${ZONE_STAND_M[1]} m from its seed inside it with the seed in sight`)
}

const placeHermit = (ctx, biome) => {
  const { at } = nearestSpawn(ctx, 'hermit-hut', ctx.hermitages.filter((h) => h.biome === biome), (h) => {
    const p = ringPoint(h.x, h.z, 16, 12, (x, z) => standable(ctx, x, z))
    return p === null ? null : { x: p[0], z: p[1], ...face(p[0], p[1], h.x, h.z), hermit: h.id }
  })
  return at
}

// --- state ---------------------------------------------------------------------------------------------------------

const formOf = (id, biome, tier) => {
  const f = Object.values(FORMS).filter((o) => o.biome === biome && o.tier === tier).sort((a, b) => a.stage - b.stage || (a.form < b.form ? -1 : 1))[0]
  return f === undefined ? fail(id, `no ${tier} form in ${biome}`) : f.form
}

// The apex forms, one per surface biome, by biome name.
const apexOf = (id) => {
  const out = {}
  for (const f of Object.values(FORMS)) if (apexBiome(f) !== null && !(f.biome in out)) out[f.biome] = f.form
  for (const b of ['forest', 'swamp', 'jungle', 'desert', 'canyon', 'snow']) if (!(b in out)) fail(id, `no apex form in ${b}`)
  return out
}

/** A Party of `members` ([form, level, respect, starter?]) in `slots` slots; the first three of the six walk beside her. */
const partyOf = (members, slots) => {
  const p = new Party()
  p.syncSlots(slots)
  for (const [form, level, respect, starter = false] of members) p.add(form, level, respect, null, starter)
  return p.save()
}

const BIOMES = ['forest', 'swamp', 'jungle', 'desert', 'canyon', 'snow']

// Events as quests/main.js folds them, in the order a journey meets them.
const OPENING = [
  { type: 'woke' }, { type: 'survivor-met' }, { type: 'pocket-answered', choice: 'come' }, { type: 'pocket-opened' },
  { type: 'beast-resolved', how: 'fight' }, { type: 'village-reached' },
]
const FRIEND = (people) => [
  { type: 'people-met', people }, { type: 'language-gap', people }, { type: 'phrasebook-found', people, tier: 'basic' },
  { type: 'befriended', people }, { type: 'standing', people, value: 50 }, { type: 'leader-met', people },
]
// Every beat up to the Vault's door being ready: the six apexes tamed, and the roads to them walked.
const DOOR_READY = [
  ...OPENING,
  { type: 'letter-given' }, { type: 'leader-met', people: 'humans' }, { type: 'people-met', people: 'mirefolk' },
  ...FRIEND('windsworn'), { type: 'crisis-solved', people: 'windsworn' },
  ...FRIEND('bonewardens'),
  ...['bonewardens', 'humans', 'windsworn', 'mirefolk'].map((people) => ({ type: 'piece', people, tier: 'basic' })),
  { type: 'testimony' },
  ...BIOMES.map((biome) => ({ type: 'apex-tamed', biome })),
]

/** The main line after `events`, each stamped a minute apart. */
export function mainOf(events) {
  let m = createMain()
  events.forEach((e, minute) => { m = record(m, { minute, ...e }).main })
  return saveMain(m)
}

const stateOf = ({ party, coins, items, events, clearing = null }) => ({ party, coins, items, main: mainOf(events), clearing: saveClearing(clearing ?? createClearing()) })

const clearingOf = (ctx, id, zoneId, { carry }) => {
  const c = createClearing()
  defeatGuardian(c, ctx.zones, zoneId)
  if (carry) takeSeed(c, ctx.zones, zoneId)
  return c
}

const nearestZone = (ctx, biome) => [...ctx.zones].filter((z) => z.biome === biome).sort((a, b) => near(a.seed, ctx.spawn) - near(b.seed, ctx.spawn))[0]

const early = (ctx, id, extra = {}) => {
  const starter = starterForm(ctx.seed)
  return stateOf({
    party: partyOf([[starter, 12, 40, true], [formOf(id, 'forest', 'C'), 12, 30], [formOf(id, 'swamp', 'H'), 10, 30]], 4),
    coins: 80, items: { food: 3, potion: 2, 'sealed-pocket': 3 }, events: OPENING, ...extra,
  })
}

// --- the scenarios -------------------------------------------------------------------------------------------------

export const SCENARIOS = [
  {
    id: 'forest-fight', label: 'forest fight', hour: 10, wild: true,
    place: (ctx) => wildSpot(ctx, 'forest-fight', { from: elapsedOf({ hour: 10 }), hours: 4, regime: 'day', reactions: ['defend'], biome: 'forest', cover: 0.3, dist: 27, leash: 7 }),
    state: (ctx) => early(ctx, 'forest-fight'),
  },
  {
    id: 'labyrinth-door', label: 'labyrinth door', hour: 14,
    place: placeLabyrinth,
    state: (ctx) => early(ctx, 'labyrinth-door', { items: { food: 3, rope: 2, 'lantern-oil': 2, potion: 3, 'sealed-pocket': 3 } }),
  },
  {
    id: 'vault-summit', label: 'vault summit', hour: 12,
    place: placeSummit,
    state: (ctx) => {
      const apex = apexOf('vault-summit')
      return stateOf({ party: partyOf(BIOMES.map((b) => [apex[b], 60, 90]), 12), coins: 400, items: { food: 4, potion: 4, 'sealed-pocket': 2 }, events: DOOR_READY })
    },
  },
  {
    id: 'cave-mouth', label: 'cave mouth', hour: 15,
    place: placeCave,
    state: (ctx) => early(ctx, 'cave-mouth', { items: { food: 4, pickaxe: 1, 'lantern-oil': 4, rope: 2, glowstone: 2, 'climbing-picks': 1, potion: 2, 'sealed-pocket': 3 } }),
  },
  {
    id: 'town-dusk', label: 'town at dusk', hour: 18,
    place: placeTown,
    state: (ctx) => early(ctx, 'town-dusk', { coins: 250 }),
  },
  {
    id: 'vault-hall', label: 'vault hall', hour: 12,
    place: placeSummit,
    // After the reveal: the door open, the keystone found, one Guardian beaten and its seed in hand for the well.
    enter: { dwelling: 'vault' },
    state: (ctx) => {
      const apex = apexOf('vault-hall'), zone = nearestZone(ctx, 'snow')
      if (zone === undefined) fail('vault-hall', 'no snow zone')
      const events = [...DOOR_READY, { type: 'vault-reached' }, { type: 'door-opened' }, { type: 'keystone-found' }, { type: 'zone-entered', zone: zone.id }, { type: 'guardian-defeated', zone: zone.id }, { type: 'seed-taken', zone: zone.id }]
      return stateOf({ party: partyOf(BIOMES.map((b) => [apex[b], 60, 90]), 12), coins: 400, items: { food: 4, potion: 4 }, events, clearing: clearingOf(ctx, 'vault-hall', zone.id, { carry: true }) })
    },
  },
  {
    id: 'zone-guardian', label: 'zone guardian', hour: 11,
    place: (ctx) => placeZone(ctx, 'desert'),
    state: (ctx) => {
      const id = 'zone-guardian'
      return stateOf({
        party: partyOf([[formOf(id, 'desert', 'F'), 40, 60], [formOf(id, 'canyon', 'S'), 36, 60], [formOf(id, 'snow', 'S'), 36, 60]], 6),
        coins: 300, items: { food: 4, potion: 6, 'sealed-pocket': 2 }, events: [...OPENING, { type: 'zone-entered', zone: nearestZone(ctx, 'desert').id }],
      })
    },
  },
  {
    id: 'night-wilds', label: 'night in the forest', hour: 22, wild: true,
    place: (ctx) => wildSpot(ctx, 'night-wilds', { from: elapsedOf({ hour: 22 }), hours: 4, regime: 'night', reactions: ['stalk', 'defend'], biome: 'forest', cover: 0.5, dist: 30, leash: 7 }),
    state: (ctx) => early(ctx, 'night-wilds', { items: { food: 3, potion: 3, 'night-sight-drops': 2, 'lantern-oil': 2, 'sealed-pocket': 3 } }),
  },
  {
    id: 'hermit-hut', label: 'hermit hut', hour: 16,
    place: (ctx) => placeHermit(ctx, 'snow'),
    state: (ctx) => early(ctx, 'hermit-hut', { events: [...OPENING, { type: 'pocket-opened' }] }),
  },
]

/** Scenario `sc`'s standing place, with `y` from the ground there. */
export function placeOf(ctx, sc) {
  const p = sc.place(ctx)
  for (const k of ['x', 'z', 'fx', 'fz']) if (!Number.isFinite(p[k])) fail(sc.id, `its place has no ${k}`)
  return { ...p, y: ctx.height(p.x, p.z) }
}

/** The save doc for `sc` at `place`: `base` (a fresh game's doc) with her position, the hour, the party, the purse's coin and items, the main quest line and the Vault clearing replaced. */
export function docOf(base, sc, place, st) {
  const quests = { ...JSON.parse(base.pocket.quests), main: st.main }
  return {
    ...base,
    x: place.x, y: place.y, z: place.z, house: null, room: 'overworld',
    rigYaw: Math.atan2(-place.fx, -place.fz), camYaw: 0, camPitch: 0,
    hour: sc.hour,
    shops: { ...base.shops, coins: st.coins, items: st.items, slots: st.party.slots },
    pocket: { ...base.pocket, quests: JSON.stringify(quests) },
    party: st.party,
    labyrinthsLooted: [],
    clearing: st.clearing,
  }
}
