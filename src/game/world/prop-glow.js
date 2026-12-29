// Self-lit props, dark by day and coming on over dusk (00-requirements.md "Village windows glow at night"); the nearest light the ground through the lighting's torch slots. A TOWN_PROPS kind's `glow` is one of two:
//   { from, to, within, at, color, leaves }  a swelling glow (the crystal torch, the glowcaps), between `from` and `to` of its height and within `within` of its height from an upright axis set `at` [x, z] (fractions of its height, in the piece's own frame as wrecks.js lays it) off its own, in `color`, linear, added to the texel's own; with `leaves` false its green texels stay unlit. Glow and light swell and fade together on one slow sine, each piece at its own phase, never a flame's flicker (00 "Town props are all remade");
//   { map: true, from, to, at, color }       a lantern's steady light, where its map's alpha says (tools/props/gen/window-mask.mjs), looking as a window does (v2/render/window-glow.js); `from`, `to` and `at` place only the light on the ground.
import { TORCHES } from '../../lighting.js'
import { MASK_KEEP } from '../../v2/render/town-props.js'

export const PROP_GLOW = {
  period: 6, // seconds from one swell to the next
  low: 0.45, // the trough, a fraction of the crest
  self: 1.1, // emission at the crest by night: the texel's own colour plus the kind's, which lights its texture's dark spots evenly
  light: { strength: 1.4, reach: 10, on: 45, fade: 8 }, // torch slot at the glow's middle: crest strength, reach (m), taken within `on` metres, faded in over the last `fade`
}
const W = (2 * Math.PI) / PROP_GLOW.period
const f4 = (x) => x.toFixed(4)

/** The swell at `t` seconds for a piece at `phase` radians, low..1. */
export const swell = (t, phase) => PROP_GLOW.low + (1 - PROP_GLOW.low) * (0.5 - 0.5 * Math.cos(t * W + phase))

/** A piece's phase from its position, so torches side by side swell out of step. */
export const glowPhase = (x, z) => {
  const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453
  return (s - Math.floor(s)) * 2 * Math.PI
}

const ramp = (x) => Math.min(1, Math.max(0, x / 0.03))

/** The glow mask, 0..1, at a vertex (x, y, z) of a piece `h` tall settled on y = 0 and centred on its axis. */
export function glowMask(x, y, z, { from, to, within, at }, h) {
  return ramp(y / h - from + 0.03) * ramp(to - y / h) * ramp(within - Math.hypot(x / h - at[0], z / h - at[1]))
}

/** The glow's light, the middle of its mask, in the piece's frame: [x, y, z] metres. */
export const glowCentre = ({ from, to, at }, h) => [at[0] * h, ((from + to) / 2) * h, at[1] * h]

/** Chains the glow onto a prop material whose geometry carries `propGlow` (mask, phase, and 0, 1 for leaves unlit or 2 for the map's mask) and `propGlowColor` per vertex; returns its uniforms { time, night }. */
export function propGlow(material) {
  const u = { time: { value: 0 }, night: { value: 0 } }
  const prev = material.onBeforeCompile
  material.onBeforeCompile = (shader, renderer) => {
    prev.call(material, shader, renderer)
    shader.uniforms.uPropGlowTime = u.time
    shader.uniforms.uPropGlowNight = u.night
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 propGlow;\nattribute vec3 propGlowColor;\nuniform float uPropGlowTime;\nvarying vec2 vPropGlow;\nvarying vec3 vPropGlowColor;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vPropGlow = vec2( propGlow.x * ( propGlow.z > 1.5 ? 1.0 : ${f4(PROP_GLOW.low)} + ${f4(1 - PROP_GLOW.low)} * ( 0.5 - 0.5 * cos( uPropGlowTime * ${f4(W)} + propGlow.y ) ) ), propGlow.z );
        vPropGlowColor = propGlowColor;`)
    // A leaf's green, the green well over the red, stays unlit where the kind asks.
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uPropGlowNight;\nvarying vec2 vPropGlow;\nvarying vec3 vPropGlowColor;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        if ( vPropGlow.y > 1.5 ) {
          float pgLit = uPropGlowNight * clamp( ( 1.0 - diffuseColor.a ) * ${f4(2 / MASK_KEEP)}, 0.0, 1.0 );
          totalEmissiveRadiance += vPropGlowColor * ( pgLit * ( 0.7 + 0.4 * max( diffuseColor.r, diffuseColor.g ) ) );
          diffuseColor.rgb *= 1.0 - pgLit;
        } else if ( vPropGlow.x > 0.001 ) {
          float pgLeaf = vPropGlow.y * smoothstep( 1.15, 1.5, diffuseColor.g / max( diffuseColor.r, 1e-3 ) );
          totalEmissiveRadiance += ( diffuseColor.rgb + vPropGlowColor ) * ( ${f4(PROP_GLOW.self)} * uPropGlowNight * vPropGlow.x * ( 1.0 - pgLeaf ) );
        }`)
  }
  const prevKey = material.customProgramCacheKey
  material.customProgramCacheKey = () => `prop-glow|${prevKey.call(material)}`
  return u
}

/** This frame's glow: sets every material's uniforms from `t` seconds and `dayness` (clock.js daynessOfElev), and returns the torch slots for the glowing pieces nearest (x, z), for lighting.setTorches. */
export function glowFrame(uniforms, pieces, t, dayness, x, z) {
  for (const u of uniforms) {
    u.time.value = t
    u.night.value = 1 - dayness
  }
  const { strength, reach, on, fade } = PROP_GLOW.light
  const near = []
  for (const p of pieces) {
    const d = Math.hypot(p.x - x, p.z - z)
    if (d < on) near.push({ p, d })
  }
  near.sort((a, b) => a.d - b.d)
  // A slot fades out as the first piece left without one comes as close, so none pops on a handover.
  const cut = near.length > TORCHES ? near[TORCHES].d : on
  return near.slice(0, TORCHES).map(({ p, d }) => ({
    x: p.x + p.light[0], y: p.y + p.light[1], z: p.z + p.light[2], reach, color: p.glow.color,
    strength: strength * (1 - dayness) * (p.glow.map ? 1 : swell(t, p.phase)) * Math.min(1, (cut - d) / fade),
  }))
}
