// Self-lit props: a TOWN_PROPS kind with `glow: { above, within }` glows where it stands above `above` of its height and within `within` of its height from its upright axis (the crystal torch's heap over its basket's rim, not the basket or the leaves round it), its green texels aside. The nearest light the ground through the lighting's torch slots. Glow and light swell and fade together on one slow sine, each piece at its own phase, never a flame's flicker (00-requirements.md "Town props are all remade").
import { TORCHES } from '../../lighting.js'

export const PROP_GLOW = {
  period: 6, // seconds from one swell to the next
  low: 0.45, // the trough, a fraction of the crest
  self: 1.1, // emission at the crest by night: the texel's own colour plus `warm`
  warm: [0.9, 0.42, 0.06], // linear, the gold that lights the heap evenly through its texture's dark spots
  day: 0.4, // fraction of the night's glow kept at full day
  light: { strength: 1.3, reach: 10, at: 0.85, on: 45, fade: 8 }, // torch slot: crest strength, reach (m), height as a fraction of the prop's, taken within `on` metres, faded in over the last `fade`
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

/** The glow mask, 0..1, at a vertex (x, y, z) of a piece `h` tall settled on y = 0 and centred on its axis. */
export function glowMask(x, y, z, { above, within }, h) {
  const up = Math.min(1, Math.max(0, (y / h - above) / 0.03 + 1))
  const out = Math.min(1, Math.max(0, (within - Math.hypot(x, z) / h) / 0.03))
  return up * out
}

/** Chains the glow onto a prop material whose geometry carries `propGlow` (mask, phase) per vertex; returns its uniforms { time, gain }. */
export function propGlow(material) {
  const u = { time: { value: 0 }, gain: { value: 0 } }
  const prev = material.onBeforeCompile
  material.onBeforeCompile = (shader, renderer) => {
    prev.call(material, shader, renderer)
    shader.uniforms.uPropGlowTime = u.time
    shader.uniforms.uPropGlowGain = u.gain
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 propGlow;\nuniform float uPropGlowTime;\nvarying float vPropGlow;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vPropGlow = propGlow.x * ( ${f4(PROP_GLOW.low)} + ${f4(1 - PROP_GLOW.low)} * ( 0.5 - 0.5 * cos( uPropGlowTime * ${f4(W)} + propGlow.y ) ) );`)
    // A leaf's green, the green well over the red, stays unlit; the crystals' dark mottling is lit by `warm`.
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uPropGlowGain;\nvarying float vPropGlow;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        if ( vPropGlow > 0.001 ) {
          float pgLeaf = smoothstep( 1.15, 1.5, diffuseColor.g / max( diffuseColor.r, 1e-3 ) );
          totalEmissiveRadiance += ( diffuseColor.rgb + vec3( ${PROP_GLOW.warm.map(f4).join(', ')} ) ) * ( uPropGlowGain * vPropGlow * ( 1.0 - pgLeaf ) );
        }`)
  }
  const prevKey = material.customProgramCacheKey
  material.customProgramCacheKey = () => `prop-glow|${prevKey.call(material)}`
  return u
}

/** This frame's glow: sets every material's uniforms from `t` seconds and `dayness` (clock.js daynessOfElev), and returns the torch slots for the glowing pieces nearest (x, z), for lighting.setTorches. */
export function glowFrame(uniforms, pieces, t, dayness, x, z) {
  const lit = PROP_GLOW.day + (1 - PROP_GLOW.day) * (1 - dayness)
  for (const u of uniforms) {
    u.time.value = t
    u.gain.value = PROP_GLOW.self * lit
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
    x: p.x, y: p.y + p.lightH, z: p.z, reach,
    strength: strength * (1 - dayness) * swell(t, p.phase) * Math.min(1, (cut - d) / fade),
  }))
}
