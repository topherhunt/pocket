// Where each family lives, when it's out and how it takes you, design/pocket/wildlife/habitats.md.
// scripts/check-wild-creatures.mjs holds it to the doc and the roster.

import { BIOMES } from '../v3/biomes.js'

export const HOURS = { dawn: [5, 8], day: [8, 17], dusk: [17, 20], night: [20, 5] }
export const ALL_DAY = ['dawn', 'day', 'dusk', 'night']
export const REACTIONS = ['flee', 'stalk', 'ignore', 'display', 'defend'] // bible §6, principle 7

export const GROUNDS = {
  floor: 'the forest floor under canopy: leaf litter, ferns, roots',
  clearing: 'an open glade inside the forest',
  oaks: 'under broadleaf oaks, where mast falls',
  edge: "hedgerows and thickets along a clearing's or road's edge",
  trail: 'game trails between clearings and water',
  snag: 'a standing dead pine, high and windy',
  hollow: 'a hollow tree, living or dead',
  stumps: 'charred stumps in a burned grove',
  loam: 'deep soft ground: stream flats, old burns, rotted logs',
  stream: 'running fresh water and its banks',
  pool: 'the deep pool under a fall',
  gravel: 'clean gravel shallows',
  lake: 'lakes and slow rivers',
  upland: "the forest's high ground toward the canyon",
  deep: 'the forest farthest from any road or village',
}

export const SURFACE = BIOMES.map((b) => b.id)

// `ground` is where it's found in its hours, first most likely. `reacts` is one reaction for the family, or one per
// form where the stages differ. `led` is the form that leads a mixed group.
export const HABITATS = {
  Bowerstag: { biomes: ['forest'], ground: ['clearing', 'edge'], group: [3, 8], led: 'Thornking', hours: ['dawn', 'dusk'], reacts: { Sproutfawn: 'flee', Bowerstag: 'flee', Thornking: 'display' } },
  Puffcap: { biomes: ['forest'], ground: ['floor', 'loam'], group: [1, 3], hours: ['dusk', 'night'], reacts: { Puffcap: 'ignore', Capstalker: 'stalk', Rotcrown: 'defend' } },
  Bristleback: { biomes: ['forest'], ground: ['oaks', 'floor'], group: [3, 6], led: 'Ironhide', hours: ['dawn', 'day'], reacts: { Bristlet: 'flee', Ironhide: 'defend' } },
  Greymane: { biomes: ['forest'], ground: ['trail', 'floor', 'clearing'], group: [3, 6], led: 'Duskmane', hours: ['dusk', 'night'], reacts: 'stalk' },
  Bladewing: { biomes: ['forest'], ground: ['snag', 'clearing'], group: [1, 1], hours: ['dawn', 'day'], reacts: { Downling: 'flee', Bladewing: 'stalk' } },
  Foxmoth: { biomes: ['forest'], ground: ['clearing', 'edge', 'hollow'], group: [1, 4], hours: ['dusk', 'night'], reacts: { Foxmoth: 'ignore', Nightvane: 'stalk' } },
  Weirwright: { biomes: ['forest'], ground: ['stream'], group: [1, 3], led: 'Weirwright', hours: ['dawn', 'dusk', 'night'], reacts: { Brookrunner: 'flee', Weirwright: 'defend' } },
  Emberwick: { biomes: ['forest'], ground: ['clearing', 'stumps'], group: [6, 20], hours: ['night'], reacts: 'ignore' },
  Stumpowl: { biomes: ['forest'], ground: ['floor', 'hollow'], group: [1, 1], hours: ['dusk', 'night'], reacts: 'ignore' },
  Sapweaver: { biomes: ['forest'], ground: ['trail', 'hollow'], group: [1, 1], hours: ALL_DAY, reacts: 'stalk' },
  Rootcrawler: { biomes: ['forest'], ground: ['loam', 'deep'], group: [1, 1], hours: ALL_DAY, reacts: 'stalk' },
  Thistlehog: { biomes: ['forest'], ground: ['edge', 'floor'], group: [1, 2], hours: ['dusk', 'night'], reacts: 'defend' },
  Grovebearer: { biomes: ['forest'], ground: ['deep'], group: [1, 1], hours: ALL_DAY, reacts: 'ignore' },
  Strider: { biomes: ['canyon', 'forest'], ground: ['upland'], group: [1, 2], hours: ['dawn', 'day'], reacts: { Stridekit: 'flee', Strider: 'stalk' } },
  Glintshoal: { biomes: SURFACE, ground: ['stream', 'lake', 'gravel'], group: [8, 30], hours: ALL_DAY, reacts: 'flee' },
  Pebblefin: { biomes: ['forest', 'canyon', 'snow'], ground: ['gravel', 'stream', 'pool'], group: [1, 4], hours: ALL_DAY, reacts: { Pebblefin: 'flee', Weirpike: 'defend' } },
  Paddlebill: { biomes: SURFACE, ground: ['lake'], group: [4, 12], hours: ['dawn', 'day', 'dusk'], reacts: 'flee' },
}

/** How `form` of `family` takes the player: one of REACTIONS. */
export function reactionOf(family, form) {
  const H = HABITATS[family]
  if (!H) throw new Error(`reactionOf: no habitat for ${family}`)
  if (typeof H.reacts === 'string') return H.reacts
  const r = H.reacts[form]
  if (!r) throw new Error(`reactionOf: ${family} has no reaction for ${form}`)
  return r
}
