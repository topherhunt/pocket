// Emissive for creatures packed with a `glow` (tools/creatures/rig-kit.mjs glowOf), on the review pages and the
// wild roster (src/v2/render/wild-creatures.js): the per-vertex `_glow` mask times a colour, optionally keyed on orange (`warm`), pale (`bright`) or purple (`violet`) albedo, and
// unless `steady` flickering with two sines of time and position. A few ALU ops per fragment and no extra pass, so no bloom.

import * as THREE from 'three'

export const glowTime = { value: 0 }

/** Adds the glow to a Lambert `shader` mid onBeforeCompile; the geometry carries `_glow` (0-1). */
export function glowShader(shader, glow) {
  const color = new THREE.Color().fromArray(glow.color).multiplyScalar(glow.strength)
  Object.assign(shader.uniforms, { uGlowColor: { value: color }, uGlowTime: glowTime })
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nattribute float _glow;\nvarying float vGlow;\nvarying vec3 vGlowPos;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = _glow;\nvGlowPos = position;')
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nuniform vec3 uGlowColor;\nuniform float uGlowTime;\nvarying float vGlow;\nvarying vec3 vGlowPos;')
    .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      float glowKey = ${glow.warm ? 'smoothstep(0.45, 0.75, (diffuseColor.r - diffuseColor.b) / max(diffuseColor.r, 0.04))'
        : glow.bright ? 'smoothstep(0.06, 0.14, max(diffuseColor.r, diffuseColor.b))'
        : glow.violet ? 'smoothstep(0.1, 0.25, (min(diffuseColor.r, diffuseColor.b) - diffuseColor.g) / max(diffuseColor.b, 0.04))' : '1.0'};
      float flick = ${glow.steady ? '1.0' : '0.7 + 0.18 * sin(uGlowTime * 9.0 + vGlowPos.y * 40.0) + 0.12 * sin(uGlowTime * 23.0 + vGlowPos.x * 31.0 + vGlowPos.z * 17.0)'};
      totalEmissiveRadiance += uGlowColor * vGlow * glowKey * flick;`)
}

/** The program variant a glow compiles to; colour and strength are uniforms. */
export const glowKey = (glow) => `glow-${glow.warm}-${glow.bright}-${glow.violet}-${glow.steady}`

/** Patch every mesh under `object` that rig-kit packed with a glow mask. */
export function applyGlow(object) {
  object.traverse((o) => {
    const glow = o.isMesh && o.userData.glow
    if (!glow) return
    if (!o.geometry.attributes._glow) throw new Error(`${o.name}: userData.glow without a _glow attribute`)
    o.material.onBeforeCompile = (shader) => glowShader(shader, glow)
    o.material.customProgramCacheKey = () => glowKey(glow)
    o.material.needsUpdate = true
  })
}
