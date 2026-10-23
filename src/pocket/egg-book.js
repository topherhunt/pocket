// The eggs she carries and the eggs she has left with keepers, design/pocket/systems/eggs.md. Pure: the shop host keeps the book, main.js lays nests' eggs, check-gather.mjs holds both to the doc. A book is { carried: [egg], left: [{ egg, keeper, fee, due, outcome }] } and an egg is { form, seed } (form is the family's first form).
import { FORMS } from './stats.js'
import { rand } from './items/rng.js'
import { HATCH_DAYS, LENGTH_CM, caretaker, leaveEgg } from './eggs.js'

const FAMILIES_BY_NEST = {
  bird: 'Bladewing Stumpowl Reedpiper Blossomlance Sunwake Strider Gyreking Galecrest Paddlebill Echowing',
  mammal: 'Bowerstag Bristleback Greymane Weirwright Thistlehog Grovebearer Sedgeback Nightpelt Gravelfist Bloomsloth Cinderfox Saltdromad Mirajack Ironhorn Ochrelynx Cinderhound Shardback Peakstalker Rimehorn Whiteout Drifthare Rimebear Hoarfather Hollowstalker Deepdelver',
  reptile: 'Morrowmaw Greatcoil Gorgemaw Fallback Thornmaw Wellshell Kilnback Emberkite Dustcoil Cliffscuttle',
  amphibian: 'Lanternmaw Dirgetoad Cinderbog Jewelback Kitefrog Deepolm',
  aquatic: 'Murkeel Sandray Floeseal Grottoclaw Undertow Glintshoal Pebblefin',
  insect: 'Foxmoth Emberwick Sapweaver Rootcrawler Bogcrusher Fevercloud Skimmerstrider Fogwing Tuskbeetle Cutterswarm Dunemaw Glassclaw Sunscarab Pitmaw Rimeworm Lumenmoth Abyssweaver',
  fungal: 'Puffcap Gulletbloom Peatling Strangler Mycelid Rimecap',
  mineral: 'Geodeback Hoodoo Dustdevil Glacite Icewisp Lightdrinker Dripfang Chimeworm',
}
const SPOT_OF_NEST = { bird: 'sky', reptile: 'black', amphibian: 'teal', aquatic: 'teal', insect: 'amber', fungal: 'violet', mineral: 'slate' }
// Placeholder until the creatures stream assigns each family its kind (eggs.md, How an egg looks): the predators are rust, the grazers and burrowers moss.
const RUST = new Set('Greymane Grovebearer Nightpelt Gravelfist Cinderfox Ochrelynx Cinderhound Peakstalker Whiteout Rimebear Hoarfather Hollowstalker'.split(' '))

const SPOT = new Map()
for (const [nest, names] of Object.entries(FAMILIES_BY_NEST)) {
  for (const f of names.split(' ')) SPOT.set(f, nest === 'mammal' ? (RUST.has(f) ? 'rust' : 'moss') : SPOT_OF_NEST[nest])
}

/** The spot colour of `family`'s eggs, a key of eggs.js SPOTS. */
export function spotOf(family) {
  const s = SPOT.get(family)
  if (!s) throw new Error(`egg-book: no egg kind for family ${family}`)
  return s
}

// How a laid egg reads on the ground: one bright tint per spot colour, since an instance carries a single colour.
export const SPOT_HEX = { rust: 0xff6a2b, moss: 0xa6e22e, sky: 0x4db8ff, black: 0xa28cff, amber: 0xffc21a, teal: 0x2ee6c8, violet: 0xd04dff, slate: 0xc8d2e0 }

/** The reactions that turn the family on a taker of an unguarded egg (journey.js HUNTS). */
export const HUNTS = new Set(['Hunt', 'Rage', 'Siege'])

/** The egg laid in the nest of the spawn cell (i, j) on `day`: the family's first form and a seed fixed by day and place. */
export const eggAt = (worldSeed, i, j, day, nest) => ({ form: nest.form, seed: Math.floor(rand(worldSeed, i, j, day, 6301)() * 2 ** 32) })

/** The egg's tier size in metres. */
export const eggLengthM = (form) => LENGTH_CM[FORMS[form].tier] / 100

/** The reaction (eggs.md, roster Egg column) of the form of `family` that lays, or null when the roster names none. */
export function reactionOf(family) {
  const laying = Object.values(FORMS).find((f) => f.family === family && f.egg && f.egg !== '--')
  return laying ? laying.egg : null
}

/** What a found egg is called: its spots and size, never its family. */
export const eggName = (egg) => `${spotOf(FORMS[egg.form].family)}-spotted egg, ${LENGTH_CM[FORMS[egg.form].tier]} cm`

const TIER_RANK = { H: 0, C: 1, S: 2, F: 3, A: 4 }
const FIRST_FORMS = Object.values(FORMS).filter((f) => !Object.values(FORMS).some((g) => g.into === f.form) && SPOT.has(f.family))

/** The hatchling a swap puts in place of `egg`: no higher a tier, the same biome where one exists, picked by the egg's seed. */
export function swapFor(egg) {
  const own = FORMS[egg.form]
  const lower = FIRST_FORMS.filter((f) => TIER_RANK[f.tier] <= TIER_RANK[own.tier] && f.form !== own.form)
  const near = lower.filter((f) => f.biome === own.biome)
  const from = near.length > 0 ? near : lower
  return from[egg.seed % from.length].form
}

export const emptyBook = () => ({ carried: [], left: [] })

export function checkBook(book) {
  if (!Array.isArray(book?.carried) || !Array.isArray(book?.left)) throw new Error('egg-book: a book is { carried, left }')
  for (const e of [...book.carried, ...book.left.map((l) => l.egg)]) if (!FORMS[e.form] || !Number.isInteger(e.seed)) throw new Error(`egg-book: bad egg ${JSON.stringify(e)}`)
  return book
}

export const pickUp = (book, egg) => ({ carried: [...book.carried, egg], left: book.left })

/** Leave carried egg `index` with `keeper` ({ key, kind, seed }) on `day`; `trust` is theirs in her, 0-100. The fee is theirs, the outcome fixed now and found at `due`. */
export function deposit(book, index, keeper, trust, day) {
  const egg = book.carried[index]
  if (!egg) throw new Error(`egg-book: no carried egg ${index}`)
  const k = caretaker(keeper.kind, keeper.seed)
  const left = { egg, keeper: keeper.key, fee: k.fee, due: day + HATCH_DAYS[FORMS[egg.form].tier], outcome: leaveEgg(k, trust, egg.seed), reads: k.reads }
  return { book: { carried: book.carried.filter((_, i) => i !== index), left: [...book.left, left] }, left }
}

/** Collect left egg `index`: `hatchling` is the form she gets (hatched or swapped), null when it was kept or failed. Throws before `due`. */
export function collect(book, index, day) {
  const l = book.left[index]
  if (!l) throw new Error(`egg-book: no left egg ${index}`)
  if (day < l.due) throw new Error(`egg-book: egg ${index} is due on day ${l.due}, not ${day}`)
  const hatchling = l.outcome === 'hatched' ? l.egg.form : l.outcome === 'swapped' ? swapFor(l.egg) : null
  return { book: { carried: book.carried, left: book.left.filter((_, i) => i !== index) }, outcome: l.outcome, hatchling }
}
