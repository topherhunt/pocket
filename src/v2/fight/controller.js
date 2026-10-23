// A fight in the running game (design/pocket/systems/combat.md, Where a fight happens) and her creatures between fights: stages the bodies, plays the clips for what combat.js resolved, feeds the kneel and the chase, carries the wrist panel, and walks the party beside her. Rules are src/pocket's and ./session.js; bodies are the wild-creature renderer's actors.
import THREE from '../../three-instance.js'
import { KNEEL, stage } from '../../pocket/field.js'
import { hash32 } from '../../sim/score.js'
import { FightPanel } from './panel.js'
import { PartyScreen } from './party-screen.js'
import { FightSession } from './session.js'

const RUN_MPS = 4 // her creatures closing on a mark
const PANEL_M = 0.8 // the panel stands this far ahead of her head, at her scale
const PANEL_DROP = 0.3 // and this far below it
const PANEL_YAW = 30 * Math.PI / 180 // and this far to her right of where she faces, so the foe, staged dead ahead, is never behind it
const KNEEL_WAIVER_S = 0.8 // on a flat screen, close to the foe this long counts as the kneel
const FOLLOW = { far: 6, near: 2, step: 1.1, snap: 40 } // metres of leash at Respect 0 and 100, between walkers, and the gap beyond which one is put back
const SEE_M = 40 // a wild chaser sees her inside this
const heading = (face) => Math.PI / 2 - face
const _head = new THREE.Vector3(), _fwd = new THREE.Vector3(), _pos = new THREE.Vector3(), _at = new THREE.Vector3()

/**
 * `host`: wc() the WildCreatures or null; feet(v), head(v), forward(v) fill a Vector3; standH() metres of her head above her feet standing; scale(); xr(); speed() her m/s on the run;
 * hp(), harm(n), pay(coins), count(item), take(item); day(); seconds(); began() a fight has opened; here() whether the overworld creatures are drawn (a fight she walks out of ends as a retreat); done(result, enc) once a fight is written back.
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
    this.stamp = ''
    this.anchoredRound = -1
    this.kneelHold = 0
  }

  get mesh() { return this.panel.mesh }
  get open() { return this.panel.open }
  get active() { return this.session !== null }

  /** A wild pack has found her. */
  begin(enc) {
    const h = this.host
    if (this.session !== null) throw new Error(`FightController.begin: ${enc.id} while ${this.enc.id} is on`)
    h.began()
    h.feet(_pos)
    this.enc = enc
    this.fainted.clear()
    this.anchoredRound = -1
    this.session = new FightSession({
      party: this.party, enc, seed: hash32(enc.id.length, enc.level, Math.round(enc.x), Math.round(enc.z), h.day()), day: h.day(), playerHp: h.hp(),
      stock: { count: (id) => h.count(id), take: (id) => h.take(id) }, you: { x: _pos.x, z: _pos.z },
      callbacks: { events: (list) => this.#clips(list), hurt: (n) => h.harm(n, 'wild creature') },
    })
    this.#anchor()
    this.#refresh(true)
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

  #clips(list) {
    const wc = this.host.wc()
    if (wc === null) return
    const now = this.host.seconds()
    const play = (id, clip) => {
      if (wc.world.byId.has(id)) wc.world.play(id, clip)
      else if (wc.actors.has(id)) wc.playActor(id, clip, now)
      else if (wc.pseudo.has(id)) wc.playPseudo(id, clip, now)
    }
    for (const e of list) {
      if ((e.type === 'hit' || e.type === 'effect') && e.target !== undefined) { play(e.id, 'attack'); if (e.type === 'hit') play(e.target, 'hit') }
      else if (e.type === 'hit-player') play(e.id, 'attack')
      else if (e.type === 'spent' || e.type === 'fled' || e.type === 'tamed') {
        if (wc.world.byId.has(e.id)) wc.world.remove([e.id], { faint: e.type === 'spent' })
        else if (wc.actors.has(e.id)) { this.fainted.add(e.id); wc.animActor(e.id, e.type === 'spent' ? 'faint' : 'idle', now) }
        else if (wc.pseudo.has(e.id)) { const a = wc.pseudo.get(e.id); wc.pinPseudo(e.id, a.x, a.z, a.heading, e.type === 'spent' ? 'faint' : 'idle', now) }
      }
    }
  }

  #end() {
    const wc = this.host.wc()
    const { result } = this.session
    const pack = this.enc.pack.map((p) => p.id)
    if (wc !== null) {
      for (const id of pack) { wc.world.unpin(id); wc.unpinPseudo(id) }
      wc.release(pack)
    }
    this.panel.hide()
    this.session = null
    const enc = this.enc
    this.enc = null
    if (result.coins > 0) this.host.pay(result.coins)
    this.host.done(result, enc)
  }

  /** One frame. */
  update(dt) {
    const wc = this.host.wc()
    if (this.session === null) return this.#follow(dt, wc)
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
    return wc.world.byId.get(id) ?? wc.pseudo.get(id) ?? this.enc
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
    const mine = [...f.creatures.values()].filter((c) => c.owner === 'you' && c.out).map((c) => c)
    const chasing = new Set(s.ff.chasing)
    if (wildIds.length > 0 && s.mode !== 'chase') {
      const wild = wildIds.map((id) => ({ id, x: this.#wildPos(wc, id).x, z: this.#wildPos(wc, id).z }))
      const at = stage({ x: _pos.x, z: _pos.z }, wild, mine.map((c) => c.id), { aside: s.mode === 'kneel' })
      for (const w of wild) {
        const p = at.get(w.id)
        if (wc.world.byId.has(w.id)) { wc.world.pin(w.id, p.x, p.z, heading(p.face)); wc.world.pose(w.id, 'alert') }
        else if (wc.pseudo.has(w.id)) wc.pinPseudo(w.id, p.x, p.z, heading(p.face), 'alert', now)
      }
      for (const c of mine) this.#walkActor(wc, c, at.get(c.id), dt, now)
    }
    for (const id of chasing) {
      const w = wc.world.byId.get(id)
      if (!w) continue
      const d = Math.hypot(_pos.x - w.x, _pos.z - w.z)
      const k = Math.min(1, (w.runV * dt) / Math.max(d, 1e-6))
      wc.world.pin(id, w.x + (_pos.x - w.x) * k, w.z + (_pos.z - w.z) * k, Math.atan2(_pos.z - w.z, _pos.x - w.x))
      wc.world.pose(id, 'run')
    }
    for (const id of [...wc.actors.keys()]) if (!mine.some((c) => c.id === id) && !this.fainted.has(id)) wc.dropActor(id)
  }

  #walkActor(wc, c, to, dt, now) {
    const a = wc.actor(c.id, c.form)
    if (this.fainted.has(c.id)) return
    if (c.gone) { this.fainted.add(c.id); wc.animActor(c.id, 'faint', now); return }
    const dx = to.x - a.x, dz = to.z - a.z, d = Math.hypot(dx, dz)
    if (d > FOLLOW.snap) { a.x = to.x; a.z = to.z } else if (d > 0.05) {
      const k = Math.min(1, (RUN_MPS * dt) / d)
      a.x += dx * k
      a.z += dz * k
    }
    a.y = wc.world.height(a.x, a.z)
    a.heading = d > 0.3 ? Math.atan2(dz, dx) : heading(to.face)
    wc.animActor(c.id, d > 0.3 ? 'run' : 'idle', now)
  }

  /** Between fights: her fit walkers trail her at a leash that Respect shortens; the rest are not drawn. */
  #follow(dt, wc) {
    if (wc === null) return
    const now = this.host.seconds()
    if (!this.host.here()) { for (const id of [...wc.actors.keys()]) wc.dropActor(id); return }
    this.host.feet(_pos)
    const walking = [...this.party.pocket.walking].map((id) => this.party.get(id))
    for (const id of [...wc.actors.keys()]) if (!walking.some((c) => c.id === id)) wc.dropActor(id)
    walking.forEach((c, i) => {
      const fresh = !wc.actors.has(c.id)
      const a = wc.actor(c.id, c.form)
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
      a.y = wc.world.height(a.x, a.z)
    })
  }
}
