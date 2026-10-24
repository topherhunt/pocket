// The goo's look (design/pocket/systems/corruption.md "The look"): one world texture of where the goo lies, read by the ground, the plants and rocks (through lighting.patch's `goo`), and the water.

import * as THREE from 'three'
import { mulberry32 } from '../../sim/mathx.js'

export const GOO = {
  ramp: 0.12, // depth past a zone's edge (or inside its healing front) over which the cover thickens from the edge's half to full
  noise: 64, // texels in the tiling noise tile
  edge: { fine: 7, coarse: 41, amp: 0.7 }, // metres per noise tile at two scales, and how far the noise moves the cover's 0.5 edge
  vein: 13, // metres per tile of the vein pattern
  ground: { black: [0.012, 0.002, 0.004], red: [0.09, 0.005, 0.012], glow: [0.35, 0.01, 0.03], cover: 0.92 }, // linear
  stain: { tint: [0.55, 0.12, 0.14], cover: 0.85 }, // what the goo leaves of a plant's or rock's albedo: its luminance times tint
  water: { body: [0.01, 0.0, 0.003], sheen: [0.22, 0.05, 0.06] }, // linear; the sheen is what the goo keeps of the reflection: its luminance times this
  pulse: { rate: 1.7, wave: 12 }, // the veins' glow runs outward from the seed, wave radians across a zone's depth
}

const vec3 = (c) => `vec3( ${c.map((v) => v.toFixed(4)).join(', ')} )`

const COMMON = /* glsl */ `
uniform sampler2D uGooMap;
uniform sampler2D uGooNoise;
uniform vec3 uGooBox;
uniform float uGooTime;
// How much goo covers (x, z), 0..1, with a ragged edge below the map's 16 m cells; deep is 0 at a zone's edge to 1 at its seed.
float gooCover( vec2 xz, float fine, out float deep ) {
  vec2 g = texture2D( uGooMap, ( xz - uGooBox.xy ) / uGooBox.z ).rg;
  float n = texture2D( uGooNoise, xz / ${GOO.edge.coarse.toFixed(1)} ).r;
  n = mix( n, texture2D( uGooNoise, xz / ${GOO.edge.fine.toFixed(1)} ).r, 0.4 * fine );
  deep = g.g;
  return smoothstep( 0.42, 0.58, g.r + ( n - 0.5 ) * ${GOO.edge.amp.toFixed(2)} );
}`

// The ground film: x its cover, y how strongly its veins glow there, which pulses outward from the seed. Cover and pulse vary over metres and are read per vertex on the plain terrain rung, which carries no world position per fragment; the veins are centimetres wide and always read per fragment, from the interpolated xz, or vertex spacing smears them into blobs.
const FILM_FN = /* glsl */ `
vec2 gooFilm( vec2 xz ) {
  float deep;
  float goo = gooCover( xz, 1.0, deep );
  return vec2( goo, ( 0.3 + 0.7 * deep ) * ( 0.6 + 0.4 * sin( uGooTime * ${GOO.pulse.rate.toFixed(2)} - deep * ${GOO.pulse.wave.toFixed(1)} ) ) );
}`
const FILM_APPLY = (film, xz) => /* glsl */ `
{
  vec2 film = ${film};
  film.y *= smoothstep( 0.75, 0.95, texture2D( uGooNoise, ${xz} / ${GOO.vein.toFixed(1)} ).g );
  diffuseColor.rgb = mix( diffuseColor.rgb, mix( ${vec3(GOO.ground.black)}, ${vec3(GOO.ground.red)}, film.y ), film.x * ${GOO.ground.cover.toFixed(2)} );
  totalEmissiveRadiance += ${vec3(GOO.ground.glow)} * ( film.x * film.y );
}`

const STAIN = /* glsl */ `
diffuseColor.rgb = mix( diffuseColor.rgb, vec3( dot( diffuseColor.rgb, vec3( 0.3, 0.59, 0.11 ) ) ) * ${vec3(GOO.stain.tint)}, vGoo * ${GOO.stain.cover.toFixed(2)} );`

export class GooLook {
  constructor() {
    this.uniforms = {
      uGooMap: { value: blank() },
      uGooNoise: { value: noiseTile(GOO.noise) },
      uGooBox: { value: new THREE.Vector3(0, 0, 1) },
      uGooTime: { value: 0 },
    }
    this.plan = null
  }

  /** Lays the goo of planCorruption's `{ zones, grid }`, every zone uncleared; null for a room with no goo. */
  setPlan(plan) {
    this.uniforms.uGooMap.value.dispose()
    if (plan === null) {
      this.plan = null
      this.uniforms.uGooMap.value = blank()
      return
    }
    const { zones, grid } = plan, { n, cell, half } = grid
    this.plan = { zones, grid, progress: new Float32Array(zones.length), data: new Uint8Array(n * n * 2) }
    for (let k = 0; k < n * n; k++) this.plan.data[2 * k + 1] = grid.depth[k]
    const tex = new THREE.DataTexture(this.plan.data, n, n, THREE.RGFormat, THREE.UnsignedByteType)
    tex.magFilter = tex.minFilter = THREE.LinearFilter
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping
    this.uniforms.uGooMap.value = tex
    this.uniforms.uGooBox.value.set(-half, -half, n * cell)
    for (let z = 0; z < zones.length; z++) this.recede(z, 0)
  }

  /** Heals `zone` outward from its seed: the goo is gone where depth is over the front, which sweeps from depth 1 (progress 0, whole) to depth 0 (progress 1, gone). */
  recede(zone, progress) {
    const { grid, data } = this.plan
    this.plan.progress[zone] = progress
    const front = (1 + GOO.ramp) * (1 - progress)
    for (let k = 0; k < grid.zone.length; k++) {
      if (grid.zone[k] !== zone + 1) continue
      const d = grid.depth[k] / 255, over = Math.min(d, front - d)
      data[2 * k] = over < 0 || progress >= 1 ? 0 : Math.round(128 + 127 * Math.min(1, over / GOO.ramp))
    }
    this.uniforms.uGooMap.value.needsUpdate = true
  }

  update(seconds) {
    this.uniforms.uGooTime.value = seconds
  }

  /**
   * What lighting.patch's `goo` option takes: `ground` the film with its veins, `stain` a blackening of the albedo for plants and rocks, read per vertex. `build(mode, worldPosVarying)` gives the GLSL for the patch's mode.
   */
  shader(kind) {
    if (kind !== 'ground' && kind !== 'stain') throw new Error(`GooLook.shader: bad kind ${kind}`)
    const build = (mode, W) => {
      if (kind === 'stain') return { vertexDecl: `${COMMON}\nvarying float vGoo;`, vertex: (V) => `{ float gooDeep; vGoo = gooCover( ${V}.xz, 0.0, gooDeep ); }`, fragmentDecl: 'varying float vGoo;', fragment: STAIN }
      if (mode === 'fragment') return { vertexDecl: '', vertex: () => '', fragmentDecl: `${COMMON}\n${FILM_FN}`, fragment: FILM_APPLY(`gooFilm( ${W}.xz )`, `${W}.xz`) }
      return { vertexDecl: `${COMMON}\n${FILM_FN}\nvarying vec4 vGooFilm;`, vertex: (V) => `vGooFilm = vec4( gooFilm( ${V}.xz ), ${V}.xz );`, fragmentDecl: 'uniform sampler2D uGooNoise;\nvarying vec4 vGooFilm;', fragment: FILM_APPLY('vGooFilm.xy', 'vGooFilm.zw') }
    }
    return { key: `goo-${kind}`, uniforms: this.uniforms, build }
  }

  /** The water's ShaderMaterial (src/water.js), chained: an oily black film whose reflection is a dim red sheen. */
  patchWater(material) {
    const prev = material.onBeforeCompile, prevKey = material.customProgramCacheKey, self = this
    material.onBeforeCompile = (shader, renderer) => {
      if (prev) prev.call(material, shader, renderer)
      Object.assign(shader.uniforms, self.uniforms)
      shader.fragmentShader = inject(`${COMMON}\n${shader.fragmentShader}`, 'vec3 color = mix( body, refl, mirror );', `
        { float gooDeep; float goo = gooCover( vWorldPos.xz, 1.0, gooDeep );
          color = mix( color, mix( ${vec3(GOO.water.body)}, dot( refl, vec3( 0.3, 0.59, 0.11 ) ) * ${vec3(GOO.water.sheen)}, mirror ), goo ); }`)
    }
    material.customProgramCacheKey = () => `goo-water|${prevKey.call(material)}`
    material.needsUpdate = true
  }
}

/** `src` with `code` after its one `anchor`; throws when the anchor is missing, since a shader that silently skips the goo looks clean. */
export function inject(src, anchor, code) {
  if (!src.includes(anchor)) throw new Error(`goo: no ${anchor} in the shader`)
  return src.replace(anchor, `${anchor}\n${code}`)
}

// One clean texel: the goo map wherever no zones are planned.
function blank() {
  const tex = new THREE.DataTexture(new Uint8Array(2), 1, 1, THREE.RGFormat, THREE.UnsignedByteType)
  tex.needsUpdate = true
  return tex
}

// A size² tile of periodic value noise: R two octaves of smooth noise for the edge, G its ridges sharpened into veins.
function noiseTile(size) {
  const rand = mulberry32(0x6005)
  const lattice = (period) => Float32Array.from({ length: period * period }, rand)
  const smooth = (L, period, u, v) => {
    const x = (u * period) / size, y = (v * period) / size
    const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j
    const at = (a, b) => L[((b % period) * period) + (a % period)]
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy)
    return (at(i, j) * (1 - sx) + at(i + 1, j) * sx) * (1 - sy) + (at(i, j + 1) * (1 - sx) + at(i + 1, j + 1) * sx) * sy
  }
  const a8 = lattice(8), a16 = lattice(16), b8 = lattice(8), b16 = lattice(16)
  const data = new Uint8Array(size * size * 2)
  for (let v = 0; v < size; v++) for (let u = 0; u < size; u++) {
    const edge = (smooth(a8, 8, u, v) * 2 + smooth(a16, 16, u, v)) / 3
    const ridge = 1 - Math.abs(2 * ((smooth(b8, 8, u, v) * 2 + smooth(b16, 16, u, v)) / 3) - 1)
    data[2 * (v * size + u)] = Math.round(255 * edge)
    data[2 * (v * size + u) + 1] = Math.round(255 * ridge ** 6)
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGFormat, THREE.UnsignedByteType)
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.magFilter = THREE.LinearFilter
  tex.minFilter = THREE.LinearMipmapLinearFilter
  tex.generateMipmaps = true
  tex.needsUpdate = true
  return tex
}
