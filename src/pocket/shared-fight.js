// A wild fight several clients hold at once, design/pocket/systems/netplay.md, Over the wire: the relay's ordered events
// (start, join, picks, kneel, lock, gather, leave, drop, end) in, one deterministic fight out. Every client applies the same
// events in the same order, so every client's combat.js log is the same. Pure; scripts/check-fight-net.mjs drives it.

import { addPlayer, dropPlayer, joinWild, resolveRound, sendNext, startFight, trainerPotion } from './combat.js'
import { GATHER_M, joiner } from './gather.js'
import { MOVES } from './moves.js'
import { DRAW_M, KNEEL_S, PER_SIDE, ROUND_S, drawIn, drawRoll, lockRound } from './netplay.js'
import { allyFighter, fighter, wildFighter } from './stats.js'

export const pidOf = (n) => `p${n}`
// A creature's id inside a shared fight: two players' sixes both have an m1.
export const fightId = (pid, id) => `${pid}/${id}`
export const localId = (pid, id) => (id.startsWith(`${pid}/`) ? id.slice(pid.length + 1) : id)

const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)

// A roster is { six: [{ id, form, level, hp, respect, moves: [4 names] }], out: [id], freeSlot, hp }: all a fighter is beyond (form, level).
function playerOf(pid, r) {
  const six = r.six.map((c) => fighter(fightId(pid, c.id), c.form, c.level, { hp: c.hp, respect: c.respect, moves: c.moves.map(moveOf) }))
  return { id: pid, side: 'A', stance: 'noble', freeSlot: r.freeSlot, six, out: r.out.map((id) => fightId(pid, id)) }
}

const moveOf = (name) => {
  if (!MOVES[name]) throw new Error(`SharedFight: no move ${name}`)
  return MOVES[name]
}


export class SharedFight {
  /** `ev` is the relay's start event: { fight, n, seed, at, wild: [{ id, form, level, corrupt, x, z }], roster, rules: { reserve, allies, sharp, pinned, corrupt, potions } } (FightShare.begin). */
  constructor(ev) {
    this.id = ev.fight
    this.host = ev.n
    this.at = { x: ev.at.x, z: ev.at.z }
    this.members = new Map() // client n -> pid
    const { reserve, allies, sharp, pinned, corrupt, potions } = ev.rules
    this.wild = new Map([...ev.wild, ...reserve].map((w) => [w.id, w])) // everything wild that has been in it, where it stood
    this.potions = potions // the trainer's, spent the same on every client
    this.picks = new Map() // pid -> the round's pick
    this.kneeling = new Set() // client n
    this.waited = 0
    this.closed = false
    const pid = pidOf(ev.n)
    this.fight = startFight({ seed: ev.seed, players: [playerOf(pid, ev.roster)], wild: ev.wild.map(wildFighter), reserve: reserve.map(wildFighter), allies: allies.map(allyFighter), sharp, pinned, corrupt })
    this.fight.players.get(pid).hp = ev.roster.hp
    this.members.set(ev.n, pid)
  }

  /** The round now collecting picks. */
  get round() {
    return this.fight.round + 1
  }

  /** Client numbers of the players still in the fight. */
  get present() {
    return [...this.members].filter(([, pid]) => this.fight.players.get(pid).present).map(([n]) => n)
  }

  get over() {
    return this.fight.over
  }

  /** Seconds pass: a round with a pick in it is running down its clock. */
  tick(dt) {
    if (this.picks.size > 0) this.waited += dt
  }

  /** The round to lock if the clock says so, else null. The authority sends the lock (netplay.js authority). */
  due() {
    if (this.fight.over || this.present.length < 2 || this.picks.size === 0) return null
    const missing = this.present.filter((n) => !this.picks.has(this.members.get(n)))
    if (missing.length === 0) return null
    const kneeling = missing.some((n) => this.kneeling.has(n))
    return this.waited >= (kneeling ? KNEEL_S : ROUND_S) ? this.round : null
  }

  /** One relay event, in order. Returns { events, resolved }: what combat.js said, and whether a round resolved. */
  apply(ev) {
    const none = { events: [], resolved: false }
    if (ev.kind === 'end') { this.closed = true; return none }
    if (ev.kind === 'join') {
      if (this.members.size >= PER_SIDE) throw new Error(`SharedFight: ${ev.n} joins a full fight`)
      const pid = pidOf(ev.n)
      addPlayer(this.fight, playerOf(pid, ev.roster), ev.wild.map(wildFighter))
      this.fight.players.get(pid).hp = ev.roster.hp
      for (const w of ev.wild) this.wild.set(w.id, w)
      this.members.set(ev.n, pid)
      return none
    }
    if (ev.kind === 'gather') {
      if (this.fight.over || ev.round !== this.fight.round) return none
      this.wild.set(ev.wild.id, ev.wild)
      return { events: [joinWild(this.fight, wildFighter(ev.wild))], resolved: false }
    }
    const pid = this.members.get(ev.n)
    if (pid === undefined) throw new Error(`SharedFight: ${ev.kind} from ${ev.n}, who isn't in ${this.id}`)
    if (ev.kind === 'kneel') { this.kneeling.add(ev.n); return none }
    if (ev.kind === 'unkneel') { this.kneeling.delete(ev.n); return none }
    if (this.fight.over) return none
    if (ev.kind === 'picks') {
      if (ev.round !== this.round || !this.fight.players.get(pid).present) return none
      this.picks.set(pid, ev.pick)
      this.kneeling.delete(ev.n)
      return this.#settle(false, [])
    }
    if (ev.kind === 'lock') return ev.round === this.round ? this.#settle(true, []) : none
    if (ev.kind === 'leave' || ev.kind === 'drop') {
      const gone = dropPlayer(this.fight, pid)
      this.picks.delete(pid)
      this.kneeling.delete(ev.n)
      return this.fight.over ? { events: gone, resolved: false } : this.#settle(false, gone)
    }
    throw new Error(`SharedFight: no event ${ev.kind}`)
  }

  // `pick` with a Hold for every creature of `pid` it leaves unordered: a short pick must not stop every client's fight.
  #hold(pid, pick = { actions: {} }) {
    const actions = { ...pick.actions }
    for (const c of this.fight.creatures.values()) if (c.owner === pid && c.out && !(c.id in actions)) actions[c.id] = { kind: 'hold' }
    // A flee the rules forbid (a rooted creature) is a Run that does not happen, not an error on every client.
    const rooted = [...this.fight.creatures.values()].some((c) => c.owner === pid && c.out && c.status.root)
    return { ...pick, flee: pick.flee && !rooted && !this.fight.pinned, actions }
  }

  // A pick combat.js refuses (an unowned creature, an unaffordable move) must not stop every client's fight: each is tried alone on a copy, and one that throws becomes a Hold.
  #sane(picks) {
    const holds = new Map([...picks.keys()].map((pid) => [pid, this.#hold(pid)]))
    return new Map([...picks].map(([pid, pk]) => {
      try { resolveRound(structuredClone(this.fight), new Map([...holds, [pid, pk]])) } catch { return [pid, holds.get(pid)] }
      return [pid, pk]
    }))
  }

  // Resolves the round if every present player has picked (or `force`, the clock having run out: the late Hold).
  #settle(force, before) {
    const present = [...this.members.values()].filter((pid) => this.fight.players.get(pid).present)
    const locked = lockRound(present, this.picks, force ? ROUND_S : 0)
    if (locked === null) return { events: before, resolved: false }
    const picks = this.#sane(new Map([...locked].map(([pid, pk]) => [pid, this.#hold(pid, pk === 'hold' ? undefined : pk)])))
    this.picks.clear()
    this.kneeling.clear()
    this.waited = 0
    return { events: [...before, ...resolveRound(this.fight, picks), ...this.#trainerActs()], resolved: true }
  }

  // Between rounds a trainer matches her numbers from the reserve and tends the worst hurt, as FightSession does alone. Part of the round, so every client does it.
  #trainerActs() {
    const { fight } = this
    if (!fight.sharp || fight.over) return []
    const out = (test) => [...fight.creatures.values()].filter((c) => test(c) && c.out).length
    const acts = []
    if (out((c) => c.side !== 'wild') > out((c) => c.side === 'wild')) acts.push(sendNext(fight))
    if (this.potions > 0) {
      const potion = trainerPotion(fight)
      if (potion !== null) { this.potions--; acts.push(potion) }
    }
    return acts.filter((e) => e !== null)
  }

  /**
   * What a client that has only just got the area loaded draws of the fight as it stands now: the wild creatures still in it where the fight
   * held them, the ones it has already lost (the world must not show them alive), and the players' creatures out.
   */
  scene() {
    const all = [...this.fight.creatures.values()]
    return {
      standing: all.filter((c) => c.side === 'wild' && c.out).map((c) => ({ id: c.id, ...this.wild.get(c.id) })),
      gone: all.filter((c) => c.side === 'wild' && !c.out && c.gone).map((c) => c.id),
      players: all.filter((c) => c.owner !== null && c.out),
    }
  }

  /** How many creatures a joiner may send out: together no more than the wild ones, and at least one (netplay.md, The players' side). */
  outFor(wantOut) {
    const wild = [...this.fight.creatures.values()].filter((c) => c.side === 'wild' && c.out).length
    const others = [...this.fight.creatures.values()].filter((c) => c.owner !== null && c.out).length
    return Math.max(1, Math.min(wantOut, wild - others))
  }

  /** The stranger of `candidates` ({ id, form, level, x, z }) who joins after the round just resolved, or null (gather.js). The authority publishes it. */
  gathering(candidates) {
    if (this.fight.sharp) return null
    const creatures = [...this.fight.creatures.values()]
    const mine = creatures.filter((c) => c.owner !== null && c.out), wild = creatures.filter((c) => c.side === 'wild' && c.out)
    if (mine.length === 0) return null
    const near = candidates.filter((c) => !this.fight.creatures.has(c.id) && dist(c, this.at) <= GATHER_M).sort((a, b) => dist(a, this.at) - dist(b, this.at) || (a.id < b.id ? -1 : 1))
    return joiner(this.fight.seed, this.fight.round, near, Math.max(...mine.map((c) => c.level)), mine.length, wild.length, creatures.filter((c) => c.side === 'wild').length)
  }

  /** The wild creatures the next joiner draws in from `candidates` ({ id, form, level, x, z }): the nearest within DRAW_M of the fight, any family, when the seeded roll for that join says so (netplay.md, Ganging up). */
  drawnIn(candidates) {
    if (this.fight.sharp) return []
    const standing = [...this.fight.creatures.values()].filter((c) => c.side === 'wild' && c.out).length
    const near = candidates.filter((c) => !this.fight.creatures.has(c.id) && dist(c, this.at) <= DRAW_M).sort((a, b) => dist(a, this.at) - dist(b, this.at) || (a.id < b.id ? -1 : 1))
    return near.slice(0, drawIn(drawRoll(this.fight.seed, this.members.size), standing, near.length))
  }
}
