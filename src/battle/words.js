// What the panel's log says of each thing combat.js reports: short, plain, and always naming who it happened to.
import { POTIONS } from '../pocket/items/data.js'

const cap = (s) => s[0].toUpperCase() + s.slice(1)
const STATUS = { burn: 'is burning!', soaked: 'is soaked!', poison: 'is poisoned!', chill: 'is chilled, and slowed!', sunder: 'has a cracked guard!' }
const EFFECT = { blind: "can't see straight!", mark: 'is marked: the next blows land harder!', root: 'is held fast!', shield: 'is shielded!', heal: 'feels better!' }
const STAT = { atk: 'power', def: 'guard' }

/** The first words of a move's line. */
export const used = (name, move) => `${name} used ${cap(move)}!`

/** What event `e` adds to the line, or '' for one that shows itself; `name(id)` is what to call a creature. */
export function effect(e, name) {
  const whose = () => (e.target === e.id ? 'Its' : `${name(e.target)}'s`)
  switch (e.type) {
    case 'hit': return `${name(e.target)} lost ${e.damage} health${e.crit ? ', a critical hit' : ''}${e.x > 1 ? ': a strong match!' : e.x < 1 ? ': a weak match.' : '.'}`
    case 'miss': return 'It missed!'
    case 'fizzle': return 'Nothing was there to hit.'
    case 'resist': return `${name(e.target)} shrugged it off.`
    case 'reflect': return `The shield threw ${e.damage} back at ${name(e.target)}.`
    case 'status': return `${name(e.target)} ${STATUS[e.status]}`
    case 'effect': return e.effect in EFFECT ? `${name(e.target)} ${EFFECT[e.effect]}` : ''
    case 'sleep': return `${name(e.target)} fell asleep!`
    case 'stage': return e.from === e.to ? `${whose()} ${STAT[e.stat]} can't change further.` : `${whose()} ${STAT[e.stat]} went ${e.to > e.from ? 'up' : 'down'}!`
    case 'exposed': return 'The mark laid it open!'
    case 'shatter': return 'The chill shattered!'
    case 'dread': return `${name(e.target)} is filled with dread!`
    case 'douse': return 'The flames went out.'
    case 'fan': return `The wind fanned the flames: ${e.damage} more.`
    case 'spent': return `${name(e.id)} is beaten!`
    case 'feared': return `${name(e.id)} fled in fear!`
    case 'wake': return `${name(e.id)} woke up!`
    default: throw new Error(`words: no effect line for ${e.type}`)
  }
}

/** A line of its own for an event that isn't a move, or null. */
export function deed(e, name) {
  switch (e.type) {
    case 'hold': return e.id === 'foe' ? `${name(e.id)} is out of breath, and catches it.` : `${name(e.id)} defends, and gets its breath back.`
    case 'dot': return `${name(e.id)} lost ${e.damage} health to its ${e.status}.`
    case 'item': return `${name(e.target)} was given ${POTIONS.find((p) => p.id === e.item).name}.`
    case 'swap': return `${name(e.id)} came back. ${name(e.in)}, go!`
    case 'asleep': return `${name(e.id)} is fast asleep.`
    case 'wake': return `${name(e.id)} woke up!`
    case 'disobey': return `${name(e.id)} won't do as it's told!`
    case 'spent': return `${name(e.id)} is beaten!`
    case 'feared': return `${name(e.id)} fled in fear!`
    case 'fled': return `${name(e.id)} ran away.`
    case 'tamed': return `${name(e.id)} came to you!`
    case 'tame-failed': return `${name(e.id)} won't come to you yet.`
    case 'hit-player': return `${name(e.id)} struck you!`
    default: return null
  }
}
