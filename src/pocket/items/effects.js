// What an item does, in terms the combat, respect, eggs and Pocket rules apply. design/pocket/systems/economy.md §Effects.
// `ready` is true where the engine already has the hook (combat.js item() applies heal, gift, cure, ward, wildness and root; Party.use applies revive); the rest is the contract the engine adopts.

export const EFFECTS = {
  heal: { ready: true, fields: ['frac'], doc: 'restores frac of max HP; the plain potion is 0.5 (combat HEAL*2)' },
  revive: { ready: true, fields: ['frac', 'respect'], doc: 'lifts a spent creature to frac of max HP and adds respect (the spent -5 refunded by the elixir)' },
  stamina: { ready: false, fields: ['amount'], doc: 'player stamina, capped at STAMINA' },
  cure: { ready: true, fields: ['status'], doc: 'clears blind or root from a creature' },
  ward: { ready: true, fields: ['element', 'rounds', 'x'], doc: 'damage of that element is multiplied by x for rounds' },
  gift: { ready: true, fields: ['respect'], doc: 'given to a wild creature: respect (WILD.gift is 10)' },
  feed: { ready: true, fields: ['kinds'], doc: 'a liked food for these egg kinds: +OWN.food once a day' },
  wildness: { ready: true, fields: ['delta'], doc: 'shifts a wild creature\'s wildness for the encounter' },
  root: { ready: true, fields: [], doc: 'roots a wild foe for the round' },
  buff: { ready: false, fields: ['name', 'hours'], doc: 'a world buff on the player for in-game hours' },
  tend: { ready: false, fields: ['respect'], doc: 'a care act on an own creature: respect' },
  slots: { ready: true, fields: ['n'], doc: 'Pocket slots (enchanter study, pocket.js SLOT)' },
  tool: { ready: false, fields: ['name'], doc: 'a tool that opens a world action' },
  light: { ready: false, fields: [], doc: 'a light source; offends light-haters' },
  flare: { ready: false, fields: ['charges'], doc: 'flare gun charges (flaregun.js CHARGES per pack)' },
  egg: { ready: false, fields: ['mode'], doc: 'conceal | halve-fail | reveal-swap | read: acts on a left or carried egg' },
  pocket: { ready: true, fields: ['kind'], doc: 'empty | sealed | relic: the Pocket items of pocket.md' },
  seek: { ready: false, fields: [], doc: 'a needle that points at the nearest lodestone vein' },
  curio: { ready: false, fields: [], doc: 'a seeded curio with no rule of its own yet' },
  none: { ready: true, fields: [], doc: 'a material, a currency or a trade good' },
}

export const WHERE = ['fight', 'world', 'both', 'none']
export const ON = ['self', 'creature', 'wild', 'egg', 'world', 'none']

/** Throws unless `use` is a well-formed item use. */
export function validateUse(id, use) {
  if (!use || !WHERE.includes(use.where) || !ON.includes(use.on) || typeof use.consumed !== 'boolean' || !Array.isArray(use.effects) || use.effects.length === 0) {
    throw new Error(`item ${id}: malformed use`)
  }
  for (const e of use.effects) {
    const spec = EFFECTS[e.k]
    if (!spec) throw new Error(`item ${id}: unknown effect ${e.k}`)
    for (const f of spec.fields) if (!(f in e)) throw new Error(`item ${id}: effect ${e.k} lacks ${f}`)
  }
}

/** A creature { hp, maxHp, spent } after a heal or revive effect; others are the engine's. */
export function applyToCreature(effect, c) {
  if (effect.k === 'heal') {
    if (c.spent) throw new Error('applyToCreature: a spent creature needs a revive')
    return { ...c, hp: Math.min(c.maxHp, c.hp + Math.round(effect.frac * c.maxHp)), respect: 0 }
  }
  if (effect.k === 'revive') {
    if (!c.spent) throw new Error('applyToCreature: only a spent creature is revived')
    return { ...c, hp: Math.max(1, Math.round(effect.frac * c.maxHp)), spent: false, respect: effect.respect }
  }
  throw new Error(`applyToCreature: ${effect.k} is not a creature heal`)
}
