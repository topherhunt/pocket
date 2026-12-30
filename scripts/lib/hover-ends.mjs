import { DataUtils, Matrix4, Quaternion, Vector3 } from 'three'
import { lodGeometry } from '../../src/v2/render/wild-creatures.js'
import { flyOnly } from '../../src/pocket/posture.js'

const OFF = 0.12 // of its height: how far the mean point of the skin may be from the nearest frame of the hover
const FED = 0.2 // and at the seam of a feeding loop, which never stops moving
const LEVEL = 0.35 // of its height: how far the body may ride above or below its hover while it travels

/** Every shipped clip of a hoverer that begins or ends out of its hover, or flies at another height than it hovers, as readable lines. Its sleep is left out: it lands for that. */
export function offHover(roster, geoBin, animBin) {
  const half = new Uint16Array(animBin.buffer, animBin.byteOffset, animBin.byteLength / 2), out = []
  for (const body of Object.values(roster.forms).filter(flyOnly)) {
    const g = lodGeometry(geoBin.buffer.slice(geoBin.byteOffset, geoBin.byteOffset + geoBin.byteLength), body.lods[0])
    const { position: P, aJoint: J, aWeight: W } = g.attributes, tall = body.bounds.max[1] - body.bounds.min[1], v = new Vector3()
    const skin = (clip, frame) => {
      const at = (clip.start + frame * body.joints * 2) * 4, bones = Array.from({ length: body.joints }, (_, j) => {
        const p = Array.from(half.subarray(at + j * 8, at + j * 8 + 8), DataUtils.fromHalfFloat)
        return new Matrix4().compose(new Vector3(p[4], p[5], p[6]), new Quaternion(p[0], p[1], p[2], p[3]).normalize(), new Vector3(1, 1, 1))
      })
      const pts = new Float32Array(P.count * 3)
      for (let i = 0; i < P.count; i++) for (let k = 0; k < 4; k++) {
        const w = W.getComponent(i, k)
        if (w === 0) continue
        v.fromBufferAttribute(P, i).applyMatrix4(bones[J.getComponent(i, k)])
        pts[i * 3] += v.x * w; pts[i * 3 + 1] += v.y * w; pts[i * 3 + 2] += v.z * w
      }
      return pts
    }
    const all = (clip) => Array.from({ length: clip.frames }, (_, f) => skin(clip, f))
    const { idle, idle2, fly, walk } = body.clips, hover = [idle, ...(idle2 ? [idle2] : [])].flatMap(all)
    const gap = (a) => Math.min(...hover.map((b) => { let d = 0; for (let i = 0; i < a.length; i += 3) d += Math.hypot(a[i] - b[i], a[i + 1] - b[i + 1], a[i + 2] - b[i + 2]); return d / (a.length / 3) / tall }))
    for (const [name, clip] of Object.entries(body.clips).filter(([n]) => /^(attack|hit|knockdown|graze)/.test(n))) {
      const ends = [gap(skin(clip, 0)), gap(skin(clip, clip.frames - 1))]
      if (Math.max(...ends) > (clip.loop ? FED : OFF)) out.push(`${body.id} ${name} (${clip.src}) begins ${ends[0].toFixed(2)} and ends ${ends[1].toFixed(2)} heights off its hover`)
    }
    const level = (frames) => { let s = 0, n = 0; for (const f of frames) for (let i = 1; i < f.length; i += 3) { s += f[i]; n++ } return s / n / tall }
    const ride = level(all(fly ?? walk)) - level(hover)
    if (Math.abs(ride) > LEVEL) out.push(`${body.id} travels ${ride.toFixed(2)} heights off its hover`)
  }
  return out
}
