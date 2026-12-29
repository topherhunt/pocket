import { DataUtils } from 'three'

const STILL_S = 0.5 // a body may hold still this long at most
const TURN = 0.006 // and is still while no joint turns further than this (radians)
const MOVE = 0.002 // or moves further than this share of the creature's length

/** Every shipped clip in which nothing moves for longer than STILL_S, read from the baked poses: [{ id, clip, src, at, long }], in seconds. */
export function frozenClips(roster, animBin) {
  const half = new Uint16Array(animBin.buffer, animBin.byteOffset, animBin.byteLength / 2), out = []
  for (const body of Object.values(roster.forms)) {
    const far = MOVE * body.sizeM
    for (const [clip, c] of Object.entries(body.clips)) {
      const size = body.joints * 8, pose = Float32Array.from(half.subarray(c.start * 4, c.start * 4 + size * c.frames), DataUtils.fromHalfFloat)
      const alike = (a, b) => {
        for (let j = 0; j < size; j += 8) {
          const p = a * size + j, q = b * size + j
          const dot = Math.abs(pose[p] * pose[q] + pose[p + 1] * pose[q + 1] + pose[p + 2] * pose[q + 2] + pose[p + 3] * pose[q + 3])
          const len = Math.hypot(...pose.subarray(p, p + 4)) * Math.hypot(...pose.subarray(q, q + 4))
          if (2 * Math.acos(Math.min(1, dot / len)) > TURN || Math.hypot(pose[p + 4] - pose[q + 4], pose[p + 5] - pose[q + 5], pose[p + 6] - pose[q + 6]) > far) return false
        }
        return true
      }
      const step = c.dur / (c.loop ? c.frames : c.frames - 1)
      let from = 0, worst = null
      for (let i = 1; i < c.frames; i++) {
        while (!alike(from, i)) from++
        const long = (i - from) * step
        if (long > (worst ? worst.long : STILL_S)) worst = { id: body.id, clip, src: c.src, at: from * step, long }
      }
      if (worst) out.push(worst)
    }
  }
  return out
}
