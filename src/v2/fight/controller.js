// A fight in the running game (design/pocket/systems/combat.md, Where a fight happens) and her creatures between fights: stages the bodies, plays the clips for what combat.js resolved, feeds the kneel and the chase, carries the wrist panel, and walks the party beside her. Rules are src/pocket's and ./session.js; bodies are the wild-creature renderer's actors.
import THREE from '../../three-instance.js'
import { KNEEL, stage } from '../../pocket/field.js'
import { levelScale } from '../../pocket/stats.js'
import { aloftInRound, easeAir, flies, flyOnly, followSpell, hoverM } from '../../pocket/posture.js'
import { DRAW_M, INVITE_M, PER_SIDE, REARM_M, invited } from '../../pocket/netplay.js'
import { hash32 } from '../../sim/score.js'
import { FightNet } from './net.js'
import { FightPanel } from './panel.js'
import { PartyScreen } from './party-screen.js'
import { FightSession, rosterOf } from './session.js'

const RUN_MPS = 4 // her creatures closing on a mark
const PANEL_M = 0.8 // the panel stands this far ahead of her head, at her scale
const PANEL_DROP = 0.3 // and this far below it
const PANEL_YAW = 30 * Math.PI / 180 // and this far to her right of where she faces, so the foe, staged dead ahead, is never behind it
const KNEEL_WAIVER_S = 0.8 // on a flat screen, close to the foe this long counts as the kneel
const FOLLOW = { far: 6, near: 2, step: 1.1, snap: 40 } // metres of leash at Respect 0 and 100, between walkers, and the gap beyond which one is put back
const SEE_M = 40 // a wild chaser sees her inside this
const WILD_ID = /^[0-9,-]{1,48}$/ // the ids the relay accepts: the overworld's wild creatures, not a trainer's, the opening beast or the quest foe
const sharedPid = (id) => id.includes('/') // a creature id in a shared fight is `pid/id`
const heading = (face) => Math.PI / 2 - face
const _head = new THREE.Vector3(), _fwd = new THREE.Vector3(), _pos = new THREE.Vector3(), _at = new THREE.Vector3()

/**
 * `host`: wc() the WildCreatures or null; feet(v), head(v), forward(v) fill a Vector3; standH() metres of her head above her feet standing; scale(); xr(); speed() her m/s on the run;
 * hp(), harm(n), pay(coins), count(item), take(item); day(); seconds(); began() a fight has opened; here() whether the overworld creatures are drawn (a fight she walks out of ends as a retreat); done(result, enc) once a fight is written back;
 * netplay the Netplay whose relay holds the room's wild fights (absent: every fight is hers alone).
 */
export class FightController {
  constructor(scene, upload, party, host) {
    this.party = party
    this.host = host
    this.panel = new FightPanel(scene, upload)
    this.session = null
    this.screen = null // the Pocket table, when it is the panel's page
    this.enc = null
    this.fainted = new Set()
    this.spells = new Map() // follower id -> { k, aloft, until }: the posture spell a follower that flies and walks is in
    this.still = null // { x, z, at }: where and since when she has stood within a metre
    this.stamp = ''
    this.anchoredRound = -1
    this.kneelHold = 0
    this.pending = null // { enc, joining: SharedFight | null } while the relay has not yet answered her start or join
    this.watching = new Map() // fight id -> { sf, declined } for every shared fight she is not in
    this.invite = null // { w, view(), press(id) } while the invitation is the panel's page
    this.engaged = [] // wild ids her world engaged that a shared fight may not have taken
    this.net = host.netplay === undefined ? null : new FightNet(host.netplay, this.#hooks())
  }

  get mesh() { return this.panel.mesh }
  get open() { return this.panel.open }
  get active() { return this.session !== null || this.pending !== null }

  /** A wild pack has found her. Where a relay holds the room's fights the fight is shared: the relay answers with its start, or with the fight that already holds the pack. */
  begin(enc) {
    const h = this.host
    if (this.active) throw new Error(`FightController.begin: ${enc.id} while ${this.enc ? this.enc.id : this.pending.enc.id} is on`)
    h.began()
    h.feet(_pos)
    const wc = h.wc()
    const sharable = this.net !== null && this.net.n !== null && enc.trainer === undefined && !enc.corrupt && enc.pack.length <= 3 && enc.pack.every((p) => WILD_ID.test(p.id)) && wc !== null
    if (sharable) {
      const wild = enc.pack.map((p) => ({ id: p.id, form: p.form, level: p.level, x: wc.world.byId.get(p.id).x, z: wc.world.byId.get(p.id).z }))
      const seed = hash32(enc.id.length, enc.level, Math.round(enc.x), Math.round(enc.z), h.day())
      if (this.net.start({ seed, at: { x: _pos.x, z: _pos.z }, wild, roster: rosterOf(this.party, h.hp()) })) {
        this.pending = { enc, joining: null }
        this.engaged = enc.pack.map((p) => p.id)
        return
      }
    }
    this.#open(enc, null)
  }

  /** The fight's session: alone (`sf` null) or in the relay's shared fight `sf`. */
  #open(enc, sf) {
    const h = this.host
    h.feet(_pos)
    this.enc = enc
    this.fainted.clear()
    this.anchoredRound = -1
    const net = this.net
    this.session = new FightSession({
      party: this.party, enc, seed: hash32(enc.id.length, enc.level, Math.round(enc.x), Math.round(enc.z), h.day()), day: h.day(), playerHp: h.hp(),
      stock: { count: (id) => h.count(id), take: (id) => h.take(id) }, you: { x: _pos.x, z: _pos.z },
      callbacks: { events: (list) => this.#clips(list), hurt: (n) => h.harm(n, 'wild creature') },
      shared: sf === null ? null : { sf, pid: net.pid, publish: (pick) => net.publish(sf, pick), kneel: (on) => net.kneel(sf, on), leave: () => net.leave(sf) },
    })
    if (sf !== null) this.watching.delete(sf.id)
    this.#anchor()
    this.#refresh(true)
  }

  #hooks() {
    return {
      start: (sf, mine) => {
        if (!mine) { this.watching.set(sf.id, { sf, declined: false }); return }
        if (this.pending === null) throw new Error(`FightController: the relay began ${sf.id} for her with no start pending`)
        const { enc } = this.pending
        this.pending = null
        this.#open(enc, sf)
      },
      join: (sf, n) => {
        if (n !== this.net.n) return
        if (this.pending === null) throw new Error(`FightController: the relay seated her in ${sf.id} with no join pending`)
        const { enc } = this.pending
        this.pending = null
        this.#open(enc, sf)
      },
      round: (sf, { events, resolved }) => {
        const s = this.session
        if (s === null || s.shared.sf !== sf) { this.#clips(events, sf.at); return }
        s.landed(events, resolved)
        if (s.done) this.#end()
        else this.#refresh(true)
      },
      end: (sf) => {
        this.watching.delete(sf.id)
        const wc = this.host.wc()
        if (wc !== null) this.#free(wc, [...sf.wild.keys()])
      },
      denied: (ev, sf) => {
        if (this.pending === null) return
        const { enc, joining } = this.pending
        this.pending = null
        // Her pack is already in someone's fight: she joins it. Anything else the relay refuses leaves her out of it.
        if (joining === null && ev.why === 'claimed') {
          if (sf === null) throw new Error(`FightController: ${ev.claimed} holds her pack and she was never told of it`)
          this.#join(sf, enc)
        } else if (joining === null) this.#open(enc, null)
        else this.watching.set(joining.id, { sf: joining, declined: true })
      },
    }
  }

  /** Step into the shared fight `sf`: its wild creatures near her are drawn in, her creatures go out as many as the fight leaves room for. */
  #join(sf, own) {
    const h = this.host
    const wc = h.wc()
    const near = wc === null ? [] : wc.nearby(sf.at.x, sf.at.z, DRAW_M).filter((c) => WILD_ID.test(c.id) && this.net.claimOf(c.id) === null).map((c) => ({ id: c.id, form: c.form, level: c.level, x: c.x, z: c.z }))
    const wild = sf.drawnIn(near)
    const pack = [...sf.wild.values(), ...wild].map((w) => ({ id: w.id, form: w.form, level: w.level }))
    const enc = { id: pack[0].id, rewardMul: own ? own.rewardMul : 1, x: sf.at.x, z: sf.at.z, pack }
    h.began()
    this.net.join(sf, rosterOf(this.party, h.hp(), sf.outFor(3)), wild)
    this.pending = { enc, joining: sf }
    this.engaged = [...this.engaged, ...wild.map((w) => w.id)]
  }

  /** The enchanter's table: the Pocket's creatures as buttons. `enterFold()` is the Visit button's. */
  openParty(enterFold) {
    this.screen = new PartyScreen(this.party, { stock: { count: (id) => this.host.count(id), take: (id) => this.host.take(id) }, enterFold: () => { this.closeScreen(); enterFold() }, close: () => this.closeScreen() })
    this.#anchor()
    this.panel.show(this.screen.view(), this.panel.mesh.position, _head, this.host.scale())
  }

  /** Any `{ view(), press(id) }` as the panel's page (a trainer's offer); it calls `closeScreen()` when done. */
  openScreen(screen) {
    this.screen = screen
    this.#anchor()
    this.panel.show(screen.view(), this.panel.mesh.position, _head, this.host.scale())
  }

  closeScreen() {
    this.screen = null
    this.invite = null
    this.panel.hide()
  }

  dispose() {
    this.panel.dispose()
  }

  /** A ray hit on the panel: presses the button under it. True when the panel took the click. */
  press(hit) {
    if (hit.object !== this.panel.mesh) return false
    if (this.screen !== null) {
      const sid = this.panel.at(hit)
      if (sid !== null) {
        this.screen.press(sid)
        if (this.screen !== null) this.panel.draw(this.screen.view())
      }
      return true
    }
    if (this.session === null) return false
    const id = this.panel.at(hit)
    const b = id === null ? null : this.session.view().buttons.find((x) => x.id === id)
    if (b && b.enabled) {
      this.session.press(id)
      if (this.session.done) this.#end()
      else this.#refresh(true)
    }
    return true
  }

  #anchor() {
    const h = this.host
    h.head(_head)
    h.forward(_fwd)
    const s = h.scale()
    const c = Math.cos(PANEL_YAW), r = Math.sin(PANEL_YAW) // right of forward is (-fwd.z, fwd.x)
    _at.set(_head.x + (_fwd.x * c - _fwd.z * r) * PANEL_M * s, _head.y - PANEL_DROP * s, _head.z + (_fwd.z * c + _fwd.x * r) * PANEL_M * s)
    this.panel.mesh.position.copy(_at)
    this.panel.mesh.scale.setScalar(s)
    this.panel.mesh.lookAt(_head)
  }

  #refresh(force) {
    const s = this.session
    const view = s.view()
    const stamp = JSON.stringify(view)
    if (!force && stamp === this.stamp) return
    this.stamp = stamp
    if (s.mode === 'chase') { this.panel.hide(); return }
    if (!this.panel.open) this.#anchor()
    this.panel.mesh.visible = true
    this.panel.draw(view)
  }

  // `at`: where a beaten creature bolts away from; a shared fight's spot, so every client sends it the same way, else her feet.
  #clips(list, at = null) {
    const wc = this.host.wc()
    if (wc === null) return
    const now = this.host.seconds()
    const from = () => {
      if (at !== null) return at
      if (this.session !== null && this.session.shared !== null) return this.session.shared.sf.at
      this.host.feet(_pos)
      return _pos
    }
    const play = (id, clip) => {
      if (wc.world.byId.has(id)) wc.world.play(id, clip)
      else if (wc.actors.has(id)) wc.playActor(id, clip, now)
      else if (wc.pseudo.has(id)) wc.playPseudo(id, clip, now)
    }
    for (const e of list) {
      if ((e.type === 'hit' || e.type === 'effect') && e.target !== undefined) { play(e.id, 'attack'); if (e.type === 'hit') play(e.target, 'hit') }
      else if (e.type === 'hit-player') play(e.id, 'attack')
      else if (e.type === 'spent' || e.type === 'fled' || e.type === 'tamed') {
        // A beaten or fleeing wild creature scampers off away from her; a tamed one is simply gone.
        if (wc.world.byId.has(e.id) && e.type !== 'tamed') wc.world.bolt([e.id], from())
        else if (wc.world.byId.has(e.id)) wc.world.remove([e.id], { faint: false })
        else if (wc.actors.has(e.id)) { this.fainted.add(e.id); wc.animActor(e.id, e.type === 'spent' ? 'faint' : 'idle', now) }
        else if (wc.pseudo.has(e.id)) { const a = wc.pseudo.get(e.id); wc.pinPseudo(e.id, a.x, a.z, a.heading, e.type === 'spent' ? 'faint' : 'idle', now, e.type === 'spent' ? 0 : a.air) }
      }
    }
  }

  // The creatures go back to their day, whichever the world still holds.
  #free(wc, ids) {
    for (const id of ids) {
      wc.unpinPseudo(id)
      if (!wc.world.byId.has(id)) continue
      wc.world.unpin(id)
      wc.release([id])
    }
  }

  #end() {
    const wc = this.host.wc()
    const { result, shared } = this.session
    const sf = shared === null ? null : shared.sf
    if (wc !== null && (sf === null || sf.over)) this.#free(wc, [...(sf === null ? this.enc.pack.map((p) => p.id) : sf.wild.keys()), ...this.engaged])
    this.engaged = []
    this.panel.hide()
    this.session = null
    // A shared fight goes on without her if she fled it: she watches from where she stands.
    if (sf !== null && !sf.over) this.watching.set(sf.id, { sf, declined: true })
    const enc = this.enc
    this.enc = null
    if (result.coins > 0) this.host.pay(result.coins)
    this.host.done(result, enc)
  }

  /** One frame. */
  update(dt) {
    if (this.net !== null) this.net.update(dt)
    const wc = this.host.wc()
    if (this.session === null) {
      if (wc !== null) { this.#spectate(wc, dt); this.#invitation() }
      return this.#follow(dt, wc)
    }
    if (wc === null) return
    const s = this.session
    if (!this.host.here()) { s.retreat(); return this.#end() }
    const now = this.host.seconds()
    this.#feed(dt, wc)
    if (s.done) return this.#end()
    this.#place(dt, wc, now)
    if (s.fight.round !== this.anchoredRound && s.mode === 'root') { this.anchoredRound = s.fight.round; if (this.panel.open) this.#anchor() }
    this.#refresh(false)
  }

  #wildPos(wc, id) {
    const held = wc.world.byId.get(id) ?? wc.pseudo.get(id)
    if (held !== undefined) return held
    const sf = this.session.shared === null ? null : this.session.shared.sf
    return sf !== null && sf.wild.has(id) ? sf.wild.get(id) : this.enc
  }

  #feed(dt, wc) {
    const s = this.session
    if (s.mode !== 'kneel' && s.mode !== 'chase') { this.kneelHold = 0; return }
    const h = this.host
    h.feet(_pos)
    h.head(_head)
    const stand = h.standH()
    const wildAt = new Map(s.wild.map((w) => [w.id, this.#wildPos(wc, w.id)]))
    let headY = _head.y - _pos.y
    if (s.mode === 'kneel' && !h.xr()) {
      const t = wildAt.get(s.ff.target)
      this.kneelHold = Math.hypot(_pos.x - t.x, _pos.z - t.z) <= KNEEL.reachM ? this.kneelHold + dt : 0
      if (this.kneelHold >= KNEEL_WAIVER_S) headY = stand - KNEEL.dropM - 0.05
    }
    s.update(dt, {
      you: { x: _pos.x, z: _pos.z, headY, standY: stand }, wildAt,
      sees: (id) => Math.hypot(_pos.x - wildAt.get(id).x, _pos.z - wildAt.get(id).z) < SEE_M,
      groundSpeed: (id) => wc.world.byId.has(id) ? wc.world.byId.get(id).runV : 3, yourSpeed: h.speed(),
    })
  }

  /** Bodies to where the stage wants them; the foe pinned there, yours walking in. */
  #place(dt, wc, now) {
    const s = this.session
    const f = s.fight
    this.host.feet(_pos)
    const wildIds = [...f.creatures.values()].filter((c) => c.side === 'wild' && c.out).map((c) => c.id)
    const mine = [...f.creatures.values()].filter((c) => c.owner === s.pid && c.out).map((c) => c)
    // A shared fight lines every player's creatures up from where it began, so each client draws them where the others do; alone they line up toward her.
    const line = s.shared === null ? mine : [...f.creatures.values()].filter((c) => c.owner !== null && c.out)
    const chasing = new Set(s.ff.chasing)
    if (s.shared !== null) this.#lose(wc, s.shared.sf.scene().gone)
    if (wildIds.length > 0 && s.mode !== 'chase') {
      const wild = wildIds.map((id) => ({ id, x: this.#wildPos(wc, id).x, z: this.#wildPos(wc, id).z }))
      const at = stage(s.shared === null ? { x: _pos.x, z: _pos.z } : s.shared.sf.at, wild, line.map((c) => c.id), { aside: s.mode === 'kneel', sizes: this.#sizes(wc, wild, line) })
      for (const w of wild) {
        const p = at.get(w.id)
        const asleep = f.creatures.get(w.id).status.sleep !== undefined
        if (wc.world.byId.has(w.id)) {
          // A foe the fight took without her world striking it (a shared fight's, or one drawn in) is still on its wander schedule, which would overwrite the pose.
          if (wc.world.byId.get(w.id).mode !== 'engaged') wc.world.freeze([w.id])
          this.#hold(wc, f, w.id, p, asleep)
        } else if (wc.pseudo.has(w.id)) {
          const aloft = aloftInRound(wc.bodies[wc.pseudo.get(w.id).key], w.id, f.round, asleep)
          wc.pinPseudo(w.id, p.x, p.z, heading(p.face), asleep ? 'sleep' : 'alert', now, aloft ? hoverM(wc.sizeOf(w.id)) : 0)
        }
      }
      for (const c of line) this.#walkActor(wc, c, at.get(c.id), dt, now, f.round)
    }
    for (const id of chasing) {
      const w = wc.world.byId.get(id)
      if (!w) continue
      const d = Math.hypot(_pos.x - w.x, _pos.z - w.z)
      const k = Math.min(1, (w.runV * dt) / Math.max(d, 1e-6))
      wc.world.pin(id, w.x + (_pos.x - w.x) * k, w.z + (_pos.z - w.z) * k, Math.atan2(_pos.z - w.z, _pos.x - w.x), flies(wc.bodies[w.key]) ? hoverM(wc.sizeOf(id)) : 0)
      wc.world.pose(id, 'run')
    }
    for (const id of [...wc.actors.keys()]) if (!line.some((c) => c.id === id) && !this.fainted.has(id)) wc.dropActor(id)
  }

  /** Drawn metres for `stage`: the `wild` bodies the world holds (0 for one it does not draw), and `mine`, her fight creatures, at their level's size. */
  #sizes(wc, wild, mine) {
    const m = new Map(wild.map((w) => [w.id, wc.world.byId.has(w.id) || wc.pseudo.has(w.id) ? wc.sizeOf(w.id) : 0]))
    for (const c of mine) m.set(c.id, wc.bodies[c.form.toLowerCase()].sizeM * levelScale(c.level))
    return m
  }

  // A creature the fight has lost must not walk in alive when its cell streams in late.
  #lose(wc, ids) {
    for (const id of ids) if (wc.world.byId.has(id) && wc.world.byId.get(id).dying === null) wc.world.remove([id], { faint: false })
  }

  /** Fights she is not in, played out where they stand: the wild ones held in place and the players' creatures drawn in. */
  #spectate(wc, dt) {
    const h = this.host
    const now = h.seconds()
    const keep = new Set()
    if (h.here()) {
      for (const { sf } of this.watching.values()) {
        const { standing: wild, gone, players: others } = sf.scene()
        this.#lose(wc, gone)
        if (wild.length === 0) continue
        const at = stage(sf.at, wild, others.map((c) => c.id), { sizes: this.#sizes(wc, wild, others) })
        for (const w of wild) {
          if (!wc.world.byId.has(w.id)) continue
          if (wc.world.byId.get(w.id).mode !== 'engaged') wc.world.freeze([w.id])
          this.#hold(wc, sf.fight, w.id, at.get(w.id), sf.fight.creatures.get(w.id).status.sleep !== undefined)
        }
        for (const c of others) { this.#walkActor(wc, c, at.get(c.id), dt, now, sf.fight.round); keep.add(c.id) }
      }
    }
    for (const id of [...wc.actors.keys()]) if (sharedPid(id) && !keep.has(id) && !this.fainted.has(id)) wc.dropActor(id)
    if (this.watching.size === 0) this.fainted.clear()
  }

  /** The invitation to a shared fight within INVITE_M, once per fight until she has been past REARM_M (netplay.md, Joining). */
  #invitation() {
    if (this.pending !== null || (this.screen !== null && this.screen !== this.invite)) return
    this.host.feet(_pos)
    for (const w of this.watching.values()) {
      const d = Math.hypot(_pos.x - w.sf.at.x, _pos.z - w.sf.at.z)
      if (w.declined && d > REARM_M) w.declined = false
      const asks = !w.sf.over && invited({ dist: d, inFight: false, declined: w.declined, sideFull: w.sf.present.length >= PER_SIDE })
      if (this.invite !== null && this.invite.w === w && !asks) this.closeScreen()
      else if (this.invite === null && asks) {
        const view = () => ({
          title: 'A fight', lines: [], hp: this.host.hp(),
          notes: [`${w.sf.present.length} of ${PER_SIDE} are fighting the ${[...w.sf.wild.values()][0].form}`],
          buttons: [{ id: 'join', label: 'Join', detail: '', enabled: true }, { id: 'no', label: 'Not now', detail: '', enabled: true }],
        })
        const invite = { w, view, press: (id) => { this.closeScreen(); if (id === 'join') this.#join(w.sf, null); else w.declined = true } }
        this.invite = invite
        this.openScreen(invite)
        return
      }
    }
  }

  /** A wild foe of `fight` pinned at its staged spot `p`, hovering or standing for the round (posture.js), asleep in its sleep clip. */
  #hold(wc, fight, id, p, asleep) {
    const aloft = aloftInRound(wc.bodies[wc.world.byId.get(id).key], id, fight.round, asleep)
    wc.world.pin(id, p.x, p.z, heading(p.face), aloft ? hoverM(wc.sizeOf(id)) : 0)
    wc.world.pose(id, asleep ? 'sleep' : 'alert')
  }

  #walkActor(wc, c, to, dt, now, round) {
    const a = wc.actor(c.id, c.form, c.level)
    const ground = wc.world.height(a.x, a.z)
    if (this.fainted.has(c.id)) { easeAir(a, 0, dt); a.y = ground + a.air; return }
    if (c.gone) { this.fainted.add(c.id); wc.animActor(c.id, 'faint', now); return }
    const dx = to.x - a.x, dz = to.z - a.z, d = Math.hypot(dx, dz)
    if (d > FOLLOW.snap) { a.x = to.x; a.z = to.z } else if (d > 0.05) {
      const k = Math.min(1, (RUN_MPS * dt) / d)
      a.x += dx * k
      a.z += dz * k
    }
    const asleep = c.status.sleep !== undefined
    easeAir(a, aloftInRound(wc.bodies[a.key], c.id, round, asleep) ? hoverM(wc.sizeOf(c.id)) : 0, dt)
    a.y = wc.world.height(a.x, a.z) + a.air
    a.heading = d > 0.3 ? Math.atan2(dz, dx) : heading(to.face)
    wc.animActor(c.id, d > 0.3 ? 'run' : asleep ? 'sleep' : 'idle', now)
  }

  /** Between fights: her fit walkers trail her at a leash that Respect shortens; the rest are not drawn. */
  #follow(dt, wc) {
    if (wc === null) return
    const now = this.host.seconds()
    if (!this.host.here()) { for (const id of [...wc.actors.keys()]) wc.dropActor(id); return }
    this.host.feet(_pos)
    if (this.still === null || Math.hypot(_pos.x - this.still.x, _pos.z - this.still.z) > 1) this.still = { x: _pos.x, z: _pos.z, at: now }
    const walking = [...this.party.pocket.walking].map((id) => this.party.get(id))
    for (const id of [...wc.actors.keys()]) if (!walking.some((c) => c.id === id) && !sharedPid(id)) wc.dropActor(id)
    walking.forEach((c, i) => {
      const fresh = !wc.actors.has(c.id)
      const a = wc.actor(c.id, c.form, c.level)
      if (fresh) { a.x = _pos.x + 1.5 + i; a.z = _pos.z + 1.5; a.born = now }
      const leash = FOLLOW.far + (FOLLOW.near - FOLLOW.far) * (c.respect / 100) + i * FOLLOW.step
      const dx = _pos.x - a.x, dz = _pos.z - a.z, d = Math.hypot(dx, dz)
      if (d > FOLLOW.snap * 2) { a.x = _pos.x + 2; a.z = _pos.z + 2 } else if (d > leash) {
        const v = d > leash + 4 ? a.runV : a.walkV
        const k = Math.min(1, (v * dt) / d)
        a.x += dx * k
        a.z += dz * k
        a.heading = Math.atan2(dz, dx)
        wc.animActor(c.id, d > leash + 4 ? 'run' : 'walk', now)
      } else wc.animActor(c.id, 'idle', now)
      easeAir(a, this.#aloft(wc.bodies[a.key], c.id, now) ? hoverM(wc.sizeOf(c.id)) : 0, dt)
      a.y = wc.world.height(a.x, a.z) + a.air
    })
    for (const id of this.spells.keys()) if (!wc.actors.has(id)) this.spells.delete(id)
  }

  #aloft(body, id, now) {
    if (flyOnly(body)) return true
    if (!flies(body)) return false
    let s = this.spells.get(id)
    if (s === undefined || now >= s.until) {
      const k = s === undefined ? Math.floor(now) : s.k + 1
      const { aloft, holdS } = followSpell(body, id, k, now - this.still.at)
      s = { k, aloft, until: now + holdS }
      this.spells.set(id, s)
    }
    return s.aloft
  }
}
