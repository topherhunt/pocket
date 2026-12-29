// Runs the simulator's one battle from sight to end (battle-experience.md): the wild creature hopping about, seeing her, coming; the ring; choosing; rounds acted out from combat.js's events; walking out and being chased; the faint. Every wait and tween is on the simulator's own clock, so slow time slows all of it.
import THREE from '../three-instance.js'
import { giveAdvantage, redeploy, resolveRound, startFight } from '../pocket/combat.js'
import { CHASE_CHANCE, chaseRoll, notices } from '../pocket/encounter.js'
import { matchup } from '../pocket/elements.js'
import { fighter, wildFighter } from '../pocket/stats.js'
import { typeOf } from '../pocket/moves.js'
import { POTIONS } from '../pocket/items/data.js'
import { LIE_S } from '../pocket/posture.js'
import { Actor } from './actor.js'
import { layOut, marks } from './ground.js'
import { Bars } from './panel.js'
import { FX_COLOR } from './fx/colors.js'
import { deed, effect, used } from './words.js'

const LOOK_M = 53 // how far sight's flood runs
const COME_S = 6 // the longest a creature takes to reach her
const HEAR_M = 7 // it hears her this near, wherever it faces
const FLEE_S = 5
const GIVE_M = 0.3, YANK_S = 0.34 // a ring that holds her gives this far, then has her back inside in this long
const ACTION_S = 2.7 // an action is given at least this long
const POCKET_LIGHT = 0x9fe8ff
const ME = 'me', FOE = 'foe'
const TIP = { potion: 'Restores half its health.', 'potion-greater': 'Restores all its health.', 'eyebright-wash': 'Clears its sight.', 'ward-fire': 'Fire lands softly for a few rounds.', 'calming-draught': 'A gift for the wild creature.' }

export class Director {
  /** `kit`: { scene, bodies, ground, panel, ring, overlay, fx, sound, pouch, player, eye, portraits, moves, warm }; `eye` is where her head is, and `warm` readies the effects of [element, type] pairs. */
  constructor(kit) {
    Object.assign(this, kit, { now: 0, waits: [], tweens: [], epoch: 0, yank: null, forced: false, state: 'off', own: null, foe: null, bars: {}, fight: null, seed: 1, stance: 'noble', bag: { potion: 3, 'potion-greater': 1, 'eyebright-wash': 1, 'ward-fire': 1, 'calming-draught': 2 } })
    this.beaten = new Set(JSON.parse(localStorage.getItem('battle-beaten') ?? '[]'))
    this.sight = 18
  }

  // --- time -------------------------------------------------------------------------------------------------------------
  /** Resolves after `s` seconds of the simulator's clock; never, once the battle has been cut off. */
  wait(s) { return new Promise((go) => this.waits.push({ at: this.now + s, go })) }
  tween(s, step) { return new Promise((go) => this.tweens.push({ from: this.now, s, step, go })) }
  /** Drops whatever is under way and runs `scene` instead. */
  cut(scene) { this.waits = []; this.tweens = []; this.onPress = null; this.busy = false; this.out = 0; this.epoch++; scene.call(this).catch((e) => { this.failed = e; throw e }) }

  update(dt) {
    this.now += dt
    for (const w of this.waits.splice(0)) if (w.at <= this.now) w.go(); else this.waits.push(w)
    for (const t of this.tweens.splice(0)) { const k = Math.min(1, (this.now - t.from) / t.s); t.step(k); if (k < 1) this.tweens.push(t); else t.go() }
    this.think?.(dt)
    this.watchRing(dt)
    for (const a of [this.own, this.foe]) if (a) a.update(dt)
  }

  // --- set-up -----------------------------------------------------------------------------------------------------------
  /** Starts over: `six`: [{ form, level }], `wild`: { form, level }. */
  reset({ six, wild }) {
    this.clear()
    this.setup = { six, wild }
    this.seed = (Math.random() * 2 ** 31) | 0
    this.six = six.map((c, i) => fighter(`own${i}`, c.form, c.level, { respect: 60 }))
    this.spawn()
    this.cut(this.roam)
  }
  clear() {
    for (const k of ['own', 'foe']) { this[k]?.dispose(); this[k] = null }
    for (const k of Object.keys(this.bars)) { this.bars[k].dispose(); delete this.bars[k] }
    this.fight = null
    this.think = null
    this.panel.close()
    this.panel.log = []
    this.yank = null
    this.ring.close()
    this.fx.clear()
    this.overlay.red = 0
    this.overlay.say('')
    this.pouch.visible = false
  }
  put(actor, x, z) { actor.x = x; actor.z = z; actor.y = this.ground.heightAt(x, z) }
  spawn() {
    const { player, ground } = this, sight = Math.min(this.sight, 36), flood = ground.reach(player.x, player.z, LOOK_M), foe = this.foe = new Actor(this.bodies, this.setup.wild.form, this.setup.wild.level)
    // Within a short walk of being seen, ahead of her where it can be.
    let best = null
    for (let i = 0; i < 600; i++) {
      const a = player.yaw + (Math.random() - 0.5) * 6.28 * (i / 600), d = sight + 3 + 5 * Math.random(), x = player.x - Math.sin(a) * d, z = player.z - Math.cos(a) * d, m = flood.at(x, z)
      if (ground.inside(x, z, 14) && ground.free(x, z) && m > sight + 1 && m < sight + 14 && m < LOOK_M) { best = { x, z }; break }
    }
    if (!best) throw new Error('spawn: nowhere to put the wild creature')
    this.put(foe, best.x, best.z)
    this.home = best
    foe.heading = Math.random() * 6.28
    this.scene.add(foe.mesh)
  }

  // --- the wild creature before the battle ------------------------------------------------------------------------------
  /** Moves `actor` toward (x, z) at `speed`: small ones hop, fish bounce. Returns the metres left. */
  travel(actor, x, z, speed, dt) {
    const dx = x - actor.x, dz = z - actor.z, d = Math.hypot(dx, dz), step = Math.min(d, speed * dt)
    if (d > 1e-3) { actor.face(x, z, dt * 1.6); this.put(actor, actor.x + (dx / d) * step, actor.z + (dz / d) * step) }
    this.hop(actor, step)
    return d - step
  }
  hop(actor, step) {
    const [far, high] = actor.swims ? [1.7, 0.9] : actor.size < 1 && !actor.floats ? [0.45 + 0.5 * actor.size, 0.1 + 0.16 * actor.size] : [1, 0]
    actor.gone = (actor.gone ?? 0) + step
    const k = (actor.gone / far) % 1
    actor.lift = high * 4 * k * (1 - k)
    actor.squash = high ? 0.22 * Math.max(0, 1 - Math.min(k, 1 - k) * 7) : 0
    if (actor.swims) actor.lift -= 0.6 * Math.min(1, actor.aloft) // it bounces off the ground itself
  }
  rest(actor) { actor.lift = 0; actor.squash = 0; actor.gone = 0 }

  async roam() {
    this.state = 'roam'
    const { foe, ground } = this
    this.look()
    for (;;) {
      foe.play(Math.random() < 0.5 ? 'idle' : 'graze')
      await this.wait(0.8 + 1.6 * Math.random())
      if (Math.hypot(foe.x - this.player.x, foe.z - this.player.z) < HEAR_M) { // steps behind it: it turns to look
        await this.tween(0.5, () => foe.face(this.player.x, this.player.z, 0.05))
        continue
      }
      const a = Math.random() * 6.28, r = 1.5 + 4 * Math.random(), to = { x: this.home.x + Math.cos(a) * r, z: this.home.z + Math.sin(a) * r }
      if (!ground.free(to.x, to.z) || !ground.steps(foe.x, foe.z, to.x, to.z)) continue
      foe.play('walk', 1.6)
      const s = Math.hypot(to.x - foe.x, to.z - foe.z) / 1.5
      let last = 0
      await this.tween(s, (k) => { this.travel(foe, to.x, to.z, 1.6, (k - last) * s); last = k })
      this.rest(foe)
    }
  }
  /** Whether it can see her: near enough by the way it would have to come, and in front of it or close by. */
  look() {
    let next = 0
    this.think = () => {
      if (this.now < next || this.now < (this.blindTo ?? 0)) return
      next = this.now + 0.4
      const { foe, player } = this, flat = Math.hypot(foe.x - player.x, foe.z - player.z)
      this.away = flat
      if (flat > this.sight) return
      const metres = foe.floats && !foe.swims ? flat : this.ground.reach(player.x, player.z, this.sight).at(foe.x, foe.z)
      if (metres <= this.sight && notices(foe, player, Infinity)) this.cut(this.come)
    }
  }

  async come() {
    this.state = 'coming'
    const { foe, player, ground, sound } = this
    this.think = null
    this.warm([this.wildNow(), ...this.six].flatMap((c) => c.moves.map((m) => [m.element, typeOf(m)])))
    this.rest(foe)
    foe.play('alert', 1.4)
    sound.call(foe, 'roar')
    const from = foe.heading, turn = Math.atan2(player.z - foe.z, player.x - foe.x) - from, by = Math.atan2(Math.sin(turn), Math.cos(turn))
    await this.tween(0.45, (k) => { foe.heading = from + by * k; foe.lift = 0.35 * Math.sin(k * Math.PI) })
    await this.wait(0.35)
    foe.fights(true)
    await this.close(5)
    this.cut(this.meet)
  }
  /** It comes to within reach of her, along the ground, in COME_S at the most. */
  async close(least) {
    const { foe, player, ground } = this, near = 3 + foe.size
    let flood = null, laid = -1
    foe.play('run')
    const start = ground.reach(player.x, player.z, LOOK_M).at(foe.x, foe.z), speed = Math.max(least, Number.isFinite(start) ? start / (COME_S - 1) : 0)
    await new Promise((go) => {
      this.think = (dt) => {
        if (Math.hypot(foe.x - player.x, foe.z - player.z) <= near) { this.think = null; return go() }
        if (this.now - laid > 0.5) { laid = this.now; flood = ground.reach(player.x, player.z, LOOK_M) }
        const to = (!foe.floats || foe.swims) && flood.next(foe.x, foe.z) || player
        this.travel(foe, to.x, to.z, speed, dt)
      }
    })
    this.rest(foe)
  }

  // --- into battle ------------------------------------------------------------------------------------------------------
  async meet() {
    const { foe, player, ground, overlay, sound, ring } = this
    this.state = 'battle'
    overlay.warp()
    sound.play('warp', null, { gain: 0.9 })
    const flat = Math.hypot(foe.x - player.x, foe.z - player.z) || 1, big = this.own ?? { size: 0.6 }
    this.arena = layOut(ground, player, { x: (foe.x - player.x) / flat, z: (foe.z - player.z) / flat }, big.size, foe.size)
    this.beenIn = false
    foe.fights(true)
    foe.play('run')
    await this.leap(foe, this.arena.foe, 0.55)
    foe.play('idle')
    foe.face(player.x, player.z)
    ring.open(this.arena)
    // The panel's place is ahead and to the left, clear of both creatures as the battle opens.
    const { axis } = this.arena
    this.post = new THREE.Vector3(player.x + axis.x * 1.9 + axis.z * 1.2, 0, player.z + axis.z * 1.9 - axis.x * 1.2)
    this.post.y = Math.max(ground.heightAt(this.post.x, this.post.z) + 0.75, player.y + 1.2)
    this.onMeet?.(this.arena)
    this.pouch.visible = true
    if (!this.bars[FOE]) this.bars[FOE] = new Bars(this.scene, foe, { hp: this.wildNow().hp, maxHp: this.wildNow().maxHp, stamina: 100, mine: false })
    await this.wait(0.5)
    await this.send(await this.choose(false))
    this.cut(this.rounds)
  }
  wildNow() { return this.fight?.creatures.get(FOE) ?? (this.wild = wildFighter({ id: FOE, ...this.setup.wild })) }
  six_() { return this.fight ? this.six.map((c) => this.fight.creatures.get(c.id)) : this.six }

  async leap(actor, to, s) {
    const x = actor.x, z = actor.z, high = 0.25 + 0.12 * Math.hypot(to.x - x, to.z - z)
    if (Math.hypot(to.x - x, to.z - z) > 0.1) actor.face(to.x, to.z)
    await this.tween(s, (k) => { this.put(actor, x + (to.x - x) * k, z + (to.z - z) * k); actor.lift = high * 4 * k * (1 - k) })
    actor.lift = 0
  }

  show(model) { if (this.panel.mesh.visible) this.panel.set(model); else this.panel.open(model, this.post) }
  /** Leaves only the log up, while the creatures act. */
  hush() { if (this.fight) this.show({ kind: 'log' }); else this.panel.close() }
  /** What the log calls a creature. */
  called(id) { const c = this.fight.creatures.get(id), own = this.fight.creatures.get(this.ownId); return id === FOE && c.form === own.form ? `Wild ${c.form}` : c.form }
  pressed() { return new Promise((go) => { this.onPress = go }) }
  press(id) { if (!this.onPress) return; this.sound.play('tick'); const go = this.onPress; this.onPress = null; go(id) }

  tiles(back) {
    return { kind: 'choose', title: 'Choose Your Creature!', back, tiles: this.six_().map((c) => ({ id: c.id, name: c.form, level: c.level, elements: c.elements, picture: this.portraits(c.form), hp: c.hp / c.maxHp, stamina: (c.stamina ?? 100) / 100, enabled: c.hp >= 1 && !c.out })) }
  }
  async choose(back) {
    this.pocketUp = true
    this.show(this.tiles(back))
    const id = await this.pressed()
    if (id !== 'back') return id.slice('creature:'.length)
    this.pocketUp = false
    return null
  }

  /** The Pocket glows and hums, flashes, and the creature springs out of it, growing to its size. */
  async send(id) {
    const c = this.six_().find((o) => o.id === id), { pouch, sound, fx, scene, foe } = this
    this.hush()
    this.pocketUp = pouch.visible = true
    sound.play('hum', null, { gain: 0.8 })
    await this.tween(0.95, (k) => pouch.glow(k * k * 0.7))
    const own = this.own = new Actor(this.bodies, c.form, c.level), m = marks(this.arena, own.size, foe.size)
    own.fights(true)
    own.aloft = own.floats
    this.put(own, m.own.x, m.own.z)
    own.face(m.foe.x, m.foe.z)
    own.grow = 0.02
    const from = pouch.getWorldPosition(new THREE.Vector3())
    pouch.glow(1)
    sound.play('spring')
    fx.stream(from, own.heart, POCKET_LIGHT, 40, 0.5, 0.035)
    if (Math.hypot(m.foe.x - foe.x, m.foe.z - foe.z) > 0.4) this.leap(foe, m.foe, 0.4).then(() => foe.face(own.x, own.z))
    this.tween(0.8, (k) => pouch.glow(1 - k))
    await this.wait(0.38)
    scene.add(own.mesh)
    own.flash = 1.4
    fx.burst(own.heart.setY(own.y + 0.2), POCKET_LIGHT, 26, { speed: 2.4, size: 0.035 })
    await this.tween(0.65, (k) => { const back = 1 + 2.2 * (k - 1) ** 3 + 1.2 * (k - 1) ** 2; own.grow = Math.max(0.02, back); own.lift = 0.5 * Math.sin(k * Math.PI) })
    own.grow = 1
    own.lift = 0
    foe.face(own.x, own.z)
    own.play('alert', 1.5)
    sound.call(own, 'roar')
    if (!this.fight) this.fight = startFight({ seed: this.seed, players: [{ id: ME, side: 'A', stance: this.stance, freeSlot: true, six: this.six, out: [id] }], wild: [this.wildNow()] })
    else if (!this.fight.creatures.get(id).out) redeploy(this.fight, ME, [id]) // after a chase, when nobody is
    this.bars[ME]?.dispose()
    this.bars[ME] = new Bars(scene, own, { hp: c.hp, maxHp: c.maxHp, stamina: this.fight.creatures.get(id).stamina, mine: true })
    this.ownId = id
    await this.wait(0.55)
    this.pocketUp = false
    own.play('idle')
  }
  /** Back into the Pocket, as light. */
  async recall() {
    const { own, fx, pouch, sound } = this
    if (!own) return
    this.pocketUp = true
    sound.play('spring', own.heart, { gain: 0.6, rate: 0.7 })
    fx.stream(own.heart, pouch.getWorldPosition(new THREE.Vector3()), POCKET_LIGHT, 30, 0.6, 0.035)
    await this.tween(0.45, (k) => { own.flash = k; own.grow = 1 - 0.98 * k })
    own.dispose()
    this.own = null
    this.bars[ME]?.dispose()
    delete this.bars[ME]
    this.pocketUp = false
  }

  // --- rounds -----------------------------------------------------------------------------------------------------------
  async rounds() {
    for (;;) {
      const mine = this.fight.creatures.get(this.ownId), pick = mine.out ? await this.pick(mine) : { actions: { [this.ownId]: { kind: 'swap', in: await this.choose(false) } } }
      this.hush()
      this.busy = true
      await this.act(pick)
      this.busy = false
      if (this.fight.over) return this.cut(this.end)
    }
  }

  async pick(c) {
    const foe = this.fight.creatures.get(FOE), known = this.beaten.has(foe.form)
    let view = 'moves'
    for (;;) {
      if (view === 'moves') this.show({
        kind: 'moves', title: c.form, stance: this.stance, canSwap: !c.status.root && this.six_().some((o) => o.hp >= 1 && !o.out), canTame: true,
        moves: c.moves.map((m) => { const x = matchup(m.element, foe.elements); return { name: m.name, element: m.element, type: typeOf(m), cost: m.cost, enabled: m.cost <= c.stamina, edge: !known || m.power === 0 || x === 1 ? null : x > 1 ? 'strong' : 'weak' } }),
      })
      else this.show({ kind: 'items', title: 'Use Item', items: Object.entries(this.bag).map(([id, count]) => ({ id, count, name: POTIONS.find((p) => p.id === id).name, line: TIP[id] })) })
      const id = await this.pressed(), [kind, what] = id.split(':')
      if (kind === 'items' || kind === 'back') view = kind === 'items' ? 'items' : 'moves'
      else if (kind === 'stance') this.stance = this.stance === 'noble' ? 'ruthless' : 'noble'
      else if (kind === 'defend') return { actions: { [c.id]: { kind: 'hold' } } }
      else if (kind === 'tame') return { tame: FOE }
      else if (kind === 'swap') { const into = await this.choose(true); if (into) return { actions: { [c.id]: { kind: 'swap', in: into } } } }
      else if (kind === 'item') { this.bag[what]--; return { actions: { [c.id]: { kind: 'item', item: what, target: POTIONS.find((p) => p.id === what).use.on === 'wild' ? FOE : c.id } } } }
      else if (kind === 'move') { const m = c.moves.find((o) => o.name === what); return { actions: { [c.id]: { kind: 'move', move: what, target: m.target === 'self' || m.target === 'ally' ? c.id : FOE } } } }
      else throw new Error(`pick: ${id}`)
    }
  }

  actorOf(id) { return id === FOE ? this.foe : this.own }
  barsOf(id) { return this.bars[id === FOE ? FOE : ME] }

  /** Resolves the round, then acts out what happened, one creature at a time. */
  async act(pick) {
    const { fight } = this, before = new Map([...fight.creatures].map(([id, c]) => [id, c.hp]))
    const events = this.events = resolveRound(fight, new Map([[ME, { stance: this.stance, ...pick }]]))
    // Health as it stood after event k: from the round's start, or back from its end once a heal nobody measured has passed.
    const healed = (e, id) => e.target === id && (e.type === 'item' || (e.type === 'effect' && e.effect === 'heal')), hurt = (e, id) => (e.type === 'dot' ? e.id === id : ['hit', 'reflect', 'fan'].includes(e.type) && e.target === id) ? e.damage : 0
    this.hpAt = (id, k) => {
      const end = fight.creatures.get(id).hp, last = events.findLastIndex((e) => healed(e, id)), sum = (from, to) => events.slice(from, to).reduce((s, e) => s + hurt(e, id), 0)
      return last > k ? before.get(id) - sum(0, k + 1) : Math.min(fight.creatures.get(id).maxHp, end + sum(k + 1))
    }
    const TAIL = new Set(['spent', 'feared', 'reflect', 'wake', 'shatter', 'exposed', 'dread', 'douse', 'fan'])
    for (let i = 0; i < events.length;) {
      const e = events[i], group = [{ e, k: i }]
      let j = i + 1
      if (e.move) while (j < events.length && ((events[j].id === e.id && events[j].move === e.move) || TAIL.has(events[j].type) || (events[j].type === 'status' && events[j].move === null))) group.push({ e: events[j], k: j++ })
      i = j
      if (e.move) await this.playMove(e.id, fight.creatures.get(e.id).moves.find((m) => m.name === e.move), group)
      else await this.playEvent(e, i - 1)
    }
    for (const id of [this.ownId, FOE]) { const c = fight.creatures.get(id), b = this.barsOf(id); if (b && c.out) { b.hp = c.hp; b.stamina = c.stamina; b.status = Object.keys(c.status) } }
  }

  react(id, k, away, hard = 1) {
    const a = this.actorOf(id), b = this.barsOf(id), was = b.hp
    b.hp = this.hpAt(id, k)
    a.flash = 1
    if (b.hp > 0) a.play('hit', 1.15)
    this.sound.cry(a, 'hurt')
    const d = Math.min(0.9, 0.18 + 1.6 * hard * Math.max(0, was - b.hp) / b.maxHp) / Math.max(1, a.size * 0.7)
    this.tween(0.6, (t) => { const s = d * Math.sin(Math.min(1, t * 1.15) * Math.PI) * (1 - 0.4 * t); a.push.x = away.x * s; a.push.z = away.z * s; a.lift = 0.35 * d * Math.sin(Math.min(1, t * 2) * Math.PI) }).then(() => { a.push.x = a.push.z = a.lift = 0 })
  }

  /** Acts out one move and what came of it; `told` is false for one that isn't part of the fight, which the log leaves out. */
  async playMove(id, move, group, told = true) {
    const from = this.actorOf(id), began = this.now, type = typeOf(move), first = group[0].e, miss = group.every(({ e }) => e.type === 'miss' || e.type === 'fizzle')
    const targetId = first.target ?? (id === FOE ? this.ownId : FOE), to = this.actorOf(targetId), away = { x: to.x - from.x, z: to.z - from.z }, d = Math.hypot(away.x, away.z) || 1
    away.x /= d; away.z /= d
    if (to !== from) from.face(to.x, to.z)
    const own = this.barsOf(id), name = (o) => this.called(o), struck = new Map()
    if (told) this.panel.note(used(name(id), move.name), id !== FOE)
    own.stamina = Math.max(0, own.stamina - move.cost)
    this.sound.cry(from, 'roar')
    await this.wait(0.18)
    const clip = from.play('attack')
    if (move.power > 0) this.tween(0.75, (k) => { const s = (move.element === 'Water' ? 0.15 : 0.45) * (k < 0.35 ? -0.4 * Math.sin((k / 0.35) * Math.PI) : Math.sin(((k - 0.35) / 0.65) * Math.PI)); from.push.x = away.x * s; from.push.z = away.z * s; from.tilt = (k < 0.35 ? 0.14 : -0.12) * Math.sin(k * Math.PI) }).then(() => { from.push.x = from.push.z = from.tilt = 0 })
    this.wait(clip).then(() => { if (from.now.name === 'attack') from.play('idle') })
    await this.wait(0.32)
    const fx = this.fx.play(move, type, from, to, miss), [cast, land] = fx.sounds, crit = group.some(({ e }) => e.crit), deep = crit || group.some(({ e }) => e.x > 1)
    if (cast) this.sound.play(cast, from.heart, { gain: 0.9 })
    if (miss) this.wait(fx.hit * 0.75).then(() => this.dodge(to, away))
    await this.wait(fx.hit)
    if (land) this.sound.play(land, to.heart, { gain: miss ? 0.5 : deep ? 1.3 : 1, rate: crit ? 0.8 : 1 })
    let landed = 0
    for (const { e, k } of group) {
      if (told && e.type === 'hit') { // several blows on one creature share a sentence, with what they came to
        const was = struck.get(e.target), all = was ? { ...e, damage: was.damage + e.damage, crit: was.crit || e.crit } : e
        struck.set(e.target, { ...all, at: this.panel.add(effect(all, name), was?.at) })
      } else if (told) { const text = effect(e, name); if (text) this.panel.add(text) }
      if (e.type === 'hit') {
        if (landed++) { await this.wait(0.22); this.sound.play('blow', to.heart, { gain: 0.9 }); this.fx.burst(this.actorOf(e.target).heart, FX_COLOR[move.element], 12) }
        if (e.crit || e.x > 1) this.fx.burst(this.actorOf(e.target).heart, 0xffffff, 16, { speed: 4 }) // it bit deep
        this.react(e.target, k, away, e.crit ? 1.6 : 1)
      } else if (e.type === 'reflect') { this.fx.burst(from.heart, 0x7fd0ff, 14); this.react(e.target, k, { x: -away.x, z: -away.z }, 0.6) }
      else if (e.type === 'resist') { this.dodgeShrug(this.actorOf(e.target)) }
      else if (e.type === 'status' || e.type === 'effect' || e.type === 'sleep') {
        const b = this.barsOf(e.target), s = e.type === 'sleep' ? 'sleep' : e.status ?? e.effect
        if (s === 'heal') { b.hp = this.hpAt(e.target, k); this.actorOf(e.target).flash = 0.7 } else if (s !== 'fear' && !b.status.includes(s)) b.status = [...b.status, s]
        if (e.type === 'sleep') this.actorOf(e.target).play('sleep')
        else if (type === 'hinder' && e.target !== id) { this.actorOf(e.target).play('hit', 0.9); this.sound.cry(this.actorOf(e.target), 'hurt') }
      } else if (e.type === 'stage') this.fx.halo(this.actorOf(e.target), e.to > e.from ? 0xffd76a : 0x8f5a5a)
      else if (e.type === 'wake') { const a = this.actorOf(e.id); if (a.now.name === 'sleep') a.play('idle') }
      else if (e.type === 'spent' || e.type === 'feared') { await this.wait(0.35); await this.fall(e.id, e.type) }
    }
    await this.wait(Math.max(fx.done - fx.hit, began + ACTION_S - this.now, 0.05))
    for (const a of [this.own, this.foe]) if (a && ['hit', 'attack', 'alert'].includes(a.now.name)) a.play('idle')
  }
  /** Out of the way of a blow that goes wide. */
  async dodge(a, away) { const s = Math.random() < 0.5 ? 1 : -1; await this.tween(0.5, (k) => { const d = 0.55 * Math.sin(k * Math.PI) * s; a.push.x = -away.z * d; a.push.z = away.x * d; a.lift = 0.3 * Math.sin(k * Math.PI) }); a.push.x = a.push.z = a.lift = 0 }
  /** It shakes an effect off. */
  async dodgeShrug(a) { const h = a.heading; await this.tween(0.5, (k) => { a.heading = h + 0.35 * Math.sin(k * 25) * (1 - k) }); a.heading = h }

  async playEvent(e, k) {
    const { fx, sound } = this, a = e.id && e.type !== 'swap' ? this.actorOf(e.id) : null, line = deed(e, (id) => this.called(id))
    if (line) this.panel.note(line, e.id !== FOE)
    if (e.type === 'hold') {
      const b = this.barsOf(e.id)
      b.stamina = Math.min(100, b.stamina + 20)
      if (e.id === FOE) { // it stands heaving for breath
        await this.tween(1.7, (t) => { a.squash = 0.07 * (1 - Math.cos(t * 6 * Math.PI)) * (1 - t) })
        a.squash = 0
      } else {
        sound.play('shimmer', a.heart, { gain: 0.8 })
        fx.halo(a, 0x7fd0ff)
        await this.tween(0.35, (t) => { a.squash = 0.16 * t })
        await this.wait(0.9)
        await this.tween(0.25, (t) => { a.squash = 0.16 * (1 - t) })
      }
      a.play('idle')
    } else if (e.type === 'dot') {
      const b = this.barsOf(e.id)
      sound.play('sizzle', a.heart)
      fx.burst(a.heart, FX_COLOR[e.status === 'burn' ? 'Fire' : 'Venom'], 18, { speed: 1, g: -1, life: 0.9 })
      b.hp = this.hpAt(e.id, k)
      a.flash = 0.6
      await this.wait(0.9)
    } else if (e.type === 'item') {
      const on = this.actorOf(e.target), it = POTIONS.find((p) => p.id === e.item)
      sound.play('shimmer', on.heart)
      fx.stream(this.pouch.getWorldPosition(new THREE.Vector3()), on.heart, 0x8ff0a0, 26, 0.5, 0.035)
      await this.wait(0.5)
      fx.halo(on, it.use.effects[0].k === 'heal' ? 0x7be88a : 0xffd98a)
      this.barsOf(e.target).hp = this.hpAt(e.target, k)
      on.flash = 0.6
      await this.wait(1.2)
    } else if (e.type === 'swap') {
      await this.recall()
      await this.send(e.in)
    } else if (e.type === 'asleep') { a.play('sleep'); await this.wait(1.2) }
    else if (e.type === 'wake') { a.play('idle'); await this.wait(0.3) }
    else if (e.type === 'disobey') { await this.dodgeShrug(a); await this.wait(0.3) }
    else if (e.type === 'spent' || e.type === 'feared' || e.type === 'fled') await this.fall(e.id, e.type)
    else if (e.type === 'tamed') {
      sound.play('hum', null, { gain: 0.8 })
      sound.play('shimmer', a.heart)
      await this.tween(0.7, (t) => this.pouch.glow(t))
      fx.stream(a.heart, this.pouch.getWorldPosition(new THREE.Vector3()), POCKET_LIGHT, 60, 0.9, 0.05)
      await this.tween(0.8, (t) => { a.flash = t; a.grow = 1 - 0.98 * t; a.lift = 0.8 * t })
      this.gone()
      await this.tween(0.7, (t) => this.pouch.glow(1 - t))
    } else if (e.type === 'tame-failed') { a.play('alert', 1.6); sound.call(a, 'roar'); await this.wait(0.9) }
    else if (e.type === 'hit-player') {
      a.play('attack')
      await this.wait(0.45)
      sound.play('blow')
      this.overlay.red = 0.9
      await this.wait(0.35)
      this.overlay.red = 0
      await this.wait(0.6)
    } else if (!['over', 'player-fled', 'blackout', 'tame-refused', 'tame-missed', 'item-missed', 'fan', 'douse', 'status'].includes(e.type)) throw new Error(`playEvent: ${e.type}`)
  }

  gone() { this.foe.dispose(); this.foe = null; this.bars[FOE]?.dispose(); delete this.bars[FOE] }

  /** A creature leaves the fight: a spent one is knocked down and lies still, then a wild one turns away as it gets up and runs off, and hers goes back to the Pocket. */
  async fall(id, why) {
    const a = this.actorOf(id), b = this.barsOf(id)
    let rise = 0
    if (why === 'spent') {
      b.hp = 0
      const s = a.play('knockdown', 1, LIE_S), { lies } = a.now.clip
      this.sound.call(a, 'faint')
      await this.wait(lies)
      this.sound.play('blow', a.heart, { gain: 0.5, rate: 0.7 })
      await this.wait(id === FOE ? LIE_S : 1.2)
      rise = s - LIE_S - lies
    }
    if (id !== FOE) return this.recall()
    b.dispose()
    delete this.bars[FOE]
    const away = Math.atan2(a.z - this.player.z, a.x - this.player.x)
    let way = away
    for (const t of [0, 0.5, -0.5, 1, -1, 1.5, -1.5]) if ([2, 4, 6, 9].every((d) => this.ground.free(a.x + Math.cos(away + t) * d, a.z + Math.sin(away + t) * d))) { way = away + t; break }
    if (why === 'spent') {
      const from = a.heading, turn = Math.atan2(Math.sin(way - from), Math.cos(way - from))
      await this.tween(rise, (k) => { a.heading = from + turn * k })
    } else {
      a.play('alert', 1.8)
      await this.wait(0.35)
    }
    this.sound.call(a, 'whimper')
    a.play('run', 1.2)
    let last = 0
    await this.tween(3, (k) => { this.travel(a, a.x + Math.cos(way) * 5, a.z + Math.sin(way) * 5, 6, (k - last) * 3); last = k; a.grow = Math.min(1, (1 - k) * 5) })
    this.gone()
  }

  async end() {
    const { fight, foe } = this, f = fight.creatures.get(FOE)
    this.state = 'over'
    if (f.gone) this.beaten.add(f.form)
    localStorage.setItem('battle-beaten', JSON.stringify([...this.beaten]))
    this.ring.close()
    await this.wait(0.6)
    if (this.own) { this.own.play('alert', 1.5); this.sound.call(this.own, 'roar'); await this.wait(1.4); await this.recall() }
    this.pouch.visible = false
    if (foe && this.foe) { this.foe.play('alert'); this.sound.call(this.foe, 'roar') }
    await this.wait(2)
    this.reset(this.setup)
  }

  // --- walking out ------------------------------------------------------------------------------------------------------
  /** Why she may not leave, or null: her creature is rooted, or a trainer has forced the fight. */
  held() { return this.bars[ME]?.status.includes('root') ? `${this.own.form} is held fast!` : this.forced ? "You can't flee this fight!" : null }
  /** The ring lets her a little way out, then blazes and has her back inside. */
  pull(d, why) {
    const { arena, player, eye, ground, overlay, sound, ring } = this, ux = (eye.x - arena.x) / d, uz = (eye.z - arena.z) / d
    const by = [0.9, 0.6, 1.3, 1.8, 2.5].map((m) => d - arena.r + m).find((m) => ground.free(player.x - ux * m, player.z - uz * m))
    const to = by === undefined ? this.lastIn : { x: player.x - ux * by, z: player.z - uz * by }
    this.yank = { t: 0, x: player.x, z: player.z, dx: to.x - player.x, dz: to.z - player.z }
    this.out = overlay.red = 0
    overlay.say(why, 1.6)
    ring.flare()
    sound.play('yank')
    this.fx.burst(new THREE.Vector3(arena.x + ux * arena.r, player.y + 0.4, arena.z + uz * arena.r), 0x3fa8ff, 40, { speed: 2.6, size: 0.04 })
  }
  watchRing(dt) {
    if (this.yank) {
      const { yank: y, player } = this, k = Math.min(1, (y.t += dt) / YANK_S), e = 1 - (1 - k) ** 3
      player.x = y.x + y.dx * e
      player.z = y.z + y.dz * e
      if (k === 1) this.yank = null
      return
    }
    if (this.state !== 'battle' || !this.arena || this.ring.want === 0) return
    const { arena, player, eye, overlay } = this, d = Math.hypot(eye.x - arena.x, eye.z - arena.z)
    if (d <= arena.r) {
      this.beenIn = true
      this.lastIn = { x: player.x, z: player.z }
      if (this.out > 0) { this.out = 0; overlay.red = 0; overlay.say('') }
      return
    }
    if (!this.beenIn || !this.fight) return
    const why = this.held()
    if (why) { if (d > arena.r + GIVE_M) this.pull(d, why); return }
    this.out += dt
    const left = Math.ceil(FLEE_S - this.out)
    overlay.red = 0.35 + 0.65 * Math.min(1, this.out / FLEE_S)
    if (left >= 1) overlay.say(`Fleeing in ${left}...`)
    else if (!this.busy) this.cut(this.flee)
  }
  async flee() {
    this.state = 'fled'
    const { foe, overlay, ring, fight, player } = this, temper = fight.creatures.get(FOE).temperament
    this.panel.close()
    ring.close()
    overlay.red = 0
    overlay.say('')
    for (const a of [this.own, foe]) if (a) { a.push.x = a.push.z = a.lift = a.squash = a.tilt = 0 }
    foe.play('idle')
    await this.recall()
    this.pouch.visible = false
    this.fled = (this.fled ?? 0) + 1
    if (chaseRoll(fight.seed + this.fled, FOE) < (this.chase ?? CHASE_CHANCE[temper])) {
      foe.play('alert', 1.6)
      this.sound.call(foe, 'roar')
      await this.wait(0.6)
      await this.close(7)
      this.cut(this.caught)
      return
    }
    overlay.say('You got away', 2)
    foe.face(player.x, player.z)
    await this.wait(2)
    this.bars[FOE].dispose()
    delete this.bars[FOE]
    this.fight = null
    this.six = this.six.map((c) => ({ ...c, hp: c.maxHp }))
    foe.fights(false)
    this.home = { x: foe.x, z: foe.z }
    this.blindTo = this.now + 8
    this.cut(this.roam)
  }
  /** It has run her down: the battle is on again where they stand, and it has the advantage. */
  async caught() {
    const rest = this.fight
    giveAdvantage(rest, FOE)
    redeploy(rest, ME, [])
    await this.meet()
  }

  /** Plays `name` from her creature on the wild one, or back, without a fight behind it. */
  async demo(name, element, fromFoe) {
    const move = this.moves[name], a = fromFoe ? this.foe : this.own, b = fromFoe ? this.own : this.foe
    if (!a || !b || this.busy) return
    this.busy = true
    const ids = fromFoe ? [FOE, this.ownId] : [this.ownId, FOE], self = move.target === 'self' || move.target === 'ally'
    this.hpAt = (id) => this.barsOf(id).hp
    const saved = this.barsOf(ids[0]).stamina, group = []
    if (move.power > 0) group.push({ e: { type: 'hit', id: ids[0], target: ids[1], x: 1, crit: false }, k: 0 })
    else group.push({ e: { type: 'effect', id: ids[0], target: self ? ids[0] : ids[1], effect: 'heal' }, k: 0 })
    await this.playMove(ids[0], move, group, false)
    this.barsOf(ids[0]).stamina = saved
    this.busy = false
  }
}
