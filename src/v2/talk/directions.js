// Townsfolk giving directions (design/pocket/systems/town-names.md, Directions): a route from layers/routes.js `RoadRoutes.plan` said as the road out, each fork, the ground the geography.js cues vouch for, and the side the trail leaves on, with distances as walking time; and the hearsay of a nonhuman people's country. Pure text; PocketHost decides who says it and when. Three-free.
import { compass } from './world.js'

/** How far a walker goes, metres per world minute (a real second): 90 m an hour, so the island's longest route is most of a day. */
export const WALK_M_PER_MINUTE = 1.5

// Walking times as [hours, phrase]; a distance reads as the band nearest on a log scale.
const TIMES = [[0.5, 'a short walk'], [1, 'an hour\'s walk'], [2, 'a couple of hours\' walk'], [4, 'half a morning\'s walk'], [6, 'a quarter day\'s walk'], [12, 'half a day\'s walk'], [18, 'most of a day'], [24, 'a full day\'s walk']]

/** The walking time of `metres` as a phrase. */
export function walkTime(metres) {
  const hours = metres / WALK_M_PER_MINUTE / 60
  if (hours > 30) return 'more than a day\'s walk'
  let best = TIMES[0]
  for (const t of TIMES) if (Math.abs(Math.log(hours / t[0])) < Math.abs(Math.log(hours / best[0]))) best = t
  return best[1]
}

// What each kind of place is called in a sentence, what a speaker says of it first and how they feel about it.
const PLACE = {
  labyrinth: {
    path: 'labyrinth path',
    intro: ['There is an old maze out that way nobody has emptied yet.', 'Folk say there is a maze out there that still holds its treasure.', 'Have you heard of the maze beyond the town? Nobody has taken what it keeps.'],
    attitude: ['Folk go in for the treasure and come out thinner.', 'I would not go in without a good party.', 'Fools and heroes both go in; I have never learned to tell them apart.'],
  },
  hermit: {
    path: 'hermit\'s footpath',
    intro: ['A hermit keeps a hut well off the roads.', 'There is a hermit out there who keeps to himself.', 'An old recluse lives off the road, and he knows more than he says.'],
    attitude: ['He does not welcome callers, mind.', 'Do not expect much of a welcome.', 'Go gently, he startles easily.'],
  },
}

// Speakers' manners: an opener, and a closer.
const MANNER = [
  { open: 'Eh.', close: 'Do not dawdle.' },
  { open: 'Now then.', close: 'Safe travels.' },
  { open: 'Oh, well.', close: 'Do take care out there.' },
  { open: 'Listen.', close: 'You cannot miss it. People do, mind.' },
]

const THE = { forest: 'the forest', snow: 'the snows', desert: 'the desert', canyon: 'the canyons', jungle: 'the jungle', swamp: 'the swamp' }
const COUNTRY = { forest: 'out in the forest', snow: 'up in the snow country', desert: 'out in the desert', canyon: 'out in the canyons', jungle: 'down in the jungle', swamp: 'down in the swamp' }

// What humans make of each people by hearsay: how they name the folk, and what they say of them.
const HEARSAY = {
  leafkin: { folk: ['a tribe of Leafkin', 'some of the little Leafkin'], said: ['Small and shy, they say, and fond of tricks on strangers.', 'They are quick, and quicker to hide.'] },
  windsworn: { folk: ['a Windsworn aerie', 'a flock of the Windsworn'], said: ['Proud birds; they do not care for walkers below them.', 'You will hear them cry before you see them.'] },
  mirefolk: { folk: ['a Mirefolk village', 'some Mirefolk'], said: ['Patient folk who keep herds and count everything twice.', 'Slow to speak, they say, and slower to forget.'] },
  bonewardens: { folk: ['a Bonewarden hold', 'the Bonewardens'], said: ['Big as barns and quiet with it. Do not shout near them.', 'Horned skulls, I am told. I took the telling on trust.'] },
  rememberers: { folk: ['something the old tales call the Rememberers', 'Rememberers'], said: ['Nobody I know has spoken with them; they are said to listen more than they talk.', 'They keep to the dark, and they listen.'] },
}

const cap = (s) => s[0].toUpperCase() + s.slice(1)
const one = (list, roll) => list[roll % list.length]

// The sentence for each cue of geography.js `readRoute` the speaker mentions, as { id, text }.
function cueLines(geo, plan, names, roll) {
  const out = []
  const path = PLACE[plan.dest.kind].path
  if (geo.corrupt !== null) out.push({ id: 'corrupt', text: one(['Mind the corruption, it has spread a lot of late and it is getting near the road.', 'The corruption has crept close to that road lately. Keep to it and do not linger.'], roll) })
  if (geo.water !== null) {
    const over = geo.water.kind === 'river' ? 'a river' : geo.water.kind === 'lake' ? 'the water' : 'a stretch of water'
    out.push({ id: 'water', text: one([`The road crosses ${over} on the way, you cannot miss it.`, `You will cross ${over} before you get there; stay on the road.`], roll >>> 2) })
  }
  if (geo.tooFar !== null) {
    const t = geo.tooFar
    const what = t.kind === 'biome' ? THE[t.biome] : t.kind === 'town' ? names[t.town] : t.water === 'river' ? 'the bridge over the river' : 'the bridge over the water'
    out.push({ id: 'tooFar', text: one([`If you get to ${what}, you went too far.`, `Once you reach ${what}, you have gone past the ${path}.`], roll >>> 4) })
  }
  if (geo.slope !== null) {
    const into = geo.border === null ? null : THE[geo.border.to]
    const text = geo.slope === 'up'
      ? one(['It is uphill most of the way.', 'The road climbs most of the way, so mind your legs.'], roll >>> 6)
      : into === null ? one(['It is downhill most of the way.', 'The road runs downhill most of the way.'], roll >>> 6) : `The road runs downhill into ${into}.`
    out.push({ id: 'slope', text })
  }
  if (geo.night) out.push({ id: 'night', text: one(['This is not a road to take at night.', 'Mind the beasts now; I would not walk it after dark.'], roll >>> 8) })
  return out
}

/**
 * The directions of `plan` (RoadRoutes.plan: `{ dest, exit, turns, side, metres, total }`), `names` the town names by index, `geo` the cues of geography.js `readRoute` or null (no terrain), `roll` an integer that picks the wording: `{ text, toward, cues }`, `cues` the ids of the ground cues said (corrupt, water, tooFar, slope, night, border, climb).
 */
export function directions(plan, names, roll, geo) {
  const place = PLACE[plan.dest.kind]
  const manner = one(MANNER, roll >>> 12)
  const turns = plan.turns.map((t) => `take the ${t.dir} road${t.town === null ? '' : ` toward ${names[t.town]}`}`)
  const out = one([`head out of town to the ${plan.exit.dir}`, `take the ${plan.exit.dir} road out of town`], roll >>> 14)
  const lines = geo === null ? [] : cueLines(geo, plan, names, roll)
  const said = [...lines]
  while (said.length > 3) {
    const droppable = said.map((l, i) => i).filter((i) => said[i].id !== 'corrupt')
    said.splice(droppable[(roll >>> 10) % droppable.length], 1)
  }
  const cues = said.map((l) => l.id)
  const route = turns.length === 0 ? `${out} and stay on it` : `${out}, then ${turns.join(', then ')}`
  let leaves
  if (geo !== null && geo.border !== null) {
    cues.push('border')
    const after = geo.border.after < 45 ? 'just past' : `${walkTime(geo.border.after)} after`
    leaves = `${after} the border into ${THE[geo.border.to]}, the ${place.path} leaves on your ${plan.side}`
  } else leaves = `the ${place.path} will be on your ${plan.side}, ${walkTime(plan.metres)} on`
  if (geo !== null && geo.climb !== null) {
    cues.push('climb')
    leaves += geo.climb.rise > 0 ? (geo.climb.kind === 'mountain' ? ', heading up the mountain' : ', climbing a hillside') : ', dropping away down the slope'
  }
  const tail = said.length >= 3 ? '' : ` ${one(place.attitude, roll >>> 16)}`
  const from = `It is ${walkTime(plan.total)} from here.`
  const text = `${manner.open} ${one(place.intro, roll)} ${from} ${cap(route)}, and ${leaves}. ${said.map((l) => l.text).join(' ')}${tail} ${manner.close}`
  return { text: text.replace(/\s+/g, ' '), toward: { x: plan.exit.x, z: plan.exit.z, label: `the ${plan.exit.dir} road` }, cues }
}

// A mountain stands between a town and a settlement when the straight line between them rises this far above both ends.
export const RIDGE_M = 60

/** What a human says of the nonhuman settlement `s` (`{ people, biome, x, z }`) from `town` (`{ x, z }`), never its name: `{ text, toward, ridge }`, `heightAt` a terrain query or null and `ridge` whether a mountain stands between. */
export function hearsay(s, town, roll, heightAt) {
  const dx = s.x - town.x, dz = s.z - town.z
  const dir = compass(dx, dz)
  const lore = HEARSAY[s.people]
  let ridge = false
  if (heightAt !== null) {
    const len = Math.hypot(dx, dz)
    const ends = Math.max(heightAt(town.x, town.z), heightAt(s.x, s.z))
    for (let d = 100; d < len - 100 && !ridge; d += 25) ridge = heightAt(town.x + (dx * d) / len, town.z + (dz * d) / len) >= ends + RIDGE_M
  }
  const where = ridge ? 'on the other side of the mountain' : COUNTRY[s.biome]
  const text = `${one(['There is talk of', 'They say you will find', 'I have heard tell of'], roll)} ${one(lore.folk, roll >>> 3)} ${dir} of here, ${where}, maybe ${walkTime(Math.hypot(dx, dz) * 1.3)} off. ${one(lore.said, roll >>> 6)}`
  return { text, toward: { x: s.x, z: s.z, label: `the ${dir}` }, ridge }
}
