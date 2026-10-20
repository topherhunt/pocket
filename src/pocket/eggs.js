// Eggs and caretakers, design/pocket/systems/eggs.md. scripts/check-pocket-eggs.mjs holds them to the doc.

export const HATCH_DAYS = { H: 1, C: 2, S: 3, F: 4, A: 7 }
export const LENGTH_CM = { H: 8, C: 12, S: 18, F: 25, A: 35 }
export const SPOTS = {
  rust: 'canids and cats',
  moss: 'hoofed beasts and other grazers',
  sky: 'birds and other fliers',
  black: 'serpents and lizards',
  amber: 'insects and other many-legged things',
  teal: 'swimmers: fish, frogs, eels',
  violet: 'fungi and plant-bodied creatures',
  slate: 'stone, ice and mineral-bodied creatures',
}
export const OUTCOMES = ['hatched', 'swapped', 'kept', 'failed']

export const KEEPERS = {
  villager: { fee: [0, 0], swap: 0.05, keep: 0.25, fail: 0.15, reads: false },
  alchemist: { fee: [15, 30], swap: 0.05, keep: 0.05, fail: 0.02, reads: true },
  breeder: { fee: [20, 40], swap: 0.3, keep: 0.05, fail: 0, reads: true },
  leafkin: { fee: [0, 0], swap: 0.25, keep: 0.1, fail: 0.05, reads: true },
}

// uint32 seed -> [0, 1). Successive calls with `salt` give independent draws for one seed.
function unit(seed, salt) {
  if (!Number.isInteger(seed) || seed < 0) throw new Error(`eggs: a seed is a uint32, got ${seed}`)
  const h = Math.imul((seed ^ Math.imul(salt + 1, 0x9e3779b9)) >>> 0, 0x85ebca6b) >>> 0
  return ((h ^ (h >>> 15)) >>> 0) / 2 ** 32
}

/** One caretaker of `kind`: their fee and their own risk, 0.5x to 1.5x their kind's, fixed by their seed. */
export function caretaker(kind, seed) {
  const k = KEEPERS[kind]
  if (!k) throw new Error(`caretaker: no keeper kind ${kind}`)
  const vary = 0.5 + unit(seed, 0)
  const [lo, hi] = k.fee
  return { kind, seed, fee: lo + Math.floor(unit(seed, 1) * (hi - lo + 1)), swap: k.swap * vary, keep: k.keep * vary, fail: k.fail, reads: k.reads }
}

/** What you'll find when you come back, rolled when you leave the egg. `trust` is the caretaker's trust in you, 0-100. */
export function leaveEgg(keeper, trust, eggSeed) {
  if (!(trust >= 0 && trust <= 100)) throw new Error(`leaveEgg: trust ${trust}`)
  if (!Number.isInteger(eggSeed) || eggSeed < 0) throw new Error(`leaveEgg: an egg is its uint32 seed, got ${eggSeed}`)
  const dishonest = (100 - trust) / 50
  const r = unit((keeper.seed ^ eggSeed) >>> 0, 2)
  const fail = keeper.fail
  const keep = Math.min(1, keeper.keep * dishonest)
  const swap = Math.min(1, keeper.swap * dishonest)
  if (r < fail) return 'failed'
  if (r < fail + keep) return 'kept'
  if (r < fail + keep + swap) return 'swapped'
  return 'hatched'
}
