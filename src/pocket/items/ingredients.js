// Wild ingredients, one or two per plant of the island and the coast, caverns and ruins. design/pocket/systems/brewing.md.
// [id, name, biomes, site, rarity, traits, source, lore, icon]. `source` names the flora id or picture it comes from.

export const TRAITS = ['Fire', 'Water', 'Flora', 'Stone', 'Wind', 'Frost', 'Venom', 'Gloom', 'Sinew', 'vital', 'bracing', 'soothing', 'drowsy', 'luminous', 'binding']
export const SITES = ['plant', 'water', 'rock', 'ruin', 'wreck', 'cave', 'shore']
export const RARITY = { common: { value: 3, weight: 10 }, uncommon: { value: 6, weight: 4 }, rare: { value: 12, weight: 1 } }

const S = ['snow', 'forest', 'jungle', 'swamp', 'canyon', 'desert']

const RAW = [
  // forest
  ['moonbell', 'moonbell', ['forest'], 'plant', 'common', { soothing: 2, luminous: 1 }, 'moonbell', 'Blue bells that hold the day\'s last light; Leafkin tuck them in cradles.', 'a cluster of pale blue bell-shaped flowers on a curved stem, faintly glowing'],
  ['antler-bud', 'antler bud', ['forest'], 'plant', 'uncommon', { vital: 2, Flora: 1 }, 'antlerbush-1', 'The velvet buds of an antlerbush; deer strip them in spring, and so do healers.', 'a velvety branching bud like a small antler, green-gold and furred'],
  ['fern-heart', 'fern heart', ['forest'], 'plant', 'common', { Flora: 2, vital: 1 }, 'fern', 'The tight green coil at a fern\'s centre, bitter and clean.', 'a tightly coiled fern crozier, bright green'],
  ['pine-pitch', 'pine pitch', ['forest', 'snow'], 'plant', 'common', { binding: 2, Fire: 1 }, 'pine', 'Amber resin that burns hot and sticks to everything; the flare gun\'s charge is bound with it.', 'a glossy amber blob of hardened resin clinging to a flake of bark'],
  ['agaric-cap', 'agaric cap', ['forest'], 'plant', 'uncommon', { Venom: 2, drowsy: 1 }, 'forest-floor', 'A red cap with white warts. It dulls a creature\'s temper and a human\'s sense.', 'a bright red mushroom cap dotted with white warts, whole with its stem'],
  ['ironroot', 'ironroot', ['forest'], 'plant', 'uncommon', { bracing: 2, Stone: 1 }, 'oak-trunk-3', 'A knotted oak root, hard as the ground it grips.', 'a knotted dark root with grey mineral crust'],
  ['oak-gall', 'oak gall', ['forest'], 'plant', 'common', { binding: 1, Gloom: 1 }, 'oak-trunk-3', 'A hard brown ball the oak grows around a wasp; ink and tonic both come from it.', 'a round hard brown gall with a pinhole, on a twig'],
  ['thistle-seed', 'thistle seed', ['forest', 'canyon'], 'plant', 'common', { bracing: 1, Wind: 1 }, 'thistle', 'Downy seed-heads that ride any breeze.', 'a spiky purple thistle head going to white down'],
  // swamp
  ['pitcher-nectar', 'pitcher nectar', ['swamp'], 'plant', 'uncommon', { soothing: 1, Venom: 1 }, 'gulletwort-3', 'Sweet, sticky, and a little poisonous: the gulletwort\'s bait.', 'a green pitcher plant with a purple lip, dripping amber nectar'],
  ['mistpuff-spore', 'mistpuff spore', ['swamp'], 'plant', 'uncommon', { drowsy: 2, Wind: 1 }, 'mistpuff-1', 'The puffball releases its sleep-dust at a touch; stoppered, it keeps.', 'a grey puffball mushroom with a sealed cap of fine pale spore'],
  ['sedge-seed', 'sedge seed', ['swamp'], 'plant', 'common', { vital: 1, Water: 1 }, 'mire-sedge', 'Seeds of the mire sedge, eaten by the Mirefolk in thin years.', 'a drooping head of brown sedge seeds on a wet green blade'],
  ['cattail-fluff', 'cattail fluff', ['swamp'], 'plant', 'common', { soothing: 1, binding: 1 }, 'cattail', 'Soft grey fluff that dresses a wound and stuffs a pillow.', 'a cattail spike bursting into soft grey fluff'],
  ['mangrove-moss', 'mangrove moss', ['swamp'], 'plant', 'common', { Water: 1, Flora: 1, vital: 1 }, 'mangrove-3', 'Wet green moss from a mangrove\'s stilt roots.', 'a dripping mat of green moss on a bit of root'],
  ['drowned-splinter', 'drowned splinter', ['swamp'], 'water', 'uncommon', { Gloom: 2, binding: 1 }, 'drowned-1', 'Black wood from a drowned tree, cold in the hand and slow to rot.', 'a black water-soaked splinter of wood, slick and cold'],
  // jungle
  ['snapjaw-tooth', 'snapjaw tooth', ['jungle'], 'plant', 'uncommon', { Sinew: 2, Venom: 1 }, 'snapjaw-1', 'The hooked spines of a snapjaw plant, shed in the dry month.', 'a curved green-white thorn like a small fang'],
  ['lanternfruit', 'lanternfruit', ['jungle'], 'plant', 'uncommon', { luminous: 2, Fire: 1 }, 'lanternfruit-4', 'A fruit that glows warm orange after dusk, sweet and slightly acid.', 'a round orange fruit glowing warmly from within'],
  ['fig-sap', 'fig sap', ['jungle'], 'plant', 'common', { binding: 1, vital: 1 }, 'strangler-proc', 'Milky sap from a strangler fig; it seals what it touches.', 'a curl of dried milky sap on grey fig bark'],
  ['orchid-nectar', 'orchid nectar', ['jungle'], 'plant', 'uncommon', { soothing: 2, Flora: 1 }, 'orchid', 'A drop from the throat of a canopy orchid; calming to creatures.', 'a magenta orchid bloom with a bead of clear nectar in its throat'],
  ['plunge-moss', 'plunge moss', ['jungle'], 'water', 'common', { Water: 2, bracing: 1 }, 'palm-proc', 'A moss that holds air in its fronds; divers chew it before a long dive.', 'a bubble-studded clump of silver-green moss'],
  // desert
  ['wellbarrel-pulp', 'wellbarrel pulp', ['desert'], 'plant', 'common', { Water: 2, vital: 1 }, 'wellbarrel-1', 'The cool wet heart of a wellbarrel cactus: a day\'s water in a fist.', 'a split barrel cactus showing wet pale green flesh'],
  ['saltspire-crystal', 'saltspire crystal', ['desert'], 'rock', 'common', { Stone: 2, bracing: 1 }, 'saltspire-4', 'White crystals that crust a saltspire; for curing and for taste.', 'a cluster of white salt crystals'],
  ['candelabra-resin', 'candelabra resin', ['desert'], 'plant', 'uncommon', { Fire: 2, binding: 1 }, 'candelabra-1', 'A red resin that warms the hand it sits in.', 'a red-orange lump of hardened resin with a waxy shine'],
  ['date', 'date', ['desert', 'canyon'], 'plant', 'common', { vital: 2, Sinew: 1 }, 'date-palm', 'Sweet, dense, and the surest food in the desert.', 'a cluster of glossy brown dates'],
  ['dust-bloom', 'dust bloom', ['desert'], 'plant', 'common', { Wind: 1, Fire: 1 }, 'desert', 'A dry flower that blooms only in the hot wind and crumbles when picked.', 'a papery yellow flower, dry and crumbling'],
  // canyon
  ['juniper-berry', 'juniper berry', ['canyon', 'snow'], 'plant', 'common', { bracing: 2, Wind: 1 }, 'juniper-2', 'Blue-black berries, sharp and resinous.', 'a sprig of silver-blue juniper berries'],
  ['stonecup-rind', 'stonecup rind', ['canyon'], 'plant', 'uncommon', { Stone: 2, Water: 1 }, 'stonecup-1', 'The hard cup of a stonecup holds rainwater for weeks.', 'a grey stone-hard cup-shaped plant holding a little water'],
  ['ladder-vine-fibre', 'ladder vine fibre', ['canyon'], 'plant', 'uncommon', { Sinew: 2, binding: 1 }, 'ladder-vine', 'Cord-strong fibre from the vine that climbs the mesa walls.', 'a twist of tough green-brown fibre cord'],
  ['aerie-down', 'aerie down', ['canyon'], 'rock', 'uncommon', { Wind: 2, soothing: 1 }, 'cliff-nests', 'Soft down from abandoned cliff aeries.', 'a tuft of soft grey-white down on a ledge of red rock'],
  ['red-clay', 'red clay', ['canyon', 'desert'], 'rock', 'common', { Stone: 1, binding: 2 }, 'canyon', 'Fine red clay that sets hard; mixes into poultices.', 'a lump of damp red clay with a thumbprint'],
  // snow
  ['snowcandle-wool', 'snowcandle wool', ['snow'], 'plant', 'uncommon', { Frost: 2, luminous: 1 }, 'snowcandle-1', 'The pale wick of a snowcandle; it gleams after dark.', 'a pale furred tuft glowing faintly blue-white'],
  ['frostbell', 'frostbell', ['snow'], 'plant', 'common', { Frost: 2, soothing: 1 }, 'frostbell', 'A blue bell that rings under ice; the Bonewardens lay it on the dead.', 'a pale blue bell-shaped flower rimed with frost'],
  ['bristlecone-needle', 'bristlecone needle', ['snow'], 'plant', 'common', { bracing: 2, Frost: 1 }, 'bristlecone-1', 'Needles from the oldest trees on the island.', 'a bundle of stiff dark needles with a pale resin tip'],
  ['glacier-lichen', 'glacier lichen', ['snow'], 'rock', 'uncommon', { Frost: 1, vital: 1, Gloom: 1 }, 'snow', 'A grey-green lichen from the glacier edge; slow, patient, and bitter.', 'a grey-green leafy lichen on a pale rock fragment'],
  ['meltwater-ice', 'meltwater ice', ['snow'], 'water', 'common', { Water: 1, Frost: 1 }, 'snow', 'Ice from a spring that never quite freezes.', 'a clear cloudy chunk of ice with a trapped bubble'],
  // caverns
  ['glowcap-gill', 'glowcap gill', ['caverns'], 'cave', 'common', { luminous: 2, Gloom: 1 }, 'glowcap', 'The gill of a cave glowcap, steady blue-green.', 'a mushroom gill strip glowing blue-green'],
  ['pale-root', 'pale root', ['caverns'], 'cave', 'uncommon', { Gloom: 2, vital: 1 }, 'pale-root', 'A white root that never saw light and lives through anything.', 'a long white root with fine rootlets'],
  ['rimecap', 'rimecap', ['caverns'], 'cave', 'uncommon', { Frost: 2, Gloom: 1 }, 'rimecap', 'A frosted cap from the cold deeps.', 'a small pale mushroom cap crusted with frost crystals'],
  ['cave-moss', 'cave moss', ['caverns'], 'cave', 'common', { Stone: 1, Water: 1, soothing: 1 }, 'cave', 'Damp moss from a dripping wall.', 'a dripping green-black pad of moss on rock'],
  // coast
  ['kelp-ribbon', 'kelp ribbon', ['coast'], 'shore', 'common', { Water: 2, Sinew: 1 }, 'coast', 'Long brown ribbons washed up after a storm.', 'a coil of wet brown kelp ribbon'],
  ['samphire', 'samphire', ['coast'], 'shore', 'common', { vital: 1, bracing: 1 }, 'coast', 'Salt-green shoots from the tide line.', 'a handful of fleshy green samphire shoots'],
  ['sea-salt', 'sea salt', ['coast'], 'shore', 'common', { Water: 1, Stone: 1 }, 'coast', 'Grey crystals scraped from the rocks at high tide.', 'a heap of coarse grey sea salt'],
  ['tideglass', 'tideglass', ['coast'], 'shore', 'rare', { luminous: 1, Water: 1, Wind: 1 }, 'coast', 'A shard of wave-smoothed glass that holds a little light.', 'a smooth frosted green glass pebble with a faint inner glow'],
  ['wreck-brass', 'wreck brass', ['coast'], 'wreck', 'uncommon', { Fire: 1, Stone: 1, binding: 1 }, 'wrecks', 'Green brass fittings from a ship\'s wreck; the flare gun\'s barrel is cast from it.', 'a green-crusted brass fitting, a hinge and a rivet fused together'],
  // ruins
  ['nitre-crust', 'nitre crust', S, 'ruin', 'uncommon', { Fire: 2, Stone: 1 }, 'ruins', 'White crust that blooms on old masonry; the flare gun\'s charge burns on it.', 'a white crusted flake of nitre on a piece of old masonry'],
]

export const INGREDIENTS = RAW.map(([id, name, biomes, site, rarity, traits, source, lore, icon]) => ({
  id, name, kind: 'ingredient', biomes, site, rarity, traits, source, lore, icon, value: RARITY[rarity].value,
}))
