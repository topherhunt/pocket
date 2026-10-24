// Climbing a ladder (design/41-palisade-labyrinths.md): on the desktop she walks into it and the walk keys climb; in the headset an empty hand's trigger takes a rung and pulls. Either way Player.hold keeps her height until her next walk or teleport. The top steps her onto the deck over CLIMB.step; from the deck, aiming at the ladder (`mountTop`) or touching a rung puts her CLIMB.drop down it facing it, and the foot lets her off. A scaffold's rope lets her down at a steady pace (`rope`).
import THREE from '../three-instance.js'
import { TOWER } from './layers/labyrinths.js'
import { SCAFFOLD } from './layers/scaffold.js'

const UP = new THREE.Vector3(0, 1, 0)
const _head = new THREE.Vector3(), _q = new THREE.Quaternion()

// Metres a second up or down on the keys; how near the ladder's foot she must stand and how square to it she must face (her gaze along it, as a cosine) to start; how near a rung a gripping hand must be; how near the ladder's top a ray must pass to mount it (m); metres down the ladder a mount puts her; seconds of the step off the top; slack on the deck's distance from the ladder's foot.
export const CLIMB = { speed: 0.9, reach: 0.35, face: 0.5, grip: 0.15, aim: 0.7, drop: 1, step: 0.2, slack: 0.05 }

export class Climb {
  /** `palisades` answers ladderAt and rungAt (render/palisades.js). */
  constructor(player, palisades) {
    this.player = player
    this.palisades = palisades
    this.ladder = null
    this._sign = 1
    this.grips = { left: null, right: null }
    this._last = null
    this._rope = null
    this._step = null
    palisades.onRope = (rope) => this._startRope(rope)
  }

  /** The desktop's move, before player.update: walking at a ladder from its foot (facing in) climbs it, from the deck (facing out) climbs down it, and on it `input.move` is spent (zeroed); a strafe lets go, as does backing off its foot. `fx, fz` her gaze's level unit. */
  desk(dt, input, fx, fz) {
    if (this._step !== null) return
    const p = this.player, o = p.rig.position
    if (this.ladder !== null && !p.held) this.ladder = null
    if (this.ladder === null) {
      if (input.move <= 0 || p.flying || p.swimming || p.travel) return
      // Anywhere on the deck: its corner posts stand closer than her body is wide, so the ladder is its only way off on foot.
      const l = this.palisades.ladderAt(o.x, o.z, TOWER.foot, p.standY)
      if (l === null) return
      const onDeck = Math.abs(p.standY - l.top) < 0.1
      if (!onDeck && Math.hypot(o.x - l.x, o.z - l.z) > CLIMB.reach) return
      // Down from the deck she faces from the ladder's exit toward its foot; up, against the ladder's face.
      const dx = l.x - l.exitX, dz = l.z - l.exitZ, dl = Math.hypot(dx, dz)
      if (onDeck ? (fx * dx + fz * dz) / dl < CLIMB.face : -(fx * l.ux + fz * l.uz) < CLIMB.face) return
      this.ladder = l
      this._sign = onDeck ? -1 : 1
      o.x = l.x
      o.z = l.z
      p.hold(onDeck ? l.top - 0.01 : Math.max(o.y, l.bottom))
    }
    const l = this.ladder
    if (input.strafe !== 0) {
      this.ladder = null
      return
    }
    const dy = this._sign * input.move * CLIMB.speed * p.scale * dt
    if (dy < 0 && o.y <= l.bottom + 1e-3) {
      this.ladder = null
      p.teleportTo(l.x, l.z, l.bottom)
      if (this._sign < 0) input.move = 0
      return
    }
    this._rise(dy)
    input.move = 0
  }

  /** Whether an empty hand at `at` is on a rung: the trigger then climbs and does nothing else. */
  onRung(at) {
    return this._step === null && this.palisades.rungAt(at.x, at.y, at.z, CLIMB.grip) !== null
  }

  /** A headset hand's trigger this frame, its world position `at`: true when a press took a rung. While the trigger holds, the rig moves against the hand so the hand stays on its rung; the last hand to grip leads. */
  grip(hand, pressed, justPressed, empty, at) {
    const p = this.player
    let took = false
    if (justPressed && empty && this._step === null) {
      const r = this.palisades.rungAt(at.x, at.y, at.z, CLIMB.grip)
      if (r !== null) {
        const y0 = p.rig.position.y
        // From the deck, down onto the ladder as an aimed mount does; the hand keeps its rung.
        if (!p.held && Math.abs(p.standY - r.top) < 0.1) this._mount(r)
        else if (!p.held) p.hold(y0)
        this.grips[hand] = { y: at.y + (p.rig.position.y - y0), ladder: r }
        this._last = hand
        took = true
      }
    }
    const g = this.grips[hand]
    if (g === null) return took
    if (!pressed || !p.held) {
      this.grips[hand] = null
      return took
    }
    if (this._last !== hand) return took
    this.ladder = g.ladder
    this._rise(g.y - at.y)
    return took
  }

  /** A ray (a hand's pointer, or her gaze on the desktop) from the deck at the ladder's top mounts it: true when it did. Off a ladder and standing on a deck beside one only. */
  mountTop(origin, dir) {
    const p = this.player, o = p.rig.position
    if (this._step !== null || p.held || p.flying || p.swimming || p.travel || p.standY === null) return false
    const l = this.palisades.ladderAt(o.x, o.z, TOWER.foot + CLIMB.slack, p.standY)
    if (l === null || Math.abs(p.standY - l.top) >= 0.1) return false
    const dx = l.x - origin.x, dy = l.top - origin.y, dz = l.z - origin.z
    const t = dx * dir.x + dy * dir.y + dz * dir.z
    if (t <= 0 || Math.hypot(dx - dir.x * t, dy - dir.y * t, dz - dir.z * t) > CLIMB.aim) return false
    this._mount(l)
    return true
  }

  // Onto ladder l from its deck: at its foot line, CLIMB.drop down, turned to face it.
  _mount(l) {
    const p = this.player, o = p.rig.position
    p.headPosition(_head)
    _q.setFromAxisAngle(UP, Math.atan2(-l.ux, -l.uz) - p.headYaw())
    o.sub(_head).applyQuaternion(_q).add(_head)
    p.rig.quaternion.premultiply(_q)
    o.x = l.x
    o.z = l.z
    this.ladder = l
    this._sign = 1
    p.hold(l.top - CLIMB.drop * p.scale)
  }

  // Up the ladder by `dy`: held between its foot and the deck; the top starts the step onto the deck, the foot lets her off.
  _rise(dy) {
    const p = this.player, l = this.ladder
    const y = Math.max(l.bottom, p.rig.position.y + dy)
    if (dy < 0 && y <= l.bottom + 1e-3) {
      this.ladder = null
      this.grips.left = this.grips.right = null
      p.teleportTo(l.x, l.z, l.bottom)
      return
    }
    if (y < l.top) {
      p.hold(y)
      return
    }
    this.ladder = null
    this.grips.left = this.grips.right = null
    this._step = { l, t: 0, x: p.rig.position.x, z: p.rig.position.z }
    p.hold(l.top)
  }

  /** The step off the top, before player.update: she slides from the ladder's foot line to its exit over CLIMB.step with her walk spent, then stands on the deck; a flight or teleport lets go. */
  settle(dt, input) {
    const s = this._step
    if (s === null) return
    const p = this.player
    if (!p.held || p.flying) {
      this._step = null
      return
    }
    input.move = 0
    input.strafe = 0
    s.t += dt
    const k = Math.min(1, s.t / CLIMB.step), e = k * k * (3 - 2 * k)
    p.rig.position.x = s.x + (s.l.exitX - s.x) * e
    p.rig.position.z = s.z + (s.l.exitZ - s.z) * e
    if (k < 1) return
    this._step = null
    p.teleportTo(s.l.exitX, s.l.exitZ, s.l.top)
  }

  _startRope(rope) {
    const p = this.player
    this._rope = rope
    p.rig.position.x = rope.x
    p.rig.position.z = rope.z
    p.hold(rope.top)
  }

  /** The rope's descent, before player.update: she goes down at SCAFFOLD.ropeSpeed with her walk spent, and steps off at the ground; a flight or a teleport lets go. */
  rope(dt, input) {
    const r = this._rope
    if (r === null) return
    const p = this.player
    if (!p.held || p.flying) {
      this._rope = null
      return
    }
    input.move = 0
    input.strafe = 0
    const y = p.rig.position.y - SCAFFOLD.ropeSpeed * p.scale * dt
    if (y > r.bottom) {
      p.hold(y)
      return
    }
    this._rope = null
    p.teleportTo(r.x, r.z, r.bottom)
  }
}
