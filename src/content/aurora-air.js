// The planning page's haze for the v19 viewer's shaders (src/v19/view.js uAurora..): as thick as Aurora's on a clear day (src/lighting.js `air`, src/sky-glsl.js), in one bright colour, the viewer's own horizon. Land fades to a darker blue than that, so far mountains still show against the sky.
import { paletteAt } from '../clock.js'
import { SKY_HAZE_M } from '../sky-glsl.js'

const LAND = [0.7, 0.84, 0.97] // of the haze's display colour
const NOON = 60 // degrees: the sun's height; the haze is the same all day from 12 up
/** The viewer's tone() of one linear channel (src/v19/view.js). */
const tone = (c) => { c *= 1.05; return Math.min(1, (c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14)) ** (1 / 2.2) }

/** Puts this haze on the viewer's shared uniforms `sky`, or the viewer's own back. */
export function setAurora(sky, on) {
  sky.uAurora.value.set(on ? paletteAt(NOON).hazeDensity : 0, SKY_HAZE_M)
  const air = sky.uHaze.value.toArray().map(tone)
  sky.uAuroraAir.value.fromArray(air)
  sky.uAuroraLand.value.fromArray(air.map((c, k) => c * LAND[k]))
}
