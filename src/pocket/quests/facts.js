// World facts and player facts: the only two things the quest composer and the main questline read about the world.
// The lead builds `facts` from the world plan (towns, caves, sites, peoples' settlements) and `player` from the trust log
// and language knowledge; src/pocket/quests/README is design/pocket/quests/engine.md. Everything here is plain data.
//
//   facts  { seed, settlements: [{ id, name, people, biome, x, z, npcs: [{ id, name, role, pronoun }] }],
//            caves: [{ id, name, biome, x, z, near }], sites: [{ id, name, kind, biome, x, z, near }],
//            creatures: [{ id, name, element, biome }] }
//   player { standing: { people: number }, languages: { people: tier | null }, items: [name], flags: [name] }

import { mulberry32 } from '../../sim/mathx.js'
import { hash32 } from '../../sim/score.js'
import { PEOPLES } from '../trust.js'

export const BIOMES = ['forest', 'swamp', 'jungle', 'desert', 'canyon', 'snow']
export const SITE_KINDS = ['wreck', 'ruin', 'roost', 'nest', 'seep', 'pool', 'glade', 'camp', 'shaft', 'spire', 'orchard', 'ford']
export const ROLES = ['inn', 'alchemist', 'enchanter', 'handler', 'elder', 'farmer', 'fisher', 'hunter', 'smith', 'trader', 'child', 'skald', 'healer', 'crank', 'grump']
export const PRONOUNS = { he: { he: 'he', him: 'him', his: 'his' }, she: { he: 'she', him: 'her', his: 'her' }, they: { he: 'they', him: 'them', his: 'their' } }

export const neutralPlayer = () => ({ standing: Object.fromEntries(PEOPLES.map((p) => [p, 0])), languages: Object.fromEntries(PEOPLES.map((p) => [p, null])), items: [], flags: [] })

export const dist = (a, b) => Math.sqrt((a.x - b.x) ** 2 + (a.z - b.z) ** 2)

/** Every place a quest may name, by id: settlements, caves and sites. */
export function placeIndex(facts) {
  const m = new Map()
  for (const s of facts.settlements) m.set(s.id, { ...s, type: 'settlement' })
  for (const c of facts.caves) m.set(c.id, { ...c, type: 'cave' })
  for (const s of facts.sites) m.set(s.id, { ...s, type: 'site' })
  return m
}

/** Throws unless `facts` is internally consistent: unique ids, known peoples, biomes and kinds, every `near` resolving. */
export function validateFacts(facts) {
  const bad = (why) => { throw new Error(`quest facts: ${why}`) }
  if (!Number.isInteger(facts.seed)) bad('seed is not an integer')
  const ids = new Set()
  const claim = (id) => { if (ids.has(id)) bad(`duplicate id ${id}`); ids.add(id) }
  for (const s of facts.settlements) {
    claim(s.id)
    if (!PEOPLES.includes(s.people)) bad(`settlement ${s.id} of unknown people ${s.people}`)
    if (!BIOMES.includes(s.biome) && s.biome !== 'caverns') bad(`settlement ${s.id} in unknown biome ${s.biome}`)
    for (const n of s.npcs) {
      claim(n.id)
      if (!ROLES.includes(n.role)) bad(`npc ${n.id} has unknown role ${n.role}`)
      if (!(n.pronoun in PRONOUNS)) bad(`npc ${n.id} has unknown pronoun ${n.pronoun}`)
    }
  }
  for (const c of facts.caves) claim(c.id)
  for (const s of facts.sites) {
    claim(s.id)
    if (!SITE_KINDS.includes(s.kind)) bad(`site ${s.id} has unknown kind ${s.kind}`)
  }
  const places = placeIndex(facts)
  for (const p of [...facts.caves, ...facts.sites]) if (p.near !== null && !places.has(p.near)) bad(`${p.id} is near unknown ${p.near}`)
  for (const c of facts.creatures) claim(c.id)
}

const NAMES = ['Ragna', 'Tove', 'Eirik', 'Sigrun', 'Halvard', 'Ylva', 'Bjarni', 'Asta', 'Torvald', 'Gisela', 'Leif', 'Solveig', 'Orm', 'Hilde', 'Arne', 'Ingrid', 'Sten', 'Brynja', 'Kare', 'Freydis', 'Ulf', 'Gunnhild', 'Ivar', 'Thora', 'Rune', 'Dagny', 'Finn', 'Signe', 'Hakon', 'Embla']
const HEAD = ['Brack', 'Ost', 'Hollin', 'Gray', 'Ash', 'Thorn', 'Elder', 'Fenn', 'Kettle', 'Mire', 'Wolf', 'Stone', 'Birch', 'Raven', 'Cold', 'Haw']
const TAIL = ['water', 'ry', 'stead', 'by', 'ford', 'mere', 'holt', 'wick', 'dale', 'fell', 'heim', 'vik']
const CAVE_HEAD = ['Weeping', 'Hollow', 'Cinder', 'Whisper', 'Raven', 'Salt', 'Drowned', 'Lantern', 'Gull', 'Bone', 'Moth']
const CAVE_TAIL = ['Mouth', 'Throat', 'Hole', 'Gallery', 'Warren', 'Deep']
const SITE_NAME = { wreck: ['the old wreck', 'the grey hull'], ruin: ['the builder ruin', 'the broken arch'], roost: ['the high roost'], nest: ['the cliff nest', 'the reed nest'], seep: ['the weeping seep'], pool: ['the black pool'], glade: ['the hidden glade'], camp: ['the cold camp', 'the trapper camp'], shaft: ['the old shaft'], spire: ['the lone spire'], orchard: ['the wild orchard'], ford: ['the low ford'] }
const BIOME_PEOPLE = { forest: 'leafkin', canyon: 'windsworn', swamp: 'mirefolk', jungle: 'mirefolk', snow: 'bonewardens', desert: 'humans' }
const ELEMENTS = ['Flora', 'Wind', 'Water', 'Venom', 'Frost', 'Fire', 'Stone', 'Gloom']
const ROLE_POOL = ['inn', 'alchemist', 'enchanter', 'handler', 'elder', 'farmer', 'fisher', 'hunter', 'smith', 'trader', 'child', 'skald', 'healer', 'crank', 'grump']

/**
 * A synthetic world for gates and sandboxes: `humans` human towns (each with a full cast), a settlement of every other people, caves and sites scattered between. Same `seed`, same world.
 */
export function sampleFacts(seed, { humans = 5, caves = 7, sites = 14 } = {}) {
  const rand = mulberry32(hash32(seed, 4401))
  const pick = (l) => l[(rand() * l.length) | 0]
  const names = [...NAMES]
  const settlements = []
  const mk = (id, name, people, biome, npcCount) => {
    const npcs = []
    const roles = people === 'humans' ? [...ROLE_POOL] : ['elder', 'trader', 'hunter', 'healer', 'farmer']
    for (let i = 0; i < npcCount && roles.length > 0; i++) {
      const role = people === 'humans' && i < 4 ? ['inn', 'alchemist', 'enchanter', 'elder'][i] : roles.splice((rand() * roles.length) | 0, 1)[0]
      if (people === 'humans' && i < 4) roles.splice(roles.indexOf(role), 1)
      const n = names.length > 0 ? names.splice((rand() * names.length) | 0, 1)[0] : `Nym${i}`
      npcs.push({ id: `${id}.${i}`, name: n, role, pronoun: pick(['he', 'she', 'they']) })
    }
    return { id, name, people, biome, x: Math.round((rand() - 0.5) * 6000), z: Math.round((rand() - 0.5) * 6000), npcs }
  }
  for (let i = 0; i < humans; i++) settlements.push(mk(`town${i}`, pick(HEAD) + pick(TAIL) + (i > 8 ? i : ''), 'humans', i === 0 ? 'forest' : pick(BIOMES), 9 + ((rand() * 4) | 0)))
  for (const p of ['leafkin', 'windsworn', 'mirefolk', 'bonewardens', 'rememberers']) {
    const biome = p === 'rememberers' ? 'caverns' : Object.keys(BIOME_PEOPLE).find((b) => BIOME_PEOPLE[b] === p)
    settlements.push(mk(`${p}0`, `${p} home`, p, biome, 4))
  }
  const placed = []
  const near = () => settlements[(rand() * settlements.length) | 0]
  for (let i = 0; i < caves; i++) {
    const s = near()
    placed.push({ id: `cave${i}`, name: `${pick(CAVE_HEAD)} ${pick(CAVE_TAIL)}${i > 5 ? ` ${i}` : ''}`, biome: s.biome === 'caverns' ? 'snow' : s.biome, x: s.x + Math.round((rand() - 0.5) * 1500), z: s.z + Math.round((rand() - 0.5) * 1500), near: s.id })
  }
  const caveList = placed.slice()
  const siteList = []
  const kinds = [...SITE_KINDS]
  for (let i = 0; i < sites; i++) {
    const s = near()
    const kind = i < kinds.length ? kinds[i] : pick(kinds)
    siteList.push({ id: `site${i}`, name: pick(SITE_NAME[kind]), kind, biome: s.biome === 'caverns' ? 'snow' : s.biome, x: s.x + Math.round((rand() - 0.5) * 1800), z: s.z + Math.round((rand() - 0.5) * 1800), near: s.id })
  }
  const creatures = []
  for (let i = 0; i < 12; i++) creatures.push({ id: `cr${i}`, name: `creature ${i}`, element: pick(ELEMENTS), biome: pick(BIOMES) })
  const facts = { seed, settlements, caves: caveList, sites: siteList, creatures }
  validateFacts(facts)
  return facts
}
