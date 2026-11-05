// Trainers in the rooms (design/pocket/systems/trainers.md). Three-free; every state change is a PocketGame event or follows from a fight's end.
//
// Events (`TRAINER_EVENTS`): trainer-hail {id} (a challenger calls her out), trainer-talk {id}, trainer-choose {id, option}. `game.trainers.due()` is polled by the frame loop beside the guardians'.

import { ELEMENTS, matchup } from '../../pocket/elements.js'
import { TIERS } from '../../pocket/evolution.js'
import { ITEMS, rollLoot } from '../../pocket/items/index.js'
import { RECIPES } from '../../pocket/items/recipes.js'
import { FORMS } from '../../pocket/stats.js'
import { hash32 } from '../../sim/score.js'
import { apexBiome } from '../../v2/fight/party.js'
import { receive } from '../../v2/shops/economy.js'
import { quietNodes, spread } from './sites.js'

/** How near a challenger must be to call her out, metres. */
export const NOTICE_M = 12
/** Walking this far from a challenge she has not answered refuses it. */
export const WALK_OFF_M = 18
/** How near she must stand to talk, metres. */
export const TALK_M = 6
/** Game seconds before a challenger she refused, fled or lost to calls her out again. */
export const REARM_S = 1800
/** Rooms below this top level hold no challengers: the opening is for learning. */
export const CHALLENGE_FROM = 8
const APART_M = 40
const PRO_ABOVE = 12
const PRO_FROM = 20
const SEED = 7717
const ID = 'trainer:'
const ROLES = [['challenger', 0.45], ['chatter', 0.25], ['wanderer', 0.18], ['pro', 0.12]]
export const NAMES = ['Ansel', 'Bryn', 'Cato', 'Dara', 'Ezra', 'Fen', 'Greer', 'Hale', 'Isa', 'Joss', 'Kit', 'Lark', 'Marlo', 'Nell', 'Orin', 'Pell', 'Quill', 'Rue', 'Sorrel', 'Tam', 'Una', 'Vesper', 'Wren', 'Yarrow']
const SPOIL_MUL = 1.5

export const isTrainerFighter = (id) => id.startsWith(ID)

const partySize = (level, role) => {
  if (role === 'pro') return 4
  return level < 10 ? 1 : level < 25 ? 2 : 3
}

/** The forms a trainer of this level and biome keeps: the highest tier whose wild band has begun, as a quest's foe. */
export function poolOf(biome, level) {
  const open = Object.values(FORMS).filter((f) => f.biome === biome && f.tier !== 'A' && apexBiome(f) === null && TIERS[f.tier].wild[0] <= level)
  if (open.length === 0) throw new Error(`trainers: no ${biome} form is wild at level ${level}`)
  const top = Math.max(...open.map((f) => TIERS[f.tier].wild[0]))
  return open.filter((f) => TIERS[f.tier].wild[0] === top).sort((a, b) => (a.form < b.form ? -1 : 1))
}

function partyOf(seed, n, biome, level, role) {
  const pool = poolOf(biome, level), size = partySize(level, role)
  return Array.from({ length: size }, (_, k) => {
    const F = pool[hash32(seed, n, k, SEED) % pool.length]
    return { id: `${ID}${n}:${k}`, form: F.form, tier: F.tier, level: Math.max(1, level - k), ...(k > 0 ? { reserve: true } : {}) }
  })
}

// What she may be asked: how to beat a form of the room, one element that is strong against it and two that are not.
function askOf(seed, n, biome) {
  const pool = Object.values(FORMS).filter((f) => f.biome === biome && apexBiome(f) === null).sort((a, b) => (a.form < b.form ? -1 : 1))
  const F = pool[hash32(seed, n, 11, SEED) % pool.length]
  const pick = (list, k) => list[hash32(seed, n, k, SEED) % list.length]
  const strong = ELEMENTS.filter((e) => matchup(e, F.elements) > 1), weak = ELEMENTS.filter((e) => matchup(e, F.elements) <= 1)
  if (strong.length === 0) return null
  const good = pick(strong, 12), first = pick(weak, 13), second = pick(weak.filter((e) => e !== first), 14)
  const options = [good, first, second].sort((a, b) => hash32(seed, n, a.length, a.charCodeAt(0)) - hash32(seed, n, b.length, b.charCodeAt(0)))
  return { form: F.form, good, options }
}

/** Every trainer of `world`: { n, id, room, biome, name, role, level, party, x, y, z, asks, teaches, holds, seed }, 2-3 a room outside corrupted ones, the first of a key room challengers who each `holds` one lock's key. A pure function of the world. */
export function trainerRoster(world) {
  const { seed, content, graph } = world
  const taught = RECIPES.filter((r) => r.learn === 'taught').sort((a, b) => (a.id < b.id ? -1 : 1))
  const out = []
  for (const room of content.rooms) {
    if (room.corrupt) continue
    const biome = graph.rooms[room.id].biome
    const nodes = spread(quietNodes(world, room.id), 2 + hash32(seed, room.id, 1, SEED) % 2, APART_M, (q) => hash32(seed, q.id, 2, SEED))
    const held = content.locks.filter((l) => l.key === room.id && l.kind !== 'ability' && l.kind !== 'guardian')
    for (const [k, node] of nodes.entries()) {
      const n = out.length
      const roll = hash32(seed, n, 3, SEED) / 2 ** 32
      let sum = 0
      let role = ROLES.find(([, w]) => (sum += w) > roll)[0]
      if (role === 'challenger' && room.level.hi < CHALLENGE_FROM) role = 'chatter'
      if (role === 'pro' && room.level.hi < PRO_FROM) role = 'chatter'
      const holds = k < held.length ? held[k].id : null
      if (holds !== null) role = 'challenger'
      const above = 1 + hash32(seed, n, 4, SEED) % 2
      const level = room.level.hi + (role === 'pro' ? PRO_ABOVE + above : above)
      const talks = role === 'chatter' || role === 'wanderer'
      out.push({
        n, id: `${ID}${n}`, room: room.id, biome, role, level, x: node.x, y: node.y, z: node.z, seed: hash32(seed, n, 5, SEED),
        name: `${NAMES[hash32(seed, n, 6, SEED) % NAMES.length]} of the ${biome}`, party: partyOf(seed, n, biome, level, role),
        asks: talks ? askOf(seed, n, biome) : null,
        teaches: talks && hash32(seed, n, 7, SEED) % 3 === 0 ? taught[hash32(seed, n, 8, SEED) % taught.length].id : null,
        holds,
      })
    }
  }
  return out
}

const recipeLine = (r) => `Mix ${Object.entries(r.needs).map(([trait, k]) => `${k} of ${trait}`).join(' and ')}${r.with === null ? '' : ` with ${ITEMS[r.with].name}`} and you get ${ITEMS[r.product].name}. It has ${r.hint}.`
const leaderOf = (t) => t.party[0]

export class Trainers {
  constructor(game) {
    this.game = game
    this.roster = trainerRoster(game.world)
    this.beaten = new Set() // n of each trainer beaten; they pay once
    this.asked = new Set() // n of each trainer whose question she answered
    this.told = new Set() // n of each trainer who told her their recipe
    this.rearmAt = new Map()
    this.challenged = null // the trainer whose challenge she has not answered
    this.fights = 0
  }

  get(id) {
    const t = this.roster.find((q) => q.id === id)
    if (t === undefined) throw new Error(`trainers: no trainer ${id}`)
    return t
  }

  #distance(t) {
    return Math.hypot(t.x - this.game.player.x, t.z - this.game.player.z)
  }

  /** The trainer who holds the key of lock `id`, or null. */
  holderOf(id) {
    const t = this.roster.find((q) => q.holds === id)
    return t === undefined ? null : t
  }

  /** Whether `t` will call her out when she comes near. */
  ready(t) {
    return !this.beaten.has(t.n) && this.game.clock.seconds >= (this.rearmAt.get(t.n) ?? -Infinity)
  }

  /** The challenger within NOTICE_M who should call her out now, or null. The caller applies `trainer-hail`. */
  due() {
    const { game } = this
    if (game.fight.busy || game.surveying || this.challenged !== null) return null
    for (const t of this.roster) {
      if (t.role !== 'challenger' || !this.ready(t)) continue
      if (this.#distance(t) <= NOTICE_M) return t.id
    }
    return null
  }

  // Refusing and fleeing are the one public act (trust.md): known everywhere at once.
  #dishonour(t) {
    this.game.host.publicAct('flee', 'trainer', t.x, t.z)
    this.rearmAt.set(t.n, this.game.clock.seconds + REARM_S)
  }

  /** Each frame: walking off from a challenge refuses it; a fight that took her away from it drops it. */
  update() {
    const t = this.challenged
    if (t === null) return
    if (this.game.fight.busy) {
      this.challenged = null
      this.rearmAt.set(t.n, this.game.clock.seconds + REARM_S)
    } else if (this.#distance(t) > WALK_OFF_M) {
      this.challenged = null
      this.#dishonour(t)
    }
  }

  /** Where a trainer's creature stands, for FightHost. */
  stand(fighterId) {
    const t = this.roster[Number(fighterId.slice(ID.length).split(':')[0])]
    if (t === undefined) throw new Error(`trainers: no trainer of ${fighterId}`)
    return { x: t.x, z: t.z, runV: 0 }
  }

  /** The encounter FightHost.begin takes: one creature out, the rest in reserve, none tameable. */
  encounter(t) {
    const lead = leaderOf(t), danger = Math.min(1, t.level / 60)
    return {
      id: `${SEED},${t.n},${this.fights++}`, trainerN: t.n, family: FORMS[lead.form].family, form: lead.form, tier: lead.tier, level: lead.level, danger, roadM: 0, rewardMul: 1 + SPOIL_MUL * danger, reaction: 'stalk',
      x: t.x, z: t.z, corrupt: null, trainer: { id: t.id }, local: true, pack: t.party.map((p) => ({ ...p })),
    }
  }

  /** A fight finished: a win pays the spoils once; a flight costs her honour; a loss only rearms them. */
  fightDone(result, enc) {
    if (enc.trainerN === undefined) return
    const { game } = this, t = this.roster[enc.trainerN]
    if (result.winner === 'players' && !result.fled) {
      this.beaten.add(t.n)
      game.purse = receive(game.purse, rollLoot(`chest-${leaderOf(t).tier}`, game.world.seed, [t.n], Math.floor(game.clock.elapsed / 24)))
      if (t.holds !== null) game.locks.gain(t.holds)
    } else if (result.fled) this.#dishonour(t)
    else this.rearmAt.set(t.n, game.clock.seconds + REARM_S)
  }

  save() {
    return { beaten: [...this.beaten], asked: [...this.asked], told: [...this.told], fights: this.fights }
  }

  restore(doc) {
    this.beaten = new Set(doc.beaten)
    this.asked = new Set(doc.asked)
    this.told = new Set(doc.told)
    this.fights = doc.fights
  }

  #hint(t) {
    const lead = leaderOf(t)
    return `${t.party.length} of mine have never lost. My ${lead.form} leads them, and it is L${lead.level}. I will not call you out; that would be cruel. But if you ask, I will not refuse.`
  }

  #greeting(t) {
    if (this.beaten.has(t.n)) return t.role === 'wanderer' ? 'Good to see you on the path again.' : 'You fought well. Mind how you go.'
    if (t.role === 'pro') return this.#hint(t)
    if (t.role === 'wanderer') return `I have walked the ${t.biome} for years and I would not trade a day of it.`
    const lead = leaderOf(t)
    return t.role === 'challenger' ? 'Fair fight, fair spoils. Any time.' : `I was just resting my ${lead.form}. It could use the practice, if you are of a mind to try us.`
  }

  /** What trainer `t` says now, as the panel's { name, text, options }. */
  panel(t) {
    if (t.asks !== null && !this.asked.has(t.n)) {
      return {
        name: t.name, text: `You look like you know your creatures. How do I beat a ${t.asks.form}? I keep losing to them.`,
        options: [...t.asks.options.map((e) => ({ id: `answer:${e}`, label: `Use ${e}` })), { id: 'answer:none', label: 'No idea' }],
      }
    }
    const options = []
    if (t.role !== 'wanderer' && !this.beaten.has(t.n)) options.push({ id: 'fight', label: t.role === 'pro' ? 'Ask for a fight' : 'Challenge them' })
    if (t.teaches !== null && !this.told.has(t.n) && !this.game.trade.known.has(t.teaches)) options.push({ id: 'recipe', label: 'Know any brews?' })
    return { name: t.name, text: this.#greeting(t), options }
  }

  hail(t) {
    if (t.role !== 'challenger' || this.beaten.has(t.n)) throw new Error(`trainers: ${t.id} has no challenge for her`)
    if (this.#distance(t) > NOTICE_M) throw new Error(`trainers: ${this.#distance(t).toFixed(1)} m from ${t.id}, notice reach is ${NOTICE_M}`)
    this.challenged = t
    return this.hailPanel(t)
  }

  /** The panel of the challenge she has not answered. */
  hailPanel(t) {
    const line = t.holds === null ? `You there! My ${leaderOf(t).form} wants a fight, and I want your coin.` : `You want ${this.game.locks.list.find((l) => l.id === t.holds).what}? I have it. Beat my ${leaderOf(t).form} and it is yours.`
    return { name: t.name, text: line, forced: true, options: [{ id: 'accept', label: 'Accept' }, { id: 'refuse', label: 'Refuse' }] }
  }

  #begin(t) {
    if (this.game.fight.busy) throw new Error('trainers: a fight is already on')
    this.game.fight.begin(this.encounter(t), this.game.player)
    return { name: t.name, text: '', options: [] }
  }

  choose(t, option) {
    const { game } = this
    if (option === 'accept' || option === 'refuse') {
      if (this.challenged !== t) throw new Error(`trainers: ${t.id} has not challenged her`)
      this.challenged = null
      if (option === 'accept') return this.#begin(t)
      this.#dishonour(t)
      return { name: t.name, text: 'So that is the kind of trainer you are. People will hear of this.', options: [] }
    }
    if (this.#distance(t) > TALK_M) throw new Error(`trainers: ${this.#distance(t).toFixed(1)} m from ${t.id}, talk reach is ${TALK_M}`)
    if (option === 'fight') {
      if (t.role === 'wanderer' || this.beaten.has(t.n)) throw new Error(`trainers: ${t.id} will not fight`)
      return this.#begin(t)
    }
    if (option === 'recipe') {
      if (t.teaches === null) throw new Error(`trainers: ${t.id} knows no recipe`)
      const r = RECIPES.find((q) => q.id === t.teaches)
      this.told.add(t.n)
      game.trade.known = new Set([...game.trade.known, r.id])
      return { name: t.name, text: recipeLine(r), options: [] }
    }
    if (option.startsWith('answer:')) {
      if (t.asks === null || this.asked.has(t.n)) throw new Error(`trainers: ${t.id} asked her nothing`)
      const said = option.slice('answer:'.length)
      this.asked.add(t.n)
      if (said !== 'none') game.host.publicAct('advice', said === t.asks.good ? 'good' : 'bad', t.x, t.z)
      return { ...this.panel(t), text: said === 'none' ? 'Fair enough. I will keep at it.' : 'Thanks. I will try that.' }
    }
    throw new Error(`trainers: no option ${option}`)
  }
}

const speakerNear = (game, t) => {
  const d = Math.hypot(t.x - game.player.x, t.z - game.player.z)
  if (d > TALK_M) throw new Error(`trainers: ${d.toFixed(1)} m from ${t.id}, talk reach is ${TALK_M}`)
}

export const TRAINER_EVENTS = {
  'trainer-hail'(game, { id }) {
    return game.trainers.hail(game.trainers.get(id))
  },
  'trainer-talk'(game, { id }) {
    if (game.fight.on) throw new Error('trainers: no talking mid-fight')
    const t = game.trainers.get(id)
    speakerNear(game, t)
    return game.trainers.panel(t)
  },
  'trainer-choose'(game, { id, option }) {
    return game.trainers.choose(game.trainers.get(id), option)
  },
}
