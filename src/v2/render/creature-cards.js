// Still pictures of the roster's creatures in the shared SharedCards pool, for doors, runes and menus: LOD 0 in its idle pose, as a heading card. In the world a far creature is a marionette (marionettes.js), never one of these.
import * as THREE from 'three'
import { cardPicture } from './shared-cards.js'
import { lodGeometry } from './wild-creatures.js'
import { photograph } from '../../props/card-cache.js'

/** A half-float's bits as a number. */
function halfToFloat(h) {
  const e = (h >> 10) & 0x1f, m = h & 0x3ff, sign = h & 0x8000 ? -1 : 1
  if (e === 0) return sign * m * 2 ** -24
  if (e === 31) return m ? NaN : sign * Infinity
  return sign * (1 + m / 1024) * 2 ** (e - 15)
}

export class CreatureCards {
  /** `cards` the shared pool, `assets` from loadRoster(). */
  constructor(renderer, cards, { roster, geo, anim, atlas }) {
    Object.assign(this, { renderer, cards, geo, atlas, bodies: roster.forms })
    atlas.flipY = false
    atlas.colorSpace = THREE.SRGBColorSpace
    this.poses = new Uint16Array(anim, 0, roster.anim.texels * 4)
    this.pictures = new Map() // form key -> picture index
  }

  /** The pool's picture of `form`, photographed on first use. */
  picture(form) {
    const key = form.toLowerCase(), had = this.pictures.get(key)
    if (had !== undefined) return had
    const body = this.bodies[key]
    if (!body) throw new Error(`creature-cards: no roster body for ${form}`)
    const { min, max } = body.bounds, bounds = { halfX: Math.max(Math.abs(min[0]), Math.abs(max[0])), halfZ: Math.max(Math.abs(min[2]), Math.abs(max[2])), height: max[1] }
    const geometry = this.#posed(body), i = this.cards.addPicture(cardPicture('heading', bounds))
    photograph(`creature/${key}`, () => this.cards.bake(this.renderer, i, geometry, this.atlas, bounds, 'heading'))
    geometry.dispose()
    this.pictures.set(key, i)
    return i
  }

  /** LOD 0 of `body` skinned on the CPU at the first frame of its idle clip, what the vertex shader does to an instance (wcSkin). */
  #posed(body) {
    const g = lodGeometry(this.geo, body.lods[0])
    const clip = body.clips.idle
    const P = g.attributes.position.array
    const J = g.attributes.aJoint.array
    const W = g.attributes.aWeight.array
    const out = new Float32Array(P.length)
    const D = this.poses
    for (let v = 0; v < P.length / 3; v++) {
      const px = P[v * 3], py = P[v * 3 + 1], pz = P[v * 3 + 2]
      for (let k = 0; k < 4; k++) {
        const w = W[v * 4 + k] / 255
        if (w <= 0) continue
        const at = (clip.start + J[v * 4 + k] * 2) * 4
        const qx = halfToFloat(D[at]), qy = halfToFloat(D[at + 1]), qz = halfToFloat(D[at + 2]), qw = halfToFloat(D[at + 3])
        const norm = Math.hypot(qx, qy, qz, qw)
        const x = qx / norm, y = qy / norm, z = qz / norm, c = qw / norm
        // v + c * t + cross(q, t), t = 2 cross(q, v)
        const tx = 2 * (y * pz - z * py), ty = 2 * (z * px - x * pz), tz = 2 * (x * py - y * px)
        out[v * 3] += w * (px + c * tx + (y * tz - z * ty) + halfToFloat(D[at + 4]))
        out[v * 3 + 1] += w * (py + c * ty + (z * tx - x * tz) + halfToFloat(D[at + 5]))
        out[v * 3 + 2] += w * (pz + c * tz + (x * ty - y * tx) + halfToFloat(D[at + 6]))
      }
    }
    g.setAttribute('position', new THREE.BufferAttribute(out, 3))
    return g
  }
}
