// A generated building's windows, and a lantern prop's light, after dark (design/pocket/peoples/villages.md "Night"): its map's alpha is 1 where plain and 0.5
// where it glows (tools/props/gen/window-mask.mjs), and its far card's picture carries the same mask, so the light costs no draw call or fetch.
import THREE from '../../three-instance.js'

/** How far on the lights are, 0 by day to 1 at night, for every building at once. */
export const windowNight = { value: 1 }

const CANDLE = new THREE.Color(0xffc766)

// A share of `glow` of the surface stops taking the sun and gives off light instead: candlelight, a little stronger where the paint is paler, or
// its own colour where the mask is as faint as a crystal's (window-mask.mjs CRYSTAL).
const light = (glow) => /* glsl */`
  float windowGlow = ${glow}, windowLit = windowGlow * uWindowNight;
  vec3 windowOwn = diffuseColor.rgb / max(max(diffuseColor.r, diffuseColor.g), max(diffuseColor.b, 1e-3));
  totalEmissiveRadiance += windowLit * mix(windowOwn, uWindowColor * (0.7 + 0.4 * max(diffuseColor.r, diffuseColor.g)), smoothstep(0.36, 0.6, windowGlow));
  diffuseColor.rgb *= 1.0 - windowLit;`

function lit(material, key, splice) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uWindowNight: windowNight, uWindowColor: { value: CANDLE } })
    shader.fragmentShader = splice(shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uWindowNight;\nuniform vec3 uWindowColor;'))
  }
  material.customProgramCacheKey = () => key
  return material
}

/** Lights the windows of a Lambert `material` whose map carries the mask. */
export const lightWindows = (material) => lit(material, 'window-glow', (frag) => frag.replace('#include <emissivemap_fragment>', light('clamp(2.0 * (1.0 - diffuseColor.a), 0.0, 1.0)')))

// A card's alpha is also its outline, so there plain is PLAIN and a lit window 1: filtered between nothing and plain, the outline never reads as lit.
const PLAIN = 0.75

/** Puts a mask into a card picture's alpha, both RGBA of the same size: `mask` white where it glows. */
export function maskCard(data, mask) {
  for (let i = 0; i < data.length; i += 4) data[i + 3] = data[i + 3] < 128 ? 0 : Math.round(255 * (PLAIN + (1 - PLAIN) * mask[i] / 255))
}

/** Lights the windows of a card's Lambert `material` whose picture went through `maskCard`. */
export const lightCard = (material) => lit(material, 'window-glow-card', (frag) => frag
  .replace('#include <map_fragment>', `#include <map_fragment>
  float cardGlow = clamp((diffuseColor.a - ${PLAIN}) / ${1 - PLAIN}, 0.0, 1.0);
  diffuseColor.a = min(1.0, diffuseColor.a / ${PLAIN});`)
  .replace('#include <emissivemap_fragment>', light('cardGlow')))

/** An unlit material that draws a masked `map` white where it glows and black elsewhere, for photographing a card's mask: the picture's bytes, sRGB, are the mask's. */
export function maskMaterial(map) {
  const own = map.clone()
  own.name = `${map.name}:window-mask` // the card cache keys a picture by its map's name
  const material = new THREE.MeshBasicMaterial({ map: own, toneMapped: false })
  material.addEventListener('dispose', () => own.dispose())
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n  diffuseColor.rgb = sRGBTransferEOTF(vec4(vec3(clamp(2.0 * (1.0 - diffuseColor.a), 0.0, 1.0)), 1.0)).rgb;')
  }
  material.customProgramCacheKey = () => 'window-mask'
  return material
}
