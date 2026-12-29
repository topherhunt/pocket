// Where each family lives, when it's out and how it takes you, design/pocket/wildlife/habitats.md.
// scripts/check-wild-creatures.mjs holds it to the doc and the roster.

import { BIOMES } from './biomes.js'

export const HOURS = { dawn: [5, 8], day: [8, 17], dusk: [17, 20], night: [20, 5] }
export const ALL_DAY = ['dawn', 'day', 'dusk', 'night']
export const REACTIONS = ['flee', 'stalk', 'ignore', 'display', 'defend'] // bible §6, principle 7
export const TIER_ORDER = ['H', 'C', 'S', 'F', 'A']

// Each ground is a signal the spawn rule reads at a point (src/pocket/spawn.js GROUND_FIT). `stream` and `still`
// are in the water; a family whose grounds are all water swims, and an `amphibious` one lives on the bank and swims for fun, for that share of its waypoints: one share for the family, or one per form that swims.
export const GROUNDS = {
  open: 'few or no trees on gentle ground: clearings, meadows, flats, dunes, snowfields',
  edge: 'where the wood thins into the open: glade and treeline edges, hedgerows, thickets',
  wood: 'under the trees: forest floor, canopy, hummocks',
  bank: 'dry ground within 30 m of fresh water: banks, mudbanks, oasis edges',
  stream: 'in a river or stream',
  still: 'in a lake or pond: black water, meltwater, oases',
  steep: 'cliffs, ledges, rims and crags',
  high: 'the upper ground, toward and over the snow line',
  far: 'the wilds farthest from coast, road and village',
  cave: 'the caverns, nearer the mouths',
  depths: 'the caverns, deep under the massif',
}
export const WATER = ['stream', 'still']
export const WOODED = ['forest', 'jungle', 'swamp'] // the biomes where `edge` and `wood` can be found

export const SURFACE = BIOMES.map((b) => b.id)
export const UNSEEN = ['Lastwarden'] // on the roster, never in the wild

// `forms` are the roster's stages and tiers. `ground` is where it's found, first most likely. `reacts` is one reaction
// for the family, or one per form where the stages differ. `led` is the form that heads a group, never more than one
// of it. `nest` is the ground its eggs are laid on, absent for a family that bears live young. `diet` is 'herb' or 'pred'
// and `active` the regime the family belongs to, 'day' or 'night' (spawn.md, Day and night); every form takes its family's.
const ANY = SURFACE
export const HABITATS = {
  // forest
  Bowerstag: { forms: { Sproutfawn: 'H', Bowerstag: 'S', Thornking: 'F' }, biomes: ['forest'], ground: ['open', 'edge'], group: [3, 8], led: 'Thornking', hours: ['dawn', 'dusk'], diet: 'herb', active: 'day', reacts: { Sproutfawn: 'flee', Bowerstag: 'flee', Thornking: 'display' } },
  Puffcap: { forms: { Puffcap: 'H', Capstalker: 'C', Rotcrown: 'F' }, biomes: ['forest'], ground: ['wood', 'bank'], group: [1, 3], hours: ['dusk', 'night'], diet: 'pred', active: 'night', reacts: { Puffcap: 'ignore', Capstalker: 'stalk', Rotcrown: 'defend' }, nest: ['wood'] },
  Bristleback: { forms: { Bristlet: 'H', Ironhide: 'F' }, biomes: ['forest'], ground: ['wood', 'edge'], group: [3, 6], led: 'Ironhide', hours: ['dawn', 'day'], diet: 'herb', active: 'day', reacts: { Bristlet: 'flee', Ironhide: 'defend' } },
  Greymane: { forms: { Greypup: 'H', Duskmane: 'S' }, biomes: ['forest'], ground: ['wood', 'edge', 'open'], group: [3, 6], led: 'Duskmane', hours: ['dusk', 'night'], diet: 'pred', active: 'night', reacts: 'stalk' },
  Bladewing: { forms: { Downling: 'H', Bladewing: 'S' }, biomes: ['forest'], ground: ['edge', 'open'], group: [1, 1], hours: ['dawn', 'day'], diet: 'pred', active: 'day', reacts: { Downling: 'flee', Bladewing: 'stalk' }, nest: ['edge', 'steep'] },
  Foxmoth: { forms: { Foxmoth: 'C', Nightvane: 'F' }, biomes: ['forest'], ground: ['open', 'edge', 'wood'], group: [1, 4], hours: ['dusk', 'night'], diet: 'pred', active: 'night', reacts: { Foxmoth: 'ignore', Nightvane: 'stalk' }, nest: ['wood'] },
  Weirwright: { forms: { Brookrunner: 'C', Weirwright: 'S' }, biomes: ['forest'], amphibious: 0.5, ground: ['bank', 'stream'], group: [1, 3], led: 'Weirwright', hours: ['dawn', 'dusk', 'night'], diet: 'herb', active: 'night', reacts: { Brookrunner: 'flee', Weirwright: 'defend' } },
  Emberwick: { forms: { Emberwick: 'C' }, biomes: ['forest'], ground: ['open', 'edge'], group: [6, 20], hours: ['night'], diet: 'herb', active: 'night', reacts: 'ignore', nest: ['open', 'edge'] },
  Stumpowl: { forms: { Stumpowl: 'C' }, biomes: ['forest'], ground: ['wood'], group: [1, 1], hours: ['dusk', 'night'], diet: 'herb', active: 'night', reacts: 'ignore', nest: ['wood'] },
  Sapweaver: { forms: { Sapweaver: 'S' }, biomes: ['forest'], ground: ['wood', 'edge'], group: [1, 1], hours: ALL_DAY, diet: 'pred', active: 'night', reacts: 'stalk', nest: ['wood'] },
  Rootcrawler: { forms: { Rootcrawler: 'F' }, biomes: ['forest'], ground: ['bank', 'far'], group: [1, 1], hours: ALL_DAY, diet: 'pred', active: 'night', reacts: 'stalk', nest: ['far', 'bank'] },
  Thistlehog: { forms: { Thistlehog: 'C' }, biomes: ['forest'], ground: ['edge', 'wood'], group: [1, 2], hours: ['dusk', 'night'], diet: 'herb', active: 'night', reacts: 'defend' },
  Grovebearer: { forms: { Grovebearer: 'A' }, biomes: ['forest'], ground: ['far', 'wood'], group: [1, 1], hours: ALL_DAY, diet: 'herb', active: 'day', reacts: 'ignore', nest: ['wood', 'far'] },
  // swamp
  Bogcrusher: { forms: { Mudnip: 'H', Mirebastion: 'F' }, biomes: ['swamp'], ground: ['bank'], group: [1, 3], led: 'Mirebastion', hours: ALL_DAY, diet: 'herb', active: 'day', reacts: { Mudnip: 'flee', Mirebastion: 'defend' }, nest: ['bank'] },
  Gulletbloom: { forms: { Pitcherjaw: 'C', Gulletbloom: 'S', Mawgarden: 'F' }, biomes: ['swamp'], ground: ['wood', 'edge', 'bank'], group: [1, 2], hours: ALL_DAY, diet: 'pred', active: 'night', reacts: { Pitcherjaw: 'ignore', Gulletbloom: 'display', Mawgarden: 'stalk' }, nest: ['bank'] },
  Lanternmaw: { forms: { Fenlure: 'H', Wispmother: 'S' }, biomes: ['swamp'], ground: ['bank', 'still'], group: [1, 1], hours: ['dusk', 'night'], diet: 'pred', active: 'night', reacts: { Fenlure: 'ignore', Wispmother: 'stalk' }, nest: ['still', 'bank'] },
  Dirgetoad: { forms: { Bogpip: 'H', Dirgetoad: 'F' }, biomes: ['swamp'], amphibious: 0.6, ground: ['still', 'bank'], group: [2, 8], hours: ['dusk', 'night'], diet: 'pred', active: 'night', reacts: { Bogpip: 'flee', Dirgetoad: 'defend' }, nest: ['still'] },
  Fevercloud: { forms: { Mirenymph: 'H', Fevercloud: 'F' }, biomes: ['swamp'], ground: ['still', 'open'], group: [2, 6], hours: ['dusk', 'night'], diet: 'pred', active: 'night', reacts: { Mirenymph: 'flee', Fevercloud: 'stalk' }, nest: ['still'] },
  Murkeel: { forms: { Murkling: 'H', Gravemaw: 'F' }, biomes: ['swamp'], ground: ['stream', 'still'], group: [1, 2], hours: ['dawn', 'dusk', 'night'], diet: 'pred', active: 'night', reacts: { Murkling: 'flee', Gravemaw: 'stalk' }, nest: ['still', 'stream'] },
  Sedgeback: { forms: { Sedgecalf: 'C', Sedgeback: 'S' }, biomes: ['swamp'], ground: ['open', 'bank'], group: [3, 8], hours: ['dawn', 'day', 'dusk'], diet: 'herb', active: 'day', reacts: 'flee' },
  Reedpiper: { forms: { Reedpiper: 'C' }, biomes: ['swamp'], ground: ['bank', 'still'], group: [4, 12], hours: ['dawn', 'day', 'dusk'], diet: 'herb', active: 'day', reacts: 'flee', nest: ['still'] },
  Skimmerstrider: { forms: { Skimmerstrider: 'C' }, biomes: ['swamp'], ground: ['still'], group: [3, 10], hours: ALL_DAY, diet: 'herb', active: 'day', reacts: 'ignore', nest: ['still'] },
  Peatling: { forms: { Peatling: 'C' }, biomes: ['swamp'], ground: ['open', 'edge'], group: [1, 3], hours: ALL_DAY, diet: 'herb', active: 'day', reacts: 'flee', nest: ['bank', 'wood'] },
  Fogwing: { forms: { Fogwing: 'S' }, biomes: ['swamp'], ground: ['open', 'edge'], group: [1, 1], hours: ['night'], diet: 'herb', active: 'night', reacts: 'ignore', nest: ['wood'] },
  Cinderbog: { forms: { Cinderbog: 'S' }, biomes: ['swamp'], ground: ['bank', 'open'], group: [1, 1], hours: ALL_DAY, diet: 'herb', active: 'day', reacts: 'defend', nest: ['open', 'bank'] },
  Morrowmaw: { forms: { Morrowmaw: 'A' }, biomes: ['swamp'], ground: ['still', 'far'], group: [1, 1], hours: ALL_DAY, diet: 'herb', active: 'day', reacts: 'ignore', nest: ['still'], lair: 'pool' },
  // jungle
  Greatcoil: { forms: { Coilet: 'H', Vinecoil: 'S', Greatcoil: 'A' }, biomes: ['jungle'], ground: ['wood', 'bank'], group: [1, 1], hours: ALL_DAY, diet: 'pred', active: 'day', reacts: { Coilet: 'flee', Vinecoil: 'stalk', Greatcoil: 'display' }, nest: ['bank'] },
  Nightpelt: { forms: { Dapplekit: 'H', Nightpelt: 'F' }, biomes: ['jungle'], ground: ['bank', 'wood'], group: [1, 1], hours: ['dusk', 'night'], diet: 'pred', active: 'night', reacts: { Dapplekit: 'flee', Nightpelt: 'stalk' } },
  Gravelfist: { forms: { Chitter: 'H', Gravelfist: 'F' }, biomes: ['jungle'], ground: ['wood', 'edge'], group: [4, 10], hours: ['dawn', 'day', 'dusk'], diet: 'herb', active: 'day', reacts: { Chitter: 'flee', Gravelfist: 'defend' } },
  Jewelback: { forms: { Dartlet: 'H', Gemtyrant: 'S' }, biomes: ['jungle'], ground: ['wood', 'bank'], group: [1, 3], hours: ['day'], diet: 'herb', active: 'day', reacts: { Dartlet: 'ignore', Gemtyrant: 'display' }, nest: ['wood', 'bank'] },
  Tuskbeetle: { forms: { Grubling: 'H', Tuskbeetle: 'F' }, biomes: ['jungle'], ground: ['wood', 'edge'], group: [1, 3], hours: ALL_DAY, diet: 'herb', active: 'day', reacts: { Grubling: 'ignore', Tuskbeetle: 'display' }, nest: ['wood'] },
  Blossomlance: { forms: { Glintbeak: 'C', Petalwyrm: 'S' }, biomes: ['jungle'], ground: ['edge', 'open'], group: [1, 2], hours: ['dawn', 'day'], diet: 'herb', active: 'day', reacts: 'defend', nest: ['edge'] },
  Gorgemaw: { forms: { Rivermaw: 'C', Gorgemaw: 'F' }, biomes: ['jungle'], ground: ['stream', 'still'], group: [1, 2], hours: ALL_DAY, diet: 'pred', active: 'day', reacts: { Rivermaw: 'ignore', Gorgemaw: 'stalk' }, nest: ['bank'] },
  Cutterswarm: { forms: { Cutterswarm: 'C' }, biomes: ['jungle'], ground: ['wood', 'edge'], group: [1, 1], hours: ['day'], diet: 'herb', active: 'day', reacts: 'defend', nest: ['wood'] },
  Bloomsloth: { forms: { Bloomsloth: 'C' }, biomes: ['jungle'], ground: ['wood'], group: [1, 1], hours: ALL_DAY, diet: 'herb', active: 'day', reacts: 'ignore' },
  Kitefrog: { forms: { Kitefrog: 'C' }, biomes: ['jungle'], ground: ['wood', 'edge'], group: [2, 5], hours: ['dawn', 'day', 'dusk'], diet: 'herb', active: 'day', reacts: 'flee', nest: ['wood'] },
  Fallback: { forms: { Fallback: 'S' }, biomes: ['jungle'], ground: ['bank', 'stream'], group: [1, 2], hours: ALL_DAY, diet: 'herb', active: 'day', reacts: 'ignore' },
  Strangler: { forms: { Strangler: 'F' }, biomes: ['jungle'], ground: ['wood', 'far'], group: [1, 1], hours: ['night'], diet: 'pred', active: 'night', reacts: 'stalk', nest: ['wood', 'far'] },
  // desert
  Dunemaw: { forms: { Sandfry: 'H', Siftworm: 'S', Dunemaw: 'F' }, biomes: ['desert'], ground: ['open', 'far'], group: [1, 2], hours: ALL_DAY, diet: 'pred', active: 'day', reacts: { Sandfry: 'flee', Siftworm: 'stalk', Dunemaw: 'stalk' }, nest: ['open'] },
  Sunwake: { forms: { Ashwing: 'C', Sunwake: 'S', Solarch: 'F' }, biomes: ['desert'], ground: ['open', 'steep'], group: [1, 4], hours: ['day'], diet: 'pred', active: 'day', reacts: { Ashwing: 'ignore', Sunwake: 'stalk', Solarch: 'display' }, nest: ['steep'] },
  Glassclaw: { forms: { Stinglet: 'H', Glassclaw: 'F' }, biomes: ['desert'], ground: ['steep', 'open'], group: [1, 2], hours: ['night'], diet: 'pred', active: 'night', reacts: { Stinglet: 'flee', Glassclaw: 'stalk' }, nest: ['open'] },
  Thornmaw: { forms: { Thornlet: 'H', Gilamaw: 'F' }, biomes: ['desert'], ground: ['open', 'steep'], group: [1, 2], hours: ['dawn', 'dusk'], diet: 'herb', active: 'day', reacts: { Thornlet: 'display', Gilamaw: 'defend' }, nest: ['open'] },
  Cinderfox: { forms: { Kindlekit: 'H', Pyrefox: 'S' }, biomes: ['desert'], ground: ['open'], group: [1, 4], hours: ['dusk', 'night'], diet: 'pred', active: 'night', reacts: { Kindlekit: 'flee', Pyrefox: 'stalk' } },
  Sunscarab: { forms: { Sunmite: 'H', Sunscarab: 'C' }, biomes: ['desert'], ground: ['open'], group: [1, 3], hours: ['day'], diet: 'herb', active: 'day', reacts: { Sunmite: 'ignore', Sunscarab: 'defend' }, nest: ['open'] },
  Saltdromad: { forms: { Dromling: 'C', Saltdromad: 'S' }, biomes: ['desert'], ground: ['open', 'far'], group: [3, 10], hours: ['dawn', 'day', 'dusk'], diet: 'herb', active: 'day', reacts: 'flee' },
  Sandray: { forms: { Sandray: 'C' }, biomes: ['desert'], ground: ['open'], group: [1, 4], hours: ['dawn'], diet: 'herb', active: 'day', reacts: 'ignore', nest: ['open'] },
  Pitmaw: { forms: { Pitmaw: 'C' }, biomes: ['desert'], ground: ['open'], group: [1, 1], hours: ALL_DAY, diet: 'pred', active: 'night', reacts: 'defend', nest: ['open'] },
  Wellshell: { forms: { Wellshell: 'S' }, biomes: ['desert'], ground: ['bank', 'open'], group: [1, 2], hours: ALL_DAY, diet: 'herb', active: 'day', reacts: 'ignore', nest: ['bank'] },
  Mirajack: { forms: { Mirajack: 'F' }, biomes: ['desert'], ground: ['open', 'steep', 'far'], group: [1, 3], hours: ['dusk', 'night'], diet: 'pred', active: 'night', reacts: 'stalk' },
  Kilnback: { forms: { Kilnback: 'A' }, biomes: ['desert'], ground: ['open', 'far'], group: [1, 1], hours: ['day'], diet: 'herb', active: 'day', reacts: 'display', nest: ['far', 'open'] },
  // canyon
  Strider: { forms: { Stridekit: 'H', Strider: 'S' }, biomes: ['canyon', 'forest'], ground: ['steep', 'high'], group: [1, 2], hours: ['dawn', 'day'], diet: 'pred', active: 'day', reacts: { Stridekit: 'flee', Strider: 'stalk' }, nest: ['steep'] },
  Emberkite: { forms: { Flickerdraco: 'C', Emberkite: 'S', Cinderwyrm: 'F' }, biomes: ['canyon'], ground: ['steep', 'open'], group: [1, 3], hours: ['day'], diet: 'pred', active: 'day', reacts: { Flickerdraco: 'flee', Emberkite: 'ignore', Cinderwyrm: 'stalk' }, nest: ['steep'] },
  Ironhorn: { forms: { Cragkid: 'H', Ironhorn: 'F' }, biomes: ['canyon'], ground: ['steep', 'high'], group: [3, 8], led: 'Ironhorn', hours: ['dawn', 'day', 'dusk'], diet: 'herb', active: 'day', reacts: { Cragkid: 'flee', Ironhorn: 'display' } },
  Dustcoil: { forms: { Rattle: 'H', Sandhydra: 'F' }, biomes: ['canyon'], ground: ['steep', 'open'], group: [1, 1], hours: ['dawn'], diet: 'pred', active: 'day', reacts: { Rattle: 'display', Sandhydra: 'stalk' }, nest: ['steep'] },
  Echowing: { forms: { Slotbat: 'H', Echowing: 'S' }, biomes: ['canyon'], ground: ['steep', 'cave'], group: [3, 12], hours: ['dusk', 'night'], diet: 'pred', active: 'night', reacts: { Slotbat: 'flee', Echowing: 'stalk' } },
  Geodeback: { forms: { Geodlet: 'H', Amethrone: 'F' }, biomes: ['canyon'], ground: ['steep', 'open'], group: [1, 2], hours: ALL_DAY, diet: 'herb', active: 'day', reacts: 'ignore', nest: ['steep', 'open'] },
  Hoodoo: { forms: { Pebblekin: 'C', Hoodoo: 'S' }, biomes: ['canyon'], ground: ['open', 'steep'], group: [1, 4], hours: ALL_DAY, diet: 'pred', active: 'night', reacts: 'stalk', nest: ['steep'] },
  Cliffscuttle: { forms: { Cliffscuttle: 'C' }, biomes: ['canyon'], ground: ['steep'], group: [4, 12], hours: ['day'], diet: 'herb', active: 'day', reacts: 'ignore', nest: ['steep'] },
  Dustdevil: { forms: { Dustdevil: 'C' }, biomes: ['canyon'], ground: ['open'], group: [1, 1], hours: ['day'], diet: 'herb', active: 'day', reacts: 'ignore', nest: ['open'] },
  Ochrelynx: { forms: { Ochrelynx: 'S' }, biomes: ['canyon'], ground: ['steep', 'far'], group: [1, 1], hours: ['dusk', 'night'], diet: 'pred', active: 'night', reacts: 'stalk' },
  Cinderhound: { forms: { Cinderhound: 'F' }, biomes: ['canyon'], ground: ['open', 'steep', 'far'], group: [3, 6], hours: ['dusk', 'night'], diet: 'pred', active: 'night', reacts: 'stalk' },
  Gyreking: { forms: { Gyreking: 'A' }, biomes: ['canyon'], ground: ['high', 'steep'], group: [1, 1], hours: ['day'], diet: 'herb', active: 'day', reacts: 'display', nest: ['high', 'steep'] },
  // snow
  Galecrest: { forms: { Rimefinch: 'C', Galecrest: 'S', Aurorawing: 'F' }, biomes: ['snow'], ground: ['high', 'steep', 'open'], group: [1, 6], hours: ['day'], diet: 'pred', active: 'day', reacts: { Rimefinch: 'flee', Galecrest: 'stalk', Aurorawing: 'display' }, nest: ['steep', 'high'] },
  Shardback: { forms: { Pebblepup: 'H', Avalanche: 'F' }, biomes: ['snow'], ground: ['steep', 'high'], group: [1, 2], hours: ALL_DAY, diet: 'herb', active: 'day', reacts: { Pebblepup: 'flee', Avalanche: 'ignore' }, nest: ['steep'] },
  Glacite: { forms: { Rimeling: 'H', Shardreaper: 'S' }, biomes: ['snow'], ground: ['high', 'steep'], group: [1, 2], hours: ALL_DAY, diet: 'pred', active: 'day', reacts: { Rimeling: 'ignore', Shardreaper: 'stalk' }, nest: ['high'] },
  Peakstalker: { forms: { Snowcub: 'H', Peakstalker: 'F' }, biomes: ['snow'], ground: ['high', 'steep', 'far'], group: [1, 1], hours: ['dawn', 'dusk', 'night'], diet: 'pred', active: 'night', reacts: { Snowcub: 'flee', Peakstalker: 'stalk' } },
  Floeseal: { forms: { Floepup: 'H', Bergtusk: 'F' }, biomes: ['snow'], amphibious: { Floepup: 0.5 }, ground: ['still', 'bank', 'cave'], group: [2, 6], hours: ALL_DAY, diet: 'herb', active: 'day', reacts: { Floepup: 'flee', Bergtusk: 'defend' }, nest: ['bank', 'still'] },
  Rimehorn: { forms: { Shagcalf: 'H', Rimehorn: 'S' }, biomes: ['snow'], ground: ['open', 'high'], group: [3, 8], hours: ['dawn', 'day', 'dusk'], diet: 'herb', active: 'day', reacts: { Shagcalf: 'flee', Rimehorn: 'defend' } },
  Whiteout: { forms: { Pallid: 'C', Whiteout: 'S' }, biomes: ['snow'], ground: ['open', 'high', 'far'], group: [1, 2], hours: ['night'], diet: 'pred', active: 'night', reacts: 'stalk', nest: ['far'] },
  Drifthare: { forms: { Drifthare: 'C' }, biomes: ['snow'], ground: ['open'], group: [1, 3], hours: ['dawn', 'dusk', 'night'], diet: 'herb', active: 'night', reacts: 'flee' },
  Icewisp: { forms: { Icewisp: 'C' }, biomes: ['snow'], ground: ['open', 'high'], group: [3, 10], hours: ALL_DAY, diet: 'herb', active: 'day', reacts: 'ignore', nest: ['high', 'open'] },
  Rimeworm: { forms: { Rimeworm: 'C' }, biomes: ['snow'], ground: ['high', 'open'], group: [1, 2], hours: ALL_DAY, diet: 'pred', active: 'night', reacts: 'stalk', nest: ['high'] },
  Rimebear: { forms: { Rimebear: 'F' }, biomes: ['snow'], ground: ['far', 'cave', 'high'], group: [1, 1], hours: ALL_DAY, diet: 'pred', active: 'night', reacts: 'defend' },
  Hoarfather: { forms: { Hoarfather: 'A' }, biomes: ['snow'], ground: ['high', 'far'], group: [1, 1], hours: ['dawn', 'day', 'dusk'], diet: 'herb', active: 'day', reacts: 'ignore', nest: ['high', 'far'] },
  // caverns
  Lumenmoth: { forms: { Glimmergrub: 'H', Lumenmoth: 'C', Lumenbell: 'F' }, biomes: ANY, ground: ['cave', 'depths'], group: [2, 8], hours: ALL_DAY, diet: 'herb', active: 'day', reacts: 'ignore', nest: ['cave'] },
  Lightdrinker: { forms: { Quartzling: 'C', Prismwalker: 'S', Lightdrinker: 'F' }, biomes: ANY, ground: ['depths', 'cave'], group: [1, 3], hours: ALL_DAY, diet: 'pred', active: 'night', reacts: { Quartzling: 'ignore', Prismwalker: 'display', Lightdrinker: 'stalk' }, nest: ['depths'] },
  Grottoclaw: { forms: { Blindclaw: 'H', Geodeclaw: 'S' }, biomes: ANY, ground: ['cave', 'depths'], group: [1, 4], hours: ALL_DAY, diet: 'herb', active: 'day', reacts: { Blindclaw: 'flee', Geodeclaw: 'defend' }, nest: ['cave'] },
  Hollowstalker: { forms: { Murmur: 'H', Hollowstalker: 'F' }, biomes: ANY, ground: ['depths', 'cave'], group: [1, 3], hours: ALL_DAY, diet: 'pred', active: 'night', reacts: { Murmur: 'flee', Hollowstalker: 'stalk' }, nest: ['depths'] },
  Deepolm: { forms: { Olmling: 'H', Deepolm: 'F' }, biomes: ANY, ground: ['cave', 'depths'], group: [1, 3], hours: ALL_DAY, diet: 'herb', active: 'day', reacts: 'ignore', nest: ['depths'] },
  Abyssweaver: { forms: { Silkling: 'H', Abyssweaver: 'S' }, biomes: ANY, ground: ['depths', 'cave'], group: [1, 4], led: 'Abyssweaver', hours: ALL_DAY, diet: 'pred', active: 'night', reacts: { Silkling: 'flee', Abyssweaver: 'stalk' }, nest: ['depths'] },
  Deepdelver: { forms: { Tunnelkit: 'C', Deepdelver: 'S' }, biomes: ANY, ground: ['cave', 'depths'], group: [1, 2], hours: ALL_DAY, diet: 'herb', active: 'day', reacts: { Tunnelkit: 'flee', Deepdelver: 'defend' } },
  Dripfang: { forms: { Dripfang: 'C' }, biomes: ANY, ground: ['cave', 'depths'], group: [1, 3], hours: ALL_DAY, diet: 'pred', active: 'night', reacts: 'stalk', nest: ['cave'] },
  Chimeworm: { forms: { Chimeworm: 'C' }, biomes: ANY, ground: ['cave', 'depths'], group: [3, 10], hours: ALL_DAY, diet: 'herb', active: 'day', reacts: 'ignore', nest: ['cave', 'depths'] },
  Mycelid: { forms: { Mycelid: 'S' }, biomes: ANY, ground: ['cave', 'depths'], group: [1, 1], hours: ALL_DAY, diet: 'herb', active: 'day', reacts: 'ignore', nest: ['cave'] },
  Undertow: { forms: { Undertow: 'F' }, biomes: ANY, ground: ['depths'], group: [1, 1], hours: ALL_DAY, diet: 'pred', active: 'night', reacts: 'stalk', nest: ['depths'] },
  Rimecap: { forms: { Rimecap: 'S' }, biomes: ['snow'], ground: ['cave', 'depths'], group: [1, 2], hours: ALL_DAY, diet: 'herb', active: 'day', reacts: 'ignore', nest: ['cave'] },
  // waters
  Glintshoal: { forms: { Glintshoal: 'H' }, biomes: ANY, ground: ['stream', 'still'], group: [8, 30], hours: ALL_DAY, diet: 'herb', active: 'day', reacts: 'flee', nest: ['stream'] },
  Pebblefin: { forms: { Pebblefin: 'H', Weirpike: 'S' }, biomes: ['snow', 'forest', 'canyon'], ground: ['stream', 'still'], group: [1, 4], hours: ALL_DAY, diet: 'herb', active: 'day', reacts: { Pebblefin: 'flee', Weirpike: 'defend' }, nest: ['stream'] },
  Paddlebill: { forms: { Paddlebill: 'C' }, biomes: ANY, ground: ['still'], group: [4, 12], hours: ['dawn', 'day', 'dusk'], diet: 'herb', active: 'day', reacts: 'flee', nest: ['bank'] },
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

/** The share of its waypoints `form` of `family` spends in the water, 0 for one that never swims for fun. */
export function swimShareOf(family, form) {
  const share = HABITATS[family].amphibious
  return (typeof share === 'object' ? share[form] : share) ?? 0
}

/** Whether `hour` (0..24) falls in one of `hours`. */
export function inHours(hours, hour) {
  return hours.some((h) => {
    const [a, b] = HOURS[h]
    return a < b ? hour >= a && hour < b : hour >= a || hour < b
  })
}
