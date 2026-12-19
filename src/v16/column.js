// What plan.js and field.js both need of a column of the plan and of a tunnel's line through it. Three-free.
import { noise2 } from './noise.js'
import { sin, pow } from './num.js'

export const NEAR = 6 // the most rooms a column carries
export const makeColumn = () => ({ n: 0, r: new Int32Array(NEAR), u: new Float32Array(NEAR), f: new Float32Array(NEAR), wet: 0 })

/** A tunnel's section at q (0..1) along its straight axis: out = [sideways offset of its centre line, floor offset, half-width, height]. Both offsets are zero at the mouths. t: { len, amp, ph, id }. The least bore stands over 2 m wide at head height: a tunnel is a way with nothing to mark it but its own clear width (16-terrain-v11.md, The graph). */
export function boreAt(t, q, out) {
  const e = sin(Math.PI * q), w = 0.5 + 0.5 * noise2((q * t.len) / 6, 0.5, t.id), h = 0.5 + 0.5 * noise2((q * t.len) / 8, 9.5, t.id)
  out[0] = t.amp * e * (0.7 * sin(6.283 * (1.3 * q + t.ph)) + 0.25 * sin(6.283 * (2.9 * q + t.ph * 3.7)))
  out[1] = Math.min(0.6, 0.02 * t.len) * e * sin(6.283 * (2.1 * q + t.ph * 5.3))
  out[2] = 2.4 + 2.6 * w * w
  out[3] = 3.4 + 4.2 * pow(h, 1.6)
  return out
}
