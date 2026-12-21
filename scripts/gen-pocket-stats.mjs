// Writes src/pocket/stats-data.js: every roster form's stat profile, kit and sim facts, from design/pocket/creatures/roster.md.
// A form's profile is its archetype (below, chosen from its anatomy) nudged by keywords in its Look, normalised to one
// power budget per form, then scaled by its tuning factor (scripts/tune-pocket-stats.mjs). Run: node scripts/gen-pocket-stats.mjs
//
// design/pocket/creatures/roster.md Stats section describes the archetypes.

import { readFileSync, writeFileSync } from 'node:fs'

import { moveFor } from '../src/pocket/moves.js'
import { TUNE } from './lib/pocket-stat-tune.mjs'

// Profiles are relative: hp, might, guard, speed. `kit` is the order its four moves are filled from (moves.js SLOTS).
export const ARCHETYPES = {
  T: { name: 'tank', note: 'heavy and armoured: soaks hits, shields, slow', p: [1.2, 0.9, 1.5, 0.6], kit: ['basic', 'strike', 'shield', 'heavy', 'root'], temper: 'cautious' },
  B: { name: 'bruiser', note: 'heavy melee: big slow hits, pins its foe', p: [1.15, 1.25, 1.0, 0.75], kit: ['basic', 'strike', 'heavy', 'root', 'fear'], temper: 'fierce' },
  S: { name: 'striker', note: 'lean fast predator: marks prey, hits first', p: [0.85, 1.2, 0.8, 1.35], kit: ['basic', 'strike', 'mark', 'fear', 'heavy'], temper: 'fierce' },
  K: { name: 'skirmisher', note: 'small or winged: fast and evasive, blinds and marks', p: [0.8, 1.0, 0.7, 1.5], kit: ['basic', 'strike', 'blind', 'mark', 'spread'], temper: 'cautious' },
  C: { name: 'caster', note: 'elemental glass cannon: area and heavy blasts', p: [0.85, 1.3, 0.7, 1.1], kit: ['basic', 'strike', 'spread', 'heavy', 'blind'], temper: 'cunning' },
  N: { name: 'controller', note: 'venom, sap and webs: roots, blinds and marks', p: [1.0, 0.95, 1.0, 0.95], kit: ['basic', 'strike', 'root', 'blind', 'mark'], temper: 'cunning' },
  W: { name: 'warden', note: 'gardens and herds: heals and shields, hard to finish', p: [1.3, 0.8, 1.05, 0.85], kit: ['basic', 'strike', 'heal', 'shield', 'blind'], temper: 'cautious' },
  M: { name: 'swarm', note: 'a colony, school or flock: many small hits across every foe', p: [1.3, 0.85, 0.75, 1.0], kit: ['basic', 'spread', 'strike', 'blind', 'heal'], temper: 'cautious' },
  L: { name: 'lurker', note: 'ambusher or mimic: sturdy, slow, one heavy blow', p: [1.0, 1.2, 1.25, 0.6], kit: ['basic', 'strike', 'heavy', 'blind', 'root'], temper: 'fierce' },
  G: { name: 'coiler', note: 'long-bodied worm, snake, eel or centipede: bulky, binds, then crushes', p: [1.25, 1.1, 0.95, 0.75], kit: ['basic', 'strike', 'root', 'heavy', 'fear'], temper: 'cunning' },
  X: { name: 'colossus', note: 'an apex: big in every stat', p: [1.3, 1.15, 1.2, 0.75], kit: ['basic', 'strike', 'heavy', 'shield', 'fear'], temper: 'fierce' },
  P: { name: 'spirit', note: 'drifting or half-seen: frightens and blinds, area chip damage', p: [0.9, 1.0, 0.9, 1.2], kit: ['basic', 'strike', 'fear', 'blind', 'spread'], temper: 'cautious' },
}

// The attack any body has, taking the kit's last slot: it is what a creature falls back on against an element that shrugs off its own. Casters, spirits and swarms have only their elements; a Sinew form has its own.
const PLAIN = { striker: 'scratch', skirmisher: 'scratch', lurker: 'scratch', controller: 'scratch', tank: 'tackle', bruiser: 'tackle', coiler: 'tackle', colossus: 'tackle', warden: 'tackle' }

// Forms whose kit swaps one slot move for a move their archetype would not give them, most of them signatures (moves.js SIGNATURES): [slot move replaced, its move].
const SIGNATURE = {
  Greypup: ['roar', 'pounce'], Dapplekit: ['roar', 'pounce'], Strider: ['roar', 'pounce'], Ochrelynx: ['roar', 'pounce'], Weirpike: ['roar', 'pounce'], Bladewing: ['roar', 'pounce'],
  Duskmane: ['howl', 'ambush'], Nightpelt: ['howl', 'ambush'], Snowcub: ['chill stare', 'frostbite'], Shardreaper: ['roar', 'frostbite'], Peakstalker: ['roar', 'frostbite'], Hollowstalker: ['roar', 'frostbite'],
  Downling: ['scout', 'flurry'], Glintbeak: ['scout', 'flurry'], Emberkite: ['scout', 'flurry'], Flickerdraco: ['scout', 'flurry'], Galecrest: ['scout', 'flurry'],
  Emberwick: ['wing-dust', 'hot coals'], Cinderbog: ['spray', 'hot coals'], Pyrefox: ['dive', 'hot coals'],
  Dartlet: ['stinging haze', 'bog mire'], Stinglet: ['stinging haze', 'bog mire'], Rattle: ['stinging haze', 'bog mire'], Silkling: ['stinging haze', 'bog mire'],
  Ironhide: ['stonehide', 'bulwark'], Amethrone: ['stonehide', 'bulwark'], Mirebastion: ['stonehide', 'bulwark'], Geodlet: ['rubble snare', 'shatter'], Quartzling: ['rubble snare', 'shatter'], Gravelfist: ['rubble snare', 'shatter'],
  Bowerstag: ['mend', 'overgrow'], Peatling: ['mend', 'overgrow'], Bloomsloth: ['mend', 'overgrow'],
  Chitter: ['roar', 'rend'], Tunnelkit: ['roar', 'rend'], Gorgemaw: ['torrent', 'tidal crash'], Deepolm: ['torrent', 'tidal crash'],
  Stumpowl: ['shadow grip', 'ambush'], Hoodoo: ['darkness', 'ambush'], Pebblekin: ['darkness', 'ambush'], Dirgetoad: ['ink cloud', 'smother'], Mawgarden: ['spore puff', 'smother'],
  Murkling: ['howl', 'siphon'], Rimeworm: ['chill stare', 'frostbite'], Sandhydra: ['web', 'bog mire'],
  Fenlure: ['howl', 'siphon'], Wispmother: ['howl', 'siphon'], Fogwing: ['howl', 'siphon'], Pallid: ['howl', 'siphon'], Icewisp: ['howl', 'siphon'],
  Nightvane: ['darkness', 'hypnosis'], Abyssweaver: ['darkness', 'hypnosis'], Murmur: ['darkness', 'hypnosis'], Mirajack: ['darkness', 'hypnosis'],
  Mirenymph: ['ink cloud', 'lullaby'], Olmling: ['ink cloud', 'lullaby'], Undertow: ['ink cloud', 'lullaby'],
  Puffcap: ['spore puff', 'drowse spores'], Capstalker: ['spore puff', 'drowse spores'], Lumenmoth: ['spore puff', 'drowse spores'], Lumenbell: ['spore puff', 'drowse spores'],
  Cutterswarm: ['spore puff', 'spore burst'], Mycelid: ['spore puff', 'spore burst'], Thistlehog: ['vine', 'thistledown'],
}

const KIND = {
  Sproutfawn: 'K', Bowerstag: 'W', Thornking: 'B', Puffcap: 'N', Capstalker: 'N', Rotcrown: 'C', Bristlet: 'T', Ironhide: 'T', Greypup: 'S', Duskmane: 'S',
  Downling: 'K', Bladewing: 'S', Foxmoth: 'K', Nightvane: 'N', Brookrunner: 'K', Weirwright: 'T', Emberwick: 'C', Stumpowl: 'L', Sapweaver: 'N', Rootcrawler: 'G',
  Thistlehog: 'T', Grovebearer: 'X',
  Mudnip: 'T', Mirebastion: 'T', Pitcherjaw: 'L', Gulletbloom: 'N', Mawgarden: 'L', Fenlure: 'P', Wispmother: 'P', Bogpip: 'K', Dirgetoad: 'L', Mirenymph: 'N',
  Fevercloud: 'S', Murkling: 'G', Gravemaw: 'G', Sedgecalf: 'W', Sedgeback: 'W', Reedpiper: 'K', Skimmerstrider: 'K', Peatling: 'W', Fogwing: 'P', Cinderbog: 'C', Morrowmaw: 'X',
  Coilet: 'N', Vinecoil: 'G', Greatcoil: 'X', Dapplekit: 'S', Nightpelt: 'S', Chitter: 'B', Gravelfist: 'B', Dartlet: 'N', Gemtyrant: 'T', Grubling: 'W',
  Tuskbeetle: 'B', Glintbeak: 'K', Petalwyrm: 'S', Rivermaw: 'L', Gorgemaw: 'B', Cutterswarm: 'M', Bloomsloth: 'W', Kitefrog: 'K', Fallback: 'T', Strangler: 'L',
  Sandfry: 'G', Siftworm: 'G', Dunemaw: 'G', Ashwing: 'K', Sunwake: 'S', Solarch: 'C', Stinglet: 'N', Glassclaw: 'T', Thornlet: 'T', Gilamaw: 'B',
  Kindlekit: 'K', Pyrefox: 'C', Sunmite: 'T', Sunscarab: 'B', Dromling: 'W', Saltdromad: 'W', Sandray: 'K', Pitmaw: 'L', Wellshell: 'T', Mirajack: 'N', Kilnback: 'X',
  Stridekit: 'K', Strider: 'S', Flickerdraco: 'K', Emberkite: 'K', Cinderwyrm: 'C', Cragkid: 'B', Ironhorn: 'B', Rattle: 'N', Sandhydra: 'G', Slotbat: 'K',
  Echowing: 'C', Geodlet: 'T', Amethrone: 'T', Pebblekin: 'L', Hoodoo: 'L', Cliffscuttle: 'T', Dustdevil: 'P', Ochrelynx: 'S', Cinderhound: 'S', Gyreking: 'X',
  Rimefinch: 'K', Galecrest: 'K', Aurorawing: 'C', Pebblepup: 'T', Avalanche: 'T', Rimeling: 'T', Shardreaper: 'S', Snowcub: 'S', Peakstalker: 'S', Floepup: 'W',
  Bergtusk: 'B', Shagcalf: 'B', Rimehorn: 'B', Pallid: 'P', Whiteout: 'S', Drifthare: 'K', Icewisp: 'P', Rimeworm: 'G', Rimebear: 'B', Hoarfather: 'X',
  Glimmergrub: 'W', Lumenmoth: 'P', Lumenbell: 'P', Quartzling: 'T', Prismwalker: 'C', Lightdrinker: 'C', Blindclaw: 'B', Geodeclaw: 'T', Murmur: 'K', Hollowstalker: 'S',
  Olmling: 'N', Deepolm: 'G', Silkling: 'N', Abyssweaver: 'N', Tunnelkit: 'B', Deepdelver: 'B', Dripfang: 'L', Chimeworm: 'C', Mycelid: 'M', Undertow: 'L',
  Rimecap: 'T', Lastwarden: 'X',
  Glintshoal: 'M', Pebblefin: 'K', Weirpike: 'S', Paddlebill: 'M',
}

// What the forest sim already played, kept so its fights stay comparable: temperament, wildness, pack, evolution kind.
const FOREST = {
  Sproutfawn: { pack: 3, by: 'time' }, Bowerstag: { pack: 3, by: 'place' }, Thornking: { temper: 'fierce' }, Puffcap: { pack: 2, by: 'time' },
  Capstalker: { temper: 'cunning', by: 'place' }, Rotcrown: { temper: 'cunning' }, Bristlet: { pack: 3, by: 'item' }, Ironhide: { temper: 'fierce' },
  Greypup: { temper: 'fierce', pack: 3, by: 'bonded' }, Duskmane: { temper: 'fierce', pack: 3, wild: 10 }, Downling: { by: 'time' }, Bladewing: { temper: 'fierce' },
  Foxmoth: { pack: 2, by: 'time' }, Nightvane: { temper: 'cunning' }, Brookrunner: { by: 'ritual' }, Emberwick: { pack: 3 }, Stumpowl: { temper: 'cunning' },
  Sapweaver: { temper: 'cunning', wild: 10 }, Rootcrawler: { temper: 'fierce', wild: 20 },
}
const KINDS = ['place', 'time', 'item', 'ritual', 'bonded']
const WILD_BY_TIER = { H: 0, C: 0, S: 5, F: 15, A: 30 }
const BIOMES = { Forest: 'forest', Swamp: 'swamp', Jungle: 'jungle', Desert: 'desert', Canyon: 'canyon', Snow: 'snow', Caverns: 'caverns', Waters: 'waters' }

const hash = (s, salt = 0) => {
  let h = 2166136261 ^ salt
  for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  h = Math.imul(h ^ (h >>> 15), 2246822507)
  return ((h ^ (h >>> 13)) >>> 0) / 2 ** 32
}

// Anatomy words nudge [hp, might, guard, speed].
const ANATOMY = [
  [/\bwings?\b|wingspan|membranes?|gliding|glides/, [1, 1, 0.95, 1.08]],
  [/plates?|shell|armou?r|scales|carapace|crystal|stone|\bice\b|glass|bark/, [1, 1, 1.08, 0.97]],
  [/horns?|tusks?|claws?|fangs?|pincers?|talons|scythe|blades?|jaws?|teeth|sickle|stinger|barbed/, [1, 1.06, 1, 1]],
  [/lean|slender|thin|sleek|gaunt|long-legged|leggy/, [0.95, 1, 1, 1.06]],
  [/hulking|massive|heavy|stocky|broad|fat|immense|colossal|enormous|towering/, [1.06, 1, 1, 0.94]],
  [/six-legged|eight|hundreds|thousands|four-armed|three-headed|two-headed/, [1.05, 1.03, 1, 1]],
]

function parseRoster() {
  const forms = []
  let biome = null
  for (const line of readFileSync(new URL('../design/pocket/creatures/roster.md', import.meta.url), 'utf8').split('\n')) {
    const heading = line.match(/^## (\w+)$/)
    if (heading) { biome = heading[1]; continue }
    if (!biome || !line.startsWith('| ') || line.startsWith('| Family') || line.startsWith('|---')) continue
    const cols = line.slice(2, -2).split(' | ')
    const [family, stagesCol, lookCol, life] = cols
    const egg = cols.at(-1)
    if (!BIOMES[biome]) throw new Error(`unknown biome heading ${biome}`)
    const looks = lookCol.split(' / ')
    stagesCol.split(' → ').forEach((s, i, all) => {
      const mm = s.match(/^(\w+) \(([HCSFA]), (\w+)(?:\/(\w+))?\)$/)
      if (!mm) throw new Error(`${family}: can't parse stage "${s}"`)
      forms.push({ form: mm[1], family, biome: BIOMES[biome], tier: mm[2], elements: [mm[3], mm[4]].filter(Boolean), stage: i, into: all[i + 1] ? all[i + 1].match(/^(\w+)/)[1] : null, look: looks[i] || '', life, egg: egg === 'live young' ? null : egg.split(';')[0].trim() })
    })
  }
  return forms
}

function profile(F) {
  const A = ARCHETYPES[KIND[F.form]]
  if (!A) throw new Error(`no archetype for ${F.form}`)
  const p = [...A.p]
  for (const [re, m] of ANATOMY) if (re.test(F.look)) m.forEach((x, i) => (p[i] *= x))
  const size = Number(F.look.match(/(\d+(?:\.\d+)?) m\b/)?.[1] || 1)
  const big = Math.log(size / 1.5) * 0.04
  p[0] *= 1 + big
  p[3] *= 1 - big
  p.forEach((x, i) => (p[i] = x * (1 + (hash(F.form, i + 1) - 0.5) * 0.06)))
  // One power budget: damage grows as might^2 / guard, staying power as hp * guard, speed counts for half.
  const power = p[0] * p[2] * p[1] ** 2 * p[3] ** 0.5
  const c = power ** (-1 / 4.5)
  const t = TUNE[F.form] ?? 1
  return { hp: p[0] * c * t, might: p[1] * c * t, guard: p[2] * c * t, speed: p[3] * c }
}

function kit(F, A) {
  const [e1, e2 = e1] = F.elements
  const prefer = { blind: ['Flora', 'Wind', 'Water', 'Gloom', 'Venom', 'Stone', 'Frost', 'Fire', 'Sinew'], mark: ['Sinew', 'Wind', 'Gloom', 'Venom', 'Frost', 'Fire', 'Water', 'Stone', 'Flora'], root: ['Flora', 'Venom', 'Frost', 'Stone', 'Water', 'Gloom', 'Sinew', 'Wind', 'Fire'], shield: ['Stone', 'Frost', 'Water', 'Flora', 'Sinew', 'Venom', 'Gloom', 'Wind', 'Fire'], heal: ['Flora', 'Water', 'Sinew', 'Frost', 'Stone', 'Venom', 'Gloom', 'Wind', 'Fire'], fear: ['Gloom', 'Sinew', 'Wind', 'Stone', 'Frost', 'Venom', 'Fire', 'Water', 'Flora'] }
  const order = { basic: [e1], strike: [e2, e1], heavy: [e1, e2], spread: [e2, e1] }
  const slots = A.kit.filter((s) => !(s === 'heavy' && (F.tier === 'H' || F.tier === 'C')))
  const out = []
  for (const slot of slots) {
    const cands = order[slot] || [...F.elements].sort((a, b) => prefer[slot].indexOf(a) - prefer[slot].indexOf(b))
    const name = cands.map((e) => moveFor(slot, e)).find((n) => !out.includes(n))
    if (name) out.push(name)
    if (out.length === 4) break
  }
  if (out.length < 4) throw new Error(`${F.form}: only ${out.length} moves`)
  const sig = SIGNATURE[F.form]
  if (sig) {
    const at = out.indexOf(sig[0])
    if (at < 0) throw new Error(`${F.form}: no ${sig[0]} to swap for ${sig[1]}`)
    out[at] = sig[1]
  }
  const plain = F.elements.includes('Sinew') ? undefined : PLAIN[A.name]
  if (plain) {
    const at = out.findLastIndex((n) => n !== sig?.[1])
    out[at] = plain
  }
  return out
}

const round = (x) => Math.round(x * 1000) / 1000
const forms = parseRoster()
if (forms.length !== 150) throw new Error(`roster has ${forms.length} forms, not 150`)
const lines = forms.map((F) => {
  const A = ARCHETYPES[KIND[F.form]]
  const O = FOREST[F.form] || {}
  const p = profile(F)
  const pack = O.pack ?? (/pairs/.test(F.life) ? 2 : /pack|herd|troop|flock|school|swarm|sounder|colon/i.test(F.life) ? 3 : 1)
  const by = F.into ? O.by ?? KINDS[Math.floor(hash(F.family, 99) * KINDS.length)] : null
  const rec = {
    form: F.form, family: F.family, biome: F.biome, tier: F.tier, stage: F.stage, elements: F.elements, archetype: A.name,
    profile: { hp: round(p.hp), might: round(p.might), guard: round(p.guard), speed: round(p.speed) },
    moves: kit(F, A), temperament: O.temper ?? (F.biome === 'forest' ? 'cautious' : A.temper), wildness: O.wild ?? (F.form === 'Strider' ? 25 : WILD_BY_TIER[F.tier]), pack, into: F.into, by, egg: F.egg,
  }
  return `  ${JSON.stringify(rec)},`
})
const missing = Object.keys(SIGNATURE).filter((k) => !forms.some((F) => F.form === k))
if (missing.length) throw new Error(`signatures for forms not on the roster: ${missing}`)
const unused = Object.keys(KIND).filter((k) => !forms.some((F) => F.form === k))
if (unused.length) throw new Error(`archetypes for forms not on the roster: ${unused}`)
writeFileSync(new URL('../src/pocket/stats-data.js', import.meta.url), `// GENERATED by scripts/gen-pocket-stats.mjs from design/pocket/creatures/roster.md: edit the generator, not this file.\n// One record per roster form; src/pocket/stats.js is the API.\n\nexport const DATA = [\n${lines.join('\n')}\n]\n`)
console.log(`${forms.length} forms written`)
