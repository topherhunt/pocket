// The Pocket quest layer in the running game (design/pocket/quests/engine.md, Host): builds the quest facts from the room's towns and sites, keeps the one PocketQuests, feeds it the player's trust, tongues, purse and the world events that can happen, and applies what it drains (trust events, coin, items, flags). Three-free.

import { PocketQuests, factsFromTalkWorld, epochOf } from './quests.js'
import { FORMS } from '../../pocket/stats.js'
import { ITEMS, candidates } from '../../pocket/items/index.js'
import { PEOPLES, START, createLog, merge, network, standing, encode, decode } from '../../pocket/trust.js'
import { PHRASEBOOKS, TIERS, heldTier } from '../../pocket/language.js'
import { open as speakerOpen, choose as speakerChoose } from '../../pocket/quests/places.js'
import { compass } from './world.js'
import { RECIPE, FEE, missing } from '../../pocket/quests/flare.js'
import { hash32 } from '../../sim/score.js'

// How near a place the player is counted as having reached it, metres past a town's own radius or flat for the rest.
const REACH = { town: 40, settlement: 60, cave: 50, site: 45 }
const NONHUMAN_ROLES = ['elder', 'trader', 'hunter', 'healer']
const NAMES = ['Ash', 'Brin', 'Corr', 'Dell', 'Esk', 'Fenn', 'Garo', 'Hale', 'Iri', 'Joss', 'Kell', 'Lumo', 'Mere', 'Nox', 'Orra', 'Pell']
const CAVE_HEAD = ['Weeping', 'Hollow', 'Cinder', 'Whisper', 'Raven', 'Salt', 'Drowned', 'Lantern', 'Gull', 'Bone', 'Moth']
const CAVE_TAIL = ['Mouth', 'Throat', 'Hole', 'Gallery', 'Warren', 'Deep']
const MAX_CAVES = 12
// Townsfolk bodies standing in for the speakers, until the peoples have bodies of their own.
const SPEAKER_BODY = { hermit: 'skald', leafkin: 'herbalist', windsworn: 'hunter', mirefolk: 'shepherd', bonewardens: 'shieldmaiden', rememberers: 'miner' }
// Seconds after the Pocket is opened before the survivor sets out up the shore (and the beast may come).
export const SET_OUT_S = 60
// How long, and how fast (m/s), the survivor walks inland once he has set out; the beast comes after he is gone.
export const WALK_OFF_S = 30
export const WALK_OFF_PACE = 1.3
const FOUND_KEPT = 6
// A quest's deadline allows for walking at this pace, metres per world minute (one real second).
const WALK_M_PER_MINUTE = 1.5
// A found quest's scene stands this far east of the place, metres.
const SCENE_OFFSET_M = 8
// The survivor's talk and the opening beast play the first four beats; reaching the first town records any a player skipped (a won first fight stays a win), so the beats behind it open.
const PRELUDE = [['survivor-met', {}, (f) => f.survivor], ['pocket-answered', { choice: 'stay' }, (f) => f.answer !== null], ['pocket-opened', {}, (f) => f.opened], ['beast-resolved', { how: 'retreat' }, (f) => f.beast !== null]]

const pick = (list, ...salt) => list[hash32(...salt) % list.length]

export class PocketHost {
  /**
   * `world` the TalkWorld of the room's towns. `biomeOf({x, z})` names a quest biome. `settlements` the nonhuman peoples' sites (`{id, people, biome, x, z}`), `caves` the cave mouths (`{x, z}`), `sites` the named places (`{id, name, kind, x, z}`), `hermit` his hut's site (`{x, z}`) or null off the island, `opening` the opening cove (`{x, z, nx, nz}`) or null. `held()` is the purse's `{ item: count }`, `slots()` its Pocket's slot count, `take(item)` removes one item from it. `deliver({from, text})` puts a letter on the inn's mail table. `night()` passes the night at the hermit's fire and settles the starter (main.js chooseStarter). `state` is a previous `save()` or null.
   */
  constructor(world, { biomeOf, settlements, caves, sites, hermit, opening, held, slots, slotsFree, take, deliver, night, fight, state = null }) {
    this.world = world
    this.deliver = deliver
    this.held = held
    this.slots = slots
    this.slotsFree = slotsFree
    this.fight = fight
    this.fighting = null
    this.take = take
    this.night = night
    this.hermit = hermit
    this.opening = opening
    this.at = { x: 0, z: 0 }
    this.secs = 0
    const extra = {
      biomeOf: (town) => biomeOf(town),
      settlements: settlements.map((s) => ({
        id: s.id, name: `${s.people} home at ${Math.round(s.x)}, ${Math.round(s.z)}`, people: s.people, biome: s.biome, x: s.x, z: s.z,
        npcs: NONHUMAN_ROLES.map((role, i) => ({ id: `${s.id}#${i}`, name: pick(NAMES, world.seed, i, Math.round(s.x), Math.round(s.z)), role, pronoun: 'they' })),
      })),
      caves: caves.slice(0, MAX_CAVES).map((c, i) => ({ id: `cave${i}`, name: `${pick(CAVE_HEAD, world.seed, i)} ${pick(CAVE_TAIL, world.seed, i, 7)}`, biome: biomeOf(c), x: c.x, z: c.z, near: null })),
      sites: sites.map((s) => ({ id: s.id, name: s.name, kind: s.kind, biome: biomeOf(s), x: s.x, z: s.z, near: null })),
      creatures: Object.values(FORMS).filter((F) => F.stage === 0).map((F) => ({ id: F.form, name: F.form, element: F.elements[0], biome: F.biome })),
    }
    this.facts = factsFromTalkWorld(world, extra)
    // Trust speaks of settlements by plain names: `s0`, `s1`, in the facts' order.
    this.trustId = new Map(this.facts.settlements.map((s, i) => [s.id, `s${i}`]))
    this.net = network(Object.fromEntries(this.facts.settlements.map((s) => [this.trustId.get(s.id), { people: s.people, x: s.x, z: s.z }])))
    this.towns = this.facts.settlements.filter((s) => s.people === 'humans')
    const has = (role) => (t) => t.npcs.some((n) => n.role === role)
    this.markTown = this._need(this.towns.find(has('enchanter')), 'an enchanter')
    this.makerTown = this._need(hermit === null ? this.markTown : this._makerTown(hermit, has('enchanter')), 'an enchanter beyond the first')
    this.guildTown = this._need(this.towns.filter(has('elder')).reduce((a, t) => (a === undefined || t.npcs.length > a.npcs.length ? t : a), undefined), 'an elder')
    // The scripted speakers (pocket/quests/places.js): one at each nonhuman settlement, and the hermit.
    this.speakers = [
      ...(opening === null ? [] : [{ id: 'survivor', kind: 'survivor', people: null, name: 'The survivor', body: 'fisherman' }]),
      ...this.facts.settlements.filter((s) => s.people !== 'humans').map((s) => ({ id: s.id, kind: 'people', people: s.people, name: s.npcs[0].name, body: SPEAKER_BODY[s.people] })),
      ...(hermit === null ? [] : [{ id: 'hermit', kind: 'hermit', people: null, name: 'The hermit', body: SPEAKER_BODY.hermit }]),
    ]
    this.restore(state)
  }

  _need(town, what) {
    if (town === undefined) throw new Error(`PocketHost: no human town has ${what}`)
    return town
  }

  /** The human town with an enchanter nearest the hermit's hut that is not the mark's, or the mark's when it is the only one. */
  _makerTown(hermit, hasEnchanter) {
    const others = this.towns.filter((t) => t !== this.markTown && hasEnchanter(t))
    if (others.length === 0) return this.markTown
    return others.reduce((a, t) => (Math.hypot(t.x - hermit.x, t.z - hermit.z) < Math.hypot(a.x - hermit.x, a.z - hermit.z) ? t : a))
  }

  /** A saved game's quests, trust, flags and debts, or a new game's. */
  restore(state) {
    this.log = createLog()
    this.minute = 0
    this.seq = 0
    this.flags = new Set()
    this.owed = { coins: 0, items: {} }
    this.seen = {}
    this.found = []
    this.inside = new Set()
    this.lastMinute = -1
    this.quests = new PocketQuests(this.facts, () => this._player(), { items: new Set(Object.keys(ITEMS)), yields: new Set(candidates('caverns', 'cave').map((i) => i.id)), fight: this.fight !== undefined, pace: WALK_M_PER_MINUTE, held: () => this.held(), take: (id) => this.take(id) })
    if (state === null) {
      this.questEvent('woke')
      return
    }
    this.quests.restore(state.quests)
    merge(this.log, state.log.map(decode))
    this.seq = state.seq
    this.minute = state.minute
    this.flags = new Set(state.flags)
    this.owed = { coins: state.owed.coins, items: { ...state.owed.items } }
    this.seen = { ...state.seen }
    this.found = [...state.found]
  }

  save() {
    return { quests: this.quests.save(), log: this.log.events.map(encode), seq: this.seq, minute: this.minute, flags: [...this.flags], owed: this.owed, seen: this.seen, found: this.found }
  }

  /** The tier of `people`'s tongue she holds: a phrasebook's, or for the Rememberers, whatever the hermit has taught her. */
  _tier(people) {
    if (people === 'rememberers') return TIERS.findLast((t) => this.flags.has(`taught:${t}`)) ?? null
    return heldTier(this.quests.main.facts.books[people].map((tier) => ({ people, tier })), people)
  }

  _player() {
    const books = PEOPLES.filter((p) => p in PHRASEBOOKS && PHRASEBOOKS[p].length > 0).flatMap((p) => this.quests.main.facts.books[p].map((tier) => ({ people: p, tier })))
    const standings = {}
    for (const p of PEOPLES) {
      const here = this.facts.settlements.filter((s) => s.people === p)
      standings[p] = here.length === 0 ? START[p] : Math.max(...here.map((s) => standing(this.log, this.trustId.get(s.id), this.minute, this.net)))
    }
    return { standing: standings, languages: Object.fromEntries(PEOPLES.map((p) => [p, p === 'rememberers' ? this._tier(p) : heldTier(books, p)])), items: Object.keys(this.held()), flags: [...this.flags] }
  }

  /** What `npcId` says to her now at `seconds`, as dialog lines (`quest` lines first, then what the effects gave her); `coins` is her purse. */
  lines(npcId, seconds, coins) {
    this.minute = Math.floor(seconds)
    const hook = this._humanHook(npcId)
    const lines = [...hook, ...this.quests.linesFor(npcId, epochOf(seconds), this.minute, coins)]
    const gifts = this._settle()
    if (lines.length > 0 && gifts.length > 0) lines.push({ ...lines[lines.length - 1], text: gifts.join(' '), moment: lines[lines.length - 1].moment })
    return lines
  }

  // The humans' side of the main line: the first enchanter reads the maker's mark and sends her to the maker's town, whose enchanter sends her on to the hermit, and the largest town's elder is the guild's leader and holds its piece.
  _humanHook(npcId) {
    const npc = this.quests.npcs.get(npcId)
    const town = this.facts.settlements.find((t) => t.id === npc.town)
    const { main } = this.quests, f = main.facts, done = main.done
    const toward = (t) => ({ x: t.x, z: t.z, label: t.name })
    const say = (text, to, moment) => ({ text, gesture: to === null ? 'talk-gesture' : 'talk-point', toward: to, claim: null, mood: 'neutral', unlocks: null, about: null, quest: null, moment })
    if (town.people !== 'humans') return []
    if (npc.role === 'enchanter' && town === this.markTown && !('ship.mark' in done) && 'ship.chest' in done && 'village' in done && 'pocket' in done) {
      this.questEvent('mark-read')
      if (this.makerTown === this.markTown) this.questEvent('maker-village-reached')
      const out = [say(`The mark is a maker's, from ${this.makerTown.name}. They made it for a boy. Ask for the enchanter there.`, toward(this.makerTown), 'errand.recall')]
      if (!f.intro) {
        this.questEvent('letter-given', { from: npc.name, text: 'To whoever keeps the guild\'s ledgers: this traveller carries a maker\'s Pocket and means well. Hear her out.' })
        out.push(say('I will write you a letter of introduction for the guild. It will be on the inn\'s table.', null, 'errand.recall'))
      }
      return out
    }
    if (npc.role === 'enchanter' && town === this.makerTown && 'ship.village' in done && !f.hermit && this.hermit !== null) return [say('That boy\'s father took up in a snow cave and keeps to himself. He will not welcome a crowd. Bring the Pocket to his door.', { x: this.hermit.x, z: this.hermit.z, label: 'the hermit\'s hut' }, 'errand.recall')]
    if (npc.role === 'elder' && town === this.guildTown && 'humans.intro' in done) {
      if (!('humans.guild' in done)) {
        this.questEvent('leader-met', { people: 'humans' })
        return [say('You carry the guild\'s letter. The enchanters keep ledgers of every Pocket made. Do right by this town and I will read you the part that matters.', null, 'errand.recall')]
      }
      if (!('humans.piece' in done)) {
        const warm = standing(this.log, this.trustId.get(town.id), this.minute, this.net) >= 10
        if (!warm) return [say('The town has not decided about you yet. Do right by it, and come back.', null, 'errand.recall')]
        this.questEvent('piece', { people: 'humans', tier: 'basic' })
        return [say('The ledger says the Pockets were made to hold the old strain in, not to hold creatures. That is the guild\'s half of the story.', null, 'errand.recall')]
      }
    }
    return []
  }

  /** The speakers she can talk to now: the survivor is not, once he has set out. */
  present() {
    return this.speakers.filter((k) => k.kind !== 'survivor' || !this.setOut())
  }

  /** Whether the survivor has set out up the shore: `SET_OUT_S` after the Pocket was opened. */
  setOut() {
    return this.seen.opened !== undefined && this.minute - this.seen.opened >= SET_OUT_S
  }

  /** Metres the survivor has walked inland since setting out, or null while he stands at the cove and once he has gone. */
  walkedOff() {
    if (!this.setOut()) return null
    const e = this.secs - (this.seen.opened + SET_OUT_S)
    return e >= 0 && e < WALK_OFF_S ? e * WALK_OFF_PACE : null
  }

  /** Whether the opening's beast is due: the Pocket is open, the survivor has walked out of sight, no beast resolved yet. */
  beastDue() {
    return this.setOut() && this.secs - (this.seen.opened + SET_OUT_S) >= WALK_OFF_S && this.quests.main.facts.beast === null
  }

  /** A main-line world event, e.g. `questEvent('apex-tamed', { biome })`: the beats it completed. */
  questEvent(type, args = {}) {
    const newly = this.quests.event({ type, minute: this.minute, ...args })
    if (type === 'pocket-opened' && this.seen.opened === undefined) this.seen.opened = this.minute
    if (type === 'letter-given') this.deliver({ from: args.from ?? 'a stranger', text: args.text ?? 'A letter of introduction, sealed, addressed to whoever will read it.' })
    this._settle()
    return newly
  }

  /** Once a frame at `seconds`, she at (x, z): the clock and her purse once a second, her arrivals at places. */
  update(seconds, x, z) {
    this.at = { x, z }
    this.secs = seconds
    const minute = Math.floor(seconds)
    if (minute === this.lastMinute) return
    this.lastMinute = minute
    this.minute = minute
    this._syncFlare()
    this._syncSlots()
    this._syncStanding()
    this.quests.tick(minute)
    for (const p of this._places()) {
      const near = Math.hypot(x - p.x, z - p.z) <= p.reach
      if (!near) this.inside.delete(p.id)
      else if (!this.inside.has(p.id)) {
        this.inside.add(p.id)
        this._arrive(p)
      }
    }
    this._settle()
  }

  _places() {
    if (this._placeList === undefined) {
      const towns = new Map(this.world.towns.map((t) => [t.town.id, t.town.radius]))
      this._placeList = [
        ...this.facts.settlements.map((s) => ({ id: s.id, x: s.x, z: s.z, kind: s.people === 'humans' ? 'town' : 'settlement', people: s.people, reach: s.people === 'humans' ? towns.get(s.id) + REACH.town : REACH.settlement })),
        ...this.facts.caves.map((c) => ({ id: c.id, x: c.x, z: c.z, kind: 'cave', reach: REACH.cave })),
        ...this.facts.sites.map((s) => ({ id: s.id, x: s.x, z: s.z, kind: 'site', reach: REACH.site })),
      ]
    }
    return this._placeList
  }

  _arrive(p) {
    const f = this.quests.main.facts
    if (p.kind === 'town' && !('village' in this.quests.main.done)) {
      for (const [type, args, played] of PRELUDE) if (!played(f)) this.questEvent(type, args)
      this.questEvent('village-reached')
    }
    if (p.kind === 'town' && f.mark && !f.makerVillage && p.id === this.makerTown.id) this.questEvent('maker-village-reached')
    if (p.kind === 'settlement') {
      if (p.people === 'rememberers' && 'door.ready' in this.quests.main.done && !f.doorOpened) this.questEvent('door-opened')
      if (!f.met[p.people]) this.questEvent('people-met', { people: p.people })
    }
    for (const l of this.quests.visit(p.id, this.minute)) this.found = [...this.found, l.text].slice(-FOUND_KEPT)
  }

  /** The purse's Pocket slots counted past the first look at them: a bought slot is `slot-bought`. */
  _syncSlots() {
    const n = this.slots()
    if (this.seen.slots === undefined) this.seen.slots = n
    else if (n > this.seen.slots && !this.quests.main.facts.slot) this.questEvent('slot-bought')
    this.seen.slots = Math.max(this.seen.slots, n)
  }

  /** Each people's standing as it now is, told to the main line when it moves. */
  _syncStanding() {
    const standings = this._player().standing
    for (const p of PEOPLES) {
      const v = Math.round(standings[p])
      if (v !== (this.seen[`standing:${p}`] ?? 0)) {
        this.seen[`standing:${p}`] = v
        this.questEvent('standing', { people: p, value: v })
      }
    }
  }

  /** She took salvage from a wreck. */
  salvaged() {
    if (!this.quests.main.facts.chest) this.questEvent('chest-searched')
  }

  // Ingredients entering her purse count towards the alchemist's recipe; a flare gun there means the alchemist's craft was done, however it was paid.
  _syncFlare() {
    const held = this.held()
    for (const r of RECIPE) {
      const n = held[r.item] ?? 0
      const was = this.seen[r.item] ?? 0
      if (n > was) this.questEvent('flare-ingredient', { item: r.item, n: n - was })
      this.seen[r.item] = n
    }
    if ((held['flare-gun'] ?? 0) > 0 && !this.quests.main.flare.gun) {
      for (const m of missing(this.quests.main.flare)) this.questEvent('flare-ingredient', m)
      this.questEvent('flare-crafted', { coins: FEE })
    }
  }

  /** Applies what the quests queued; returns what she was given, as sentences. */
  _settle() {
    const gifts = []
    for (const e of this.quests.drain()) {
      const at = this._townOf(e.quest)
      if (e.kind === 'trust') this._trust(e.act, e.subject, at)
      else if (e.kind === 'reward') this._reward(e.reward, at, gifts)
      else throw new Error(`PocketHost: unknown effect ${e.kind}`)
    }
    return gifts
  }

  _townOf(questId) {
    const q = this.quests.quests.get(questId)
    const npc = this.quests.npcs.get(q.giver.id)
    return this.facts.settlements.find((s) => s.id === npc.town)
  }

  _trust(act, subject, town) {
    merge(this.log, [{ actor: 'player', seq: this.seq++, act, t: this.minute, x: Math.round(town.x), z: Math.round(town.z), place: this.trustId.get(town.id), subject, witnesses: [{ npc: 'giver', home: this.trustId.get(town.id) }] }])
  }

  _reward(r, town, gifts) {
    switch (r.kind) {
      case 'coin':
        this.owed.coins += r.amount
        gifts.push(`(You are given ${r.amount} coin.)`)
        break
      case 'item':
        this.owed.items[r.item] = (this.owed.items[r.item] ?? 0) + 1
        gifts.push(`(You are given ${r.item.replace(/-/g, ' ')}.)`)
        break
      case 'standing':
        this._trust('help', null, town)
        break
      case 'flag':
        this.flags.add(r.flag)
        break
      case 'phrasebook':
        this.flags.add('phrasebook-lead')
        break
      case 'lore':
      case 'nothing':
        break
      default:
        throw new Error(`PocketHost: unknown reward kind ${r.kind}`)
    }
  }

  _state() {
    return { main: this.quests.main, standing: this._player().standing, held: this.held(), flags: this.flags, tier: (p) => this._tier(p) }
  }

  _speaker(id) {
    const spk = this.speakers.find((x) => x.id === id)
    if (spk === undefined) throw new Error(`PocketHost: no speaker ${id}`)
    return spk
  }

  /** Applies a speaker's reply `r`: its events, trust acts (at the speaker's settlement, or the Rememberers' for the hermit), items taken and flags set. */
  _apply(spk, r) {
    for (const { type, ...args } of r.events) this.questEvent(type, args)
    for (const t of r.trust) this._trust(t.act, null, this._trustTown(spk, t.people))
    for (const item of r.take) this.take(item)
    for (const flag of r.flags) this.flags.add(flag)
    this._settle()
  }

  _trustTown(spk, people) {
    if (spk.kind === 'people') return this.facts.settlements.find((s) => s.id === spk.id)
    const town = this.facts.settlements.find((s) => s.people === people)
    if (town === undefined) throw new Error(`PocketHost: no ${people} settlement for ${spk.id}`)
    return town
  }

  /** Where she decides how a found quest ends: `[{ id: 'quest:<quest id>', x, z, name }]`, a few paces from the place so it never stands on a person. */
  scenes() {
    return this.quests.scenes().map((s) => ({ id: `quest:${s.id}`, x: s.x + SCENE_OFFSET_M, z: s.z, name: s.name }))
  }

  /** The resolutions of quest `id` she may take now: those she holds the means for, and a free Pocket slot where one needs it. */
  _options(id) {
    return this.quests.options(id).filter((r) => r.needs?.slot === undefined || this.slotsFree() >= r.needs.slot)
  }

  _sceneOf(id) {
    const q = this.quests.quests.get(id.slice('quest:'.length))
    if (q === undefined || this.quests.runs.get(q.id).stage !== 'found') throw new Error(`PocketHost: ${id} is not a scene she can stand in`)
    return q
  }

  _sceneSpeak(id) {
    const q = this._sceneOf(id)
    const text = [q.foundText, q.storyText].join(' ')
    return { name: this.quests.places.get(q.target).name, text, options: [...this._options(q.id).map((r) => ({ id: r.id, label: r.label })), { id: 'leave', label: 'Not yet' }] }
  }

  _sceneChoose(id, optionId) {
    const q = this._sceneOf(id)
    const name = this.quests.places.get(q.target).name
    if (optionId === 'leave') return { name, text: 'You step back, for now.', options: [] }
    const r = this._options(q.id).find((x) => x.id === optionId)
    if (r === undefined) throw new Error(`PocketHost: ${q.id} has no open resolution ${optionId}`)
    if (r.fight) {
      this.fighting = { quest: q.id, resolution: r.id }
      this.fight({ id: `quest:${q.id}`, biome: this.quests.places.get(q.target).biome })
      return { name, text: 'It turns on you.', options: [] }
    }
    this.quests.resolve(q.id, r.id)
    return { name, text: `It is done. Go back and tell ${q.giver.name}, in ${q.town.name}.`, options: [] }
  }

  /** The fight a quest asked for is over: a win settles the quest, anything else leaves the scene open for another try. */
  questFight(won) {
    const f = this.fighting
    if (f === null) throw new Error('PocketHost: no quest fight is on')
    this.fighting = null
    if (won) this.quests.resolve(f.quest, f.resolution)
    return won
  }

  /** Speaker `id` hailed at `seconds`: `{ name, text, options: [{ id, label }] }`. */
  speak(id, seconds) {
    this.minute = Math.floor(seconds)
    if (id.startsWith('quest:')) return this._sceneSpeak(id)
    const spk = this._speaker(id)
    const r = speakerOpen(spk, this._state())
    this._apply(spk, r)
    return { name: spk.name, text: r.text, options: r.options }
  }

  /** Option `optionId` of speaker `id` chosen: its words, then what the speaker offers next. The hermit's night passes first when it is one. */
  choose(id, optionId, seconds) {
    this.minute = Math.floor(seconds)
    if (id.startsWith('quest:')) return this._sceneChoose(id, optionId)
    const spk = this._speaker(id)
    const r = speakerChoose(spk, this._state(), optionId)
    this._apply(spk, r)
    let text = r.text
    if (r.night) {
      this.night()
      text = `${text} Morning. `
    }
    if (r.options.length > 0) return { name: spk.name, text, options: r.options }
    const next = speakerOpen(spk, this._state())
    this._apply(spk, next)
    return { name: spk.name, text: r.night ? text + next.text : text, options: next.options }
  }

  /** The shop host's 0-100 trust for a counter key `<town index>:<building>`: the humans' standing at that town, -100..100 shifted. */
  shopTrust(key) {
    const town = this.facts.settlements[Number(key.split(':')[0])]
    return (standing(this.log, this.trustId.get(town.id), this.minute, this.net) + 100) / 2
  }

  /** The coin and items quests owe her purse, cleared; null when nothing is owed. */
  takeOwed() {
    if (this.owed.coins === 0 && Object.keys(this.owed.items).length === 0) return null
    const out = this.owed
    this.owed = { coins: 0, items: {} }
    return out
  }

  /** The Quests tab: open quests and goals, then what she found lately. */
  tab() {
    const open = this.quests.tab()
    const f = this.quests.main.facts
    if (this.hermit !== null && 'ship.village' in this.quests.main.done && !f.hermit) open.push(this._hermitMarker())
    return [...open, ...(this.found.length > 0 ? ['', 'Lately:', ...this.found] : [])]
  }

  /** The Quests tab's marker for the hermit's hut: distance and compass bearing from where she was last seen. */
  _hermitMarker() {
    const dx = this.hermit.x - this.at.x, dz = this.hermit.z - this.at.z
    return `The hermit's hut, ${(Math.hypot(dx, dz) / 1000).toFixed(1)} km ${compass(dx, dz)}, under the snow.`
  }
}
