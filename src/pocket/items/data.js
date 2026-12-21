// Every non-ingredient item: valuables, gear, creature items, eggs, Pocket items, brewed goods. design/pocket/systems/economy.md.
// `value` is the base coin worth; buy and sell prices derive from it in shops.js. null means never traded.

const U = (where, on, consumed, ...effects) => ({ where, on, consumed, effects })
const NONE = U('none', 'none', false, { k: 'none' })
const I = (id, name, kind, value, slot, lore, icon, use = NONE, extra = {}) => ({ id, name, kind, value, slot, lore, icon, use, ...extra })

export const KINDS = ['rust', 'moss', 'sky', 'black', 'amber', 'teal', 'violet', 'slate']

export const VALUABLES = [
  I('coin', 'coin', 'valuable', 1, 'small', 'Stamped copper from the lost fleet\'s purses, and all that the villages still agree on.', 'a small round copper coin stamped with a ship and a wave'),
  I('flint', 'flint', 'valuable', 2, 'small', 'A grey stone that bites a spark from steel. Every pocket has one.', 'a grey knapped flint flake with a sharp edge'),
  I('bog-iron', 'bog iron', 'valuable', 5, 'small', 'Rust-brown nodules that gather in swamp mud; the Leafkin hold them dear.', 'a rust-brown lumpy nodule of bog iron'),
  I('lodestone', 'lodestone', 'valuable', 25, 'small', 'A black stone that points. The flare gun\'s mechanism and every seeker needle depend on it.', 'a dark grey lodestone with a bright iron filing clinging to one end'),
  I('rimesilver', 'rimesilver', 'valuable', 30, 'small', 'Pale silver from the high ice; the Bonewardens bury it with their dead and rarely let it go.', 'a lump of pale blue-white silver rimed with frost'),
  I('firestone', 'firestone', 'valuable', 30, 'small', 'A red stone warm to the touch, found where the Fire families nest and in the vents of the caverns.', 'a dull red stone with a faint orange glow in its cracks'),
  I('jade', 'jade', 'valuable', 40, 'small', 'Green stone that heals and, to Leafkin, outshines everything.', 'a polished green jade cabochon'),
  I('ruby', 'ruby', 'valuable', 60, 'small', 'Deep red and warm; the cold-country alchemists boil it into warming draughts.', 'a rough deep red ruby'),
  I('sapphire', 'sapphire', 'valuable', 75, 'small', 'Blue as deep water, and said to give a swimmer breath.', 'a rough deep blue sapphire'),
  I('diamond', 'diamond', 'valuable', 100, 'small', 'The clearest stone on the island, kept at the heart of the biggest labyrinths.', 'a rough clear diamond with a bright facet'),
  I('shiny-trinket', 'shiny trinket', 'valuable', 6, 'small', 'Any bright bauble: a button, a bead, a scrap of mirror. Leafkin like them.', 'a small bright brass button threaded on a bit of cord', U('world', 'none', true, { k: 'none' }), { offends: [] }),
  I('frostbell-posy', 'frostbell posy', 'valuable', 3, 'small', 'A posy of frostbells tied with grass: the gift the Bonewardens accept.', 'a small posy of pale blue frostbells tied with grass'),
]

export const GEAR = [
  I('rope', 'rope', 'gear', 4, 'large', 'Tarred rope, forty paces of it.', 'a coiled length of tarred rope', U('world', 'world', false, { k: 'tool', name: 'rope' })),
  I('food', 'ship ration', 'gear', 3, 'large', 'Hard biscuit and salt meat from the ship\'s stores.', 'a wrapped slab of hard biscuit and salt meat', U('both', 'creature', true, { k: 'feed', kinds: ['rust', 'black'] })),
  I('lantern-oil', 'lantern oil', 'gear', 4, 'large', 'Whale oil in a corked jar, for the ship\'s lantern.', 'a corked glass jar of amber oil', U('world', 'world', true, { k: 'light' }), { offends: ['rememberers', 'bonewardens'] }),
  I('flint-and-steel', 'flint and steel', 'gear', 6, 'large', 'A striker and a flint, in a leather wrap.', 'a steel striker and a flint in a leather wrap', U('world', 'world', false, { k: 'tool', name: 'fire' }), { offends: ['rememberers', 'bonewardens'] }),
  I('pickaxe', 'pickaxe', 'gear', 60, 'large', 'An iron head on an ash haft. It opens cave veins and scree.', 'a pickaxe with a worn iron head and an ash handle', U('world', 'world', false, { k: 'tool', name: 'dig' })),
  I('climbing-picks', 'climbing picks', 'gear', 35, 'large', 'A pair of hooked picks for ice and mesa walls.', 'a pair of short hooked iron climbing picks on leather loops', U('world', 'world', false, { k: 'tool', name: 'climb' })),
  I('backpack', 'backpack', 'gear', 30, 'large', 'Canvas and leather, with room for a few more.', 'a patched canvas and leather backpack', U('world', 'self', false, { k: 'tool', name: 'carry' })),
  I('glowstone', 'glowstone', 'gear', 38, 'large', 'A firestone caged in glass with a glowcap gill: a steady light, no flame.', 'a rough red stone in a small glass cage lit from within with soft blue-green light', U('world', 'world', false, { k: 'light' }), { offends: ['rememberers'] }),
  I('flare-gun', 'flare gun', 'gear', 60, 'large', 'Brass and pine-pitch, cast by an alchemist: the way home for anyone lost.', 'a short brass pistol with a wide barrel and a wooden grip', U('world', 'world', false, { k: 'tool', name: 'flare' }), { offends: ['rememberers', 'bonewardens'] }),
  I('flare-charge-pack', 'flare charge pack', 'gear', 40, 'large', 'Ten charges bound in pine pitch around a firestone sliver.', 'a leather sleeve holding ten pitch-sealed flare cartridges', U('world', 'self', true, { k: 'flare', charges: 10 }), { offends: ['rememberers', 'bonewardens'] }),
  I('seeker-needle', 'seeker needle', 'gear', 32, 'large', 'A lodestone needle on a vine thread; it turns to the nearest vein.', 'a thin dark needle hanging from a green vine thread', U('world', 'world', false, { k: 'seek' })),
  I('field-alembic', 'field alembic', 'gear', 45, 'large', 'A tin still and flask-rack that folds small; the herbalist\'s kitchen on the road.', 'a small folding tin still with three glass flasks', U('world', 'self', false, { k: 'tool', name: 'brew' })),
  I('flask', 'flask', 'gear', 2, 'large', 'A stoppered glass flask, the vessel every liquid brew needs.', 'a small stoppered glass flask', NONE),
  I('wayward-sigil', 'wayward sigil', 'gear', 12, 'small', 'A stamped lead disc with a mark nobody can place, found in old places.', 'a worn stamped lead disc with an unfamiliar mark', U('none', 'none', false, { k: 'curio' })),
]

const treat = (id, name, kind, lore, icon) => I(id, name, 'creature', 4, 'small', lore, icon, U('both', 'creature', true, { k: 'feed', kinds: [kind] }))

export const CREATURE = [
  treat('smoked-jerky', 'smoked jerky', 'rust', 'Strips of smoked meat that canids and cats cannot ignore.', 'a bundle of dark smoked meat strips tied with twine'),
  treat('salt-lick', 'salt lick', 'moss', 'A pressed block of sea salt and clay for grazers.', 'a pressed grey salt block with a hole for a cord'),
  treat('seed-cake', 'seed cake', 'sky', 'Sunflower, millet and honey pressed flat for birds.', 'a round flat cake studded with seeds'),
  treat('grub-string', 'grub string', 'black', 'Dried grubs on a string, a serpent\'s sweet.', 'a string of dried plump grubs'),
  treat('honey-wafer', 'honey wafer', 'amber', 'A thin wafer of comb and honey for insects and many-legged things.', 'a golden honeycomb wafer'),
  treat('smoked-smelt', 'smoked smelt', 'teal', 'Little silver fish, smoked hard, for swimmers.', 'three small smoked silver fish on a skewer'),
  treat('leaf-mould-cake', 'leaf mould cake', 'violet', 'Rotted leaf and spore pressed into a damp cake for fungi and plant-bodied creatures.', 'a dark damp cake of pressed leaf mould with pale spores'),
  treat('mineral-grit', 'mineral grit', 'slate', 'A bag of crushed ore and salt for stone and ice bodies.', 'a small cloth bag of coarse glittering grit'),
  I('curry-comb', 'curry comb', 'creature', 8, 'large', 'A wooden-backed comb. Tending a coat is a kindness.', 'a wooden-backed curry comb with iron teeth', U('world', 'creature', false, { k: 'tend', respect: 2 })),
  I('trail-salve', 'trail salve', 'creature', 10, 'small', 'Beeswax and fern heart; soothes a creature\'s sore feet and nothing more.', 'a small tin of green salve', U('world', 'creature', true, { k: 'tend', respect: 2 })),
]

export const EGG_ITEMS = [
  I('egg', 'egg', 'egg', null, 'large', 'A spotted egg, its colour marking its kind.', 'a spotted ovoid egg held in a hand', U('world', 'egg', false, { k: 'egg', mode: 'read' })),
  I('egg-cradle', 'egg cradle', 'egg', 18, 'large', 'A woven nest of reed and wool that hides an egg from watching eyes.', 'a woven reed cradle lined with grey wool', U('world', 'egg', false, { k: 'egg', mode: 'conceal' })),
  I('hearth-brick', 'hearth brick', 'egg', 22, 'large', 'A fired clay brick that stays warm all day; a keeper\'s best friend.', 'a smooth fired clay brick with a carved spiral', U('world', 'egg', false, { k: 'egg', mode: 'halve-fail' })),
  I('keepers-seal', 'keeper\'s seal', 'egg', 28, 'small', 'A wax-and-thread seal that shows if a left egg was changed.', 'a red wax seal on a loop of thread', U('world', 'egg', true, { k: 'egg', mode: 'reveal-swap' })),
  I('egg-glass', 'egg glass', 'egg', 34, 'large', 'A lens of ground glass in a horn ring; against its light, an egg shows what it will be.', 'a round ground glass lens in a horn ring on a stick', U('world', 'egg', false, { k: 'egg', mode: 'read' })),
]

export const POCKET_ITEMS = [
  I('empty-pocket', 'empty pocket', 'pocket', null, 'large', 'A tuned pouch with nothing sealed in it.', 'a small violet leather drawstring pouch carved with glowing turquoise runes, hanging slack and flat', U('world', 'self', true, { k: 'pocket', kind: 'empty' })),
  I('sealed-pocket', 'sealed pocket', 'pocket', null, 'large', 'A pocket with something asleep inside.', 'a small plump violet leather drawstring pouch, drawn tight and full, its carved runes blazing turquoise', U('world', 'self', true, { k: 'pocket', kind: 'sealed' })),
  I('builder-relic', 'builder relic', 'pocket', null, 'large', 'A relic of the builders. An enchanter who studies one can seal five more.', 'a smooth black carved relic with inlaid silver lines', U('world', 'none', true, { k: 'pocket', kind: 'relic' })),
]

const POTION = (id, name, value, lore, icon, use, extra = {}) => I(id, name, 'potion', value, 'large', lore, icon, use, extra)
const ward = (e, extra = '') => POTION(`ward-${e}`, `${e} ward`, 16, `A bitter draught; for a few rounds ${e}-struck blows land softly.`, `a stoppered flask of ${extra || e}-coloured liquid`, U('fight', 'creature', true, { k: 'ward', element: e[0].toUpperCase() + e.slice(1), rounds: 3, x: 0.5 }))

export const POTIONS = [
  POTION('potion-lesser', 'lesser potion', 6, 'A watery green draught from the herbalist\'s first shelf.', 'a stoppered flask of pale green liquid', U('both', 'creature', true, { k: 'heal', frac: 0.25 })),
  POTION('potion', 'potion', 12, 'Green, bitter, and trusted: half a creature\'s strength in a swallow.', 'a stoppered flask of clear green liquid', U('both', 'creature', true, { k: 'heal', frac: 0.5 })),
  POTION('potion-greater', 'greater potion', 40, 'Brewed with jade; it knits a creature whole.', 'a stoppered flask of deep emerald liquid with a green sparkle', U('both', 'creature', true, { k: 'heal', frac: 1 })),
  POTION('stamina-tonic', 'stamina tonic', 9, 'A resinous tonic that puts the spring back in a tired player.', 'a stoppered flask of amber liquid', U('both', 'self', true, { k: 'stamina', amount: 50 })),
  POTION('rouse-tonic', 'rouse tonic', 14, 'Sweet and sharp; it brings a spent creature to its feet.', 'a stoppered flask of orange liquid', U('both', 'creature', true, { k: 'revive', frac: 0.5, respect: 0 })),
  POTION('hearthwake-elixir', 'hearthwake elixir', 70, 'Brewed with firestone. It warms a spent creature all the way back, and it forgives you for letting it fall.', 'a stoppered flask of glowing red-gold liquid', U('both', 'creature', true, { k: 'revive', frac: 1, respect: 5 })),
  POTION('eyebright-wash', 'eyebright wash', 8, 'Cool water and a little herb; it clears a creature\'s sight.', 'a stoppered flask of clear pale blue liquid', U('fight', 'creature', true, { k: 'cure', status: 'blind' })),
  POTION('sapsolve', 'sapsolve', 8, 'A wet green solvent that frees a creature from roots.', 'a stoppered flask of cloudy green liquid', U('fight', 'creature', true, { k: 'cure', status: 'root' })),
  ward('fire', 'red'), ward('water', 'blue'), ward('flora', 'green'), ward('stone', 'grey'), ward('wind', 'white'), ward('frost', 'pale blue'), ward('venom', 'purple'), ward('gloom', 'black'), ward('sinew', 'brown'),
  POTION('warming-draught', 'warming draught', 14, 'A spiced draught that keeps the cold-country cold out.', 'a stoppered flask of warm orange liquid', U('world', 'self', true, { k: 'buff', name: 'warm', hours: 6 })),
  POTION('cooling-draught', 'cooling draught', 12, 'A minty draught that makes the desert noon bearable.', 'a stoppered flask of pale blue-green liquid', U('world', 'self', true, { k: 'buff', name: 'cool', hours: 6 })),
  POTION('gill-draught', 'gill draught', 16, 'A briny draught; the drinker can stay under water far longer.', 'a stoppered flask of murky teal liquid', U('world', 'self', true, { k: 'buff', name: 'gill', hours: 2 })),
  POTION('night-sight-drops', 'night-sight drops', 14, 'Drops for the eyes; the dark turns grey instead of black.', 'a small dropper bottle of pale yellow liquid', U('world', 'self', true, { k: 'buff', name: 'night-sight', hours: 4 })),
  POTION('ironbark-tonic', 'ironbark tonic', 16, 'A gritty tonic; for an hour the drinker\'s skin shrugs off knocks.', 'a stoppered flask of dark brown liquid', U('world', 'self', true, { k: 'buff', name: 'ironbark', hours: 1 })),
  POTION('antivenom', 'antivenom', 10, 'A sweet bitter draught that undoes a bite.', 'a stoppered flask of pale violet liquid', U('world', 'self', true, { k: 'buff', name: 'antivenom', hours: 6 })),
  POTION('hush-incense', 'hush-incense', 12, 'A cone of honeyed herbs; its smoke settles a wild creature\'s nerves, never the Fold\'s.', 'a dried honeyed herb cone on a clay dish', U('fight', 'wild', true, { k: 'wildness', delta: -10 }), { offends: ['rememberers', 'bonewardens'] }),
  POTION('calming-draught', 'calming draught', 16, 'A warm milky draught offered to a wild creature as a gift.', 'a stoppered flask of creamy white liquid', U('fight', 'wild', true, { k: 'gift', respect: 15 })),
  I('sleep-powder', 'sleep powder', 'potion', 12, 'small', 'Mistpuff dust in a twist of leaf; the Leafkin trade it and never say how they gather it.', 'a twist of green leaf holding fine grey powder', U('fight', 'wild', true, { k: 'root' })),
]

export const CURATED = [...VALUABLES, ...GEAR, ...CREATURE, ...EGG_ITEMS, ...POCKET_ITEMS, ...POTIONS]
