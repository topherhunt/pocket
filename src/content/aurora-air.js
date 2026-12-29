// Aurora's own clear-day haze for the v19 viewer's shaders (src/v19/view.js uAurora..): the colours and figures its lighting (src/lighting.js, `air`) and sky (src/sky-glsl.js) work out.
import THREE from '../three-instance.js'
import { paletteAt } from '../clock.js'
import { airCeiling } from '../lighting.js'
import { SKY_HAZE_M } from '../sky-glsl.js'

const NOON = 60 // degrees: the sun's height; the haze is the same all day from 12 up

/** Puts Aurora's haze on the viewer's shared uniforms `sky`, or the viewer's own back. */
export function setAurora(sky, on) {
  const { haze, hazeDensity, fog } = paletteAt(NOON), far = new THREE.Color().setRGB(...fog, THREE.SRGBColorSpace).multiply(airCeiling(0, new THREE.Color())).getRGB({}, THREE.SRGBColorSpace)
  sky.uAurora.value.set(on ? hazeDensity : 0, SKY_HAZE_M)
  sky.uAuroraNear.value.fromArray(haze)
  sky.uAuroraFar.value.set(far.r, far.g, far.b)
  sky.uAuroraSky.value.fromArray(fog)
}
