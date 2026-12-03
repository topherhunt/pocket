// Each biome's dials on the v5 sculptor, scatter and look (bible §9 Biomes). Forest holds the lab's own numbers; swamp and desert are stand-ins until they get their own vocabulary. Three-free.
//   thicket   share of level seams that are bush walls rather than rock ridges
//   ravine    share of seams cut as a slot ravine instead, and its half-width
//   ridge     how far a ridge's lumps reach past its 1.5 m half-thickness core
//   pillars   karst towers on a jittered grid: spacing, odds per cell, radius and height ranges; a taper makes each a lumpy three-sided peak instead, its top that share of its height
//   wallTop   how high wall tops climb past the 6 m minimum, and jag the per-joint-cell spread on top; peaks raise them into broad three-sided peaks (spacing, tallest); stature caps that rise at so many times the body's half-thickness, so thin ridges stay low
//   slopeAt, bulgeAt  the region-noise thresholds under which cliffs slope back and over which they bulge out; batter, how far a ridge's faces lean back per metre of rise
//   trees     odds of a tree per 5.5 m cell on the floor and on wall tops, and how it is drawn
//   ramp      in a fitted room, the most a path may climb between shelves (over 6 m it is a long ramp); canyons keep to 3 m, so their shelves join by cliff
//   hills     a fitted room's 180 m swell over every floor (m)
//   bridges   odds a fitted room's level pair of areas is split by a ravine and crossed by a stone arch
//   ladders, ropes  the most a fitted room may have; under Infinity its floors cut and fill so paths climb between the rest (room-lab.js), while canyons keep their cliffs
//   border    on the continuous island (terra.js), weights of each kind of room border where the two rooms stand under TERRA.cliff apart; a border's two biomes' weights add
//   decks     weights of what carries a terra.js high path over a low one: a fallen log, planks, a rope bridge, a stone arch
//   cliffs    weights of a terra.js cliff line's profile: leaning back 30-40 degrees from plumb, sheer, or overhanging
//   terrace   terra.js cliff lines: the share of 1.9-2.9 m jumps (the rest 4.2-10 m), and the share of the ground's climb cliffs take (near 1, treads lie flat; lower, they slope)
//   barriers  the fewest rock walls between corridors a terra.js room holds
//   grade     the steepest the island's base ground climbs under this biome, before benches (terra.js baseOf); step, the most it stands over a neighbouring room's along their line (the lesser of the two biomes' rules); apron, how far from a door it may climb at TERRA.ramp instead, so a flat room still reaches a door above it
//   peak      the biome's unwalked rock massifs (peaks.js): cap, the most one stands over the ground (0, none); face, its mean climb per metre in from its foot; band, the height of each riser and shelf; mesa, how far its crest is held level (1, a table); skirt, the depth (m) of the stepped shoulder at its foot
//   crag      how far a terra.js rock wall stands over the ground beside it (m)
//   tread     terra.js benches: the width in metres of a bench's tread, and its lie, the slope left on it (the climb past that stands as the cliff at its back)
//   hump      the metres a terra.js room's hill (or bowl) rises inside its borders
//   shore     terra.js coast: the share of it rocky rather than beach, the share of that standing as high banks (4.6 m up to `tall`, only under TERRA.banks) rather than 1.9-2.5 m ledges, the beach's rise per metre, its sand colour and the rock's at the waterline
export const STYLE = {
  forest: {
    thicket: 0.75, ravine: [0, 0], ridge: 8.5,
    pillars: { grid: 22, odds: 0.45, r: [1.5, 4], h: [8, 24] },
    wallTop: 16, jag: 5, slopeAt: -0.08, bulgeAt: 0.02,
    trees: { floor: 0.6, top: 0.55, form: 'conifer' }, ramp: 12, hills: 6, bridges: 0, ladders: 2, ropes: 1,
    border: { ridge: 1, ravine: 0.6, river: 0.8, thicket: 0.6 }, decks: { log: 1, planks: 1, rope: 0.5, stone: 0.3 }, cliffs: { back: 0.6, sheer: 0.3, over: 0.1 }, terrace: { small: 0.5, cliff: 0.8 }, barriers: 2, grade: 0.6, step: 20, apron: 0, tread: [28, 0.2], crag: [4, 9], hump: 8, peak: { cap: 200, face: 1.8, band: 20, mesa: 0, skirt: 30 },
    shore: { rocky: 0.65, high: 0.35, tall: 8, slope: 0.07, sand: [0.76, 0.69, 0.52] },
    look: { sky: [0.62, 0.71, 0.75], grass: [0.33, 0.45, 0.18], rock: [0.52, 0.52, 0.5], path: [0.5, 0.42, 0.3], crown: [0.12, 0.22, 0.1], bush: [0.15, 0.26, 0.1] },
  },
  // Zhangjiajie: slim towers crowding the gorges, wooded tops, undergrowth walls.
  jungle: {
    thicket: 0.95, ravine: [0, 0], ridge: 5,
    pillars: { grid: 15, odds: 0.8, r: [2.5, 5.5], h: [22, 50] },
    wallTop: 26, jag: 4, slopeAt: -0.3, bulgeAt: 0.1,
    trees: { floor: 0.75, top: 0.85, form: 'broadleaf' }, ramp: 12, hills: 5, bridges: 0, ladders: 2, ropes: 1,
    border: { ridge: 0.6, ravine: 0.4, river: 1, thicket: 1 }, decks: { log: 1, planks: 0.5, rope: 1.5, stone: 0 }, cliffs: { back: 1, sheer: 1, over: 1 }, terrace: { small: 0.45, cliff: 0.9 }, barriers: 2, grade: 1.1, step: 36, apron: 0, tread: [24, 0.15], crag: [14, 38], hump: 10, peak: { cap: 260, face: 3.2, band: 36, mesa: 0.3, skirt: 0 },
    shore: { rocky: 0.65, high: 0.4, tall: 9, slope: 0.07, sand: [0.8, 0.74, 0.58] },
    look: { sky: [0.66, 0.74, 0.7], grass: [0.2, 0.42, 0.12], rock: [0.44, 0.47, 0.4], path: [0.42, 0.33, 0.22], crown: [0.1, 0.3, 0.08], bush: [0.12, 0.32, 0.08] },
  },
  // Mesas and buttes: thick flat-topped walls, sheer and bulging faces in banded red rock, slot ravines for seams, scrub.
  canyon: {
    thicket: 0.2, ravine: [0.45, 3], ridge: 13,
    pillars: { grid: 30, odds: 0.4, r: [5, 9], h: [14, 30] },
    wallTop: 12, jag: 0.6, slopeAt: -0.45, bulgeAt: -0.12,
    trees: { floor: 0.12, top: 0.05, form: 'scrub' }, ramp: 3, hills: 0, bridges: 0.6, ladders: Infinity, ropes: Infinity,
    border: { ridge: 1.2, ravine: 2, river: 0.3, thicket: 0.1 }, decks: { log: 0, planks: 0.6, rope: 0.8, stone: 1.5 }, cliffs: { back: 0.15, sheer: 0.5, over: 0.35 }, terrace: { small: 0.4, cliff: 0.95 }, barriers: 2, grade: 1.2, step: 50, apron: 0, tread: [26, 0.1], crag: [10, 22], hump: 12, peak: { cap: 240, face: 4, band: 40, mesa: 1, skirt: 12 },
    shore: { rocky: 0.9, high: 0.6, tall: 14, slope: 0.07, sand: [0.78, 0.5, 0.34] },
    look: { sky: [0.86, 0.78, 0.66], grass: [0.74, 0.55, 0.36], rock: [0.66, 0.36, 0.22], rock2: [0.84, 0.68, 0.5], path: [0.8, 0.66, 0.48], crown: [0.32, 0.36, 0.18], bush: [0.4, 0.4, 0.22] },
  },
  // Snow: jagged crests whose faces lean back, cliffs sloping nearly everywhere, ravines, sparse dark conifers on white.
  snow: {
    thicket: 0.5, ravine: [0.2, 3.5], ridge: 13,
    pillars: { grid: 44, odds: 0.2, r: [7, 12], h: [10, 18], taper: 0.15 },
    wallTop: 10, jag: 3, peaks: { grid: 30, h: 9 }, stature: 2, slopeAt: 0.4, bulgeAt: 0.6, batter: 0.55,
    trees: { floor: 0.25, top: 0.2, form: 'conifer' }, ramp: 12, hills: 7, bridges: 0.2, ladders: 2, ropes: 1,
    border: { ridge: 1.5, ravine: 1, river: 0.3, thicket: 0.3 }, decks: { log: 0.8, planks: 0.6, rope: 0, stone: 1 }, cliffs: { back: 0.8, sheer: 0.15, over: 0.05 }, terrace: { small: 0.45, cliff: 0.9 }, barriers: 2, grade: 1.35, step: 50, apron: 0, tread: [24, 0.15], crag: [14, 46], hump: 8, peak: { cap: 340, face: 2.4, band: 34, mesa: 0, skirt: 24 },
    shore: { rocky: 0.8, high: 0.5, tall: 10, slope: 0.07, sand: [0.5, 0.52, 0.56], rock: [0.72, 0.8, 0.88] },
    look: { sky: [0.74, 0.8, 0.87], grass: [0.9, 0.92, 0.95], rock: [0.48, 0.5, 0.55], path: [0.72, 0.74, 0.78], crown: [0.08, 0.16, 0.12], bush: [0.7, 0.75, 0.78] },
  },
}
STYLE.swamp = { ...STYLE.forest, thicket: 0.9, wallTop: 10, hills: 2, border: { ridge: 0.2, ravine: 0.2, river: 2, thicket: 0.8 }, terrace: { small: 0.6, cliff: 0.7 }, barriers: 1, grade: 0.012, step: 6, apron: 45, tread: [34, 0.2], crag: [3, 6], hump: 4, peak: { cap: 0, face: 1.8, band: 14, mesa: 0, skirt: 0 }, decks: { log: 1.5, planks: 1, rope: 0, stone: 0 }, shore: { rocky: 0, high: 0, tall: 5, slope: 0.04, sand: [0.16, 0.14, 0.11] }, look: { ...STYLE.forest.look, grass: [0.28, 0.36, 0.17], rock: [0.4, 0.42, 0.36] } }
STYLE.desert = { ...STYLE.canyon, thicket: 0, trees: { floor: 0.03, top: 0, form: 'scrub' }, border: { ridge: 1.2, ravine: 1.5, river: 0, thicket: 0 }, terrace: { small: 0.6, cliff: 0.5 }, barriers: 1, grade: 0.45, step: 20, apron: 60, tread: [30, 0.2], crag: [8, 22], hump: 6, peak: { cap: 200, face: 3.5, band: 40, mesa: 1, skirt: 16 }, shore: { rocky: 0.55, high: 0.3, tall: 7, slope: 0.07, sand: [0.9, 0.8, 0.6] }, look: { ...STYLE.canyon.look, grass: [0.86, 0.72, 0.5] } }

export function styleOf(biome) {
  const s = STYLE[biome]
  if (!s) throw new Error(`no v5 style for biome ${biome}`)
  return s
}
