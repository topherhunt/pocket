// What the battle's made sounds are built from. A sound is `name: [seconds, () => (t) => sample]`: the outer function makes its noise and tones, the inner one is asked for each sample in turn.
export const RATE = 44100

export const lerp = (a, b, k) => a + (b - a) * k
export const bell = (t, at, wide) => Math.exp(-(((t - at) / wide) ** 2))
/** Noise through a one-pole low pass whose cutoff (Hz) moves with time. */
export function hiss() {
  let y = 0, z = 0
  return (cut) => { const a = 1 - Math.exp((-2 * Math.PI * cut) / RATE); y += a * (Math.random() * 2 - 1 - y); z += a * (y - z); return z * Math.min(9, 60 / Math.sqrt(cut)) }
}
export function tone() { let p = 0; return (hz) => { p += hz / RATE; return Math.sin(p * 2 * Math.PI) } }
