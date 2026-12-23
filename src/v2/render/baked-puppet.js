// ---------------------------------------------------------------------------
// THE BAKED PUPPET: Puppet's API over every clip pre-sampled into a texture, so
// every creature of one look and tier is ONE InstancedMesh draw, skinned in
// the vertex shader from a per-instance (row, row, blend). No mixer, no bone
// texture upload, no per-animal draw. Given up against Puppet: foot IK, clip
// crossfades, and the solvers (wild strider head turn), which
// `solverStub` stands in for. design/27-creature-pipeline.md §Baked
// puppets has the layout and the swap.
// ---------------------------------------------------------------------------

import THREE from '../../three-instance.js'
import { Puppet, cloneBones, lodFadeS, poseSphere } from './puppet.js'
import { TIER_TINTS, tierTintOn } from './critters.js'
import { mulberry32 } from '../../sim/mathx.js'
import { hash32, keyHash } from '../../sim/score.js'

// Samples per second of clip, lowered per skeleton until its rows fit MAX_ROWS.
const FPS = 30
const MAX_ROWS = 4096
const MODE_KEY = 'v2.puppets'
const IDENTITY = new THREE.Matrix4()

/** 'baked' or 'skinned': `?puppets=` wins and is remembered, then the remembered one, then baked. */
function readMode() {
  if (typeof location === 'undefined') return 'baked'
  const asked = new URLSearchParams(location.search).get('puppets')
  if (asked !== null) {
    if (asked !== 'baked' && asked !== 'skinned') throw new Error(`?puppets= is baked or skinned, not ${asked}`)
    localStorage.setItem(MODE_KEY, asked)
    return asked
  }
  return localStorage.getItem(MODE_KEY) === 'skinned' ? 'skinned' : 'baked'
}

let mode = readMode()

export function puppetMode() { return mode }

/** Which kind makePuppet builds from now on; remembered in the browser. Pools already built keep theirs. */
export function setPuppetMode(next) {
  if (next !== 'baked' && next !== 'skinned') throw new Error(`setPuppetMode: ${next}`)
  mode = next
  if (typeof location !== 'undefined') localStorage.setItem(MODE_KEY, next)
}

/** A layer's pool puppet: baked or skinned by puppetMode(). Measuring and photographing puppets stay `new Puppet`. */
export function makePuppet(asset, mats, opts) {
  return mode === 'baked' ? new BakedPuppet(asset, mats, opts) : new Puppet(asset, mats, opts)
}

/** What a baked body wears where a skinned one carries a solver: every call a no-op, `look` there to be written. */
export function solverStub() {
  return { look: { yaw: 0, pitch: 0, roll: 0 }, then: null, start() {}, steer() {}, set() {}, restore() {}, solve() {}, reset() {} }
}

/**
 * A creature's own colour from `rand`, for a baked puppet's `tint`: a multiplier
 * on its texture, any hue at a light saturation, its channel mean in
 * [0.85, 1.2] so no roll reads as lit differently. It rides the instance colour,
 * so it costs no draw; a skinned puppet has nowhere to wear it (puppet.js
 * makePuppetMaterials says why).
 */
export function rollTint(rand, out = new THREE.Color()) {
  const hue = rand(), s = 0.3 + 0.35 * rand(), v = 0.85 + 0.35 * rand()
  out.setHSL(hue, 1, 0.5)
  out.setRGB(1 - s + s * out.r, 1 - s + s * out.g, 1 - s + s * out.b)
  return out.multiplyScalar((3 * v) / (out.r + out.g + out.b))
}

/**
 * A roll like rollTint's kept to a species' natural range: anywhere along `path`,
 * linear RGB multipliers on its texture walked end to end, brightness spread
 * `spread` either way.
 */
export function tintRange(path, spread = 0.08) {
  const cols = path.map((c) => new THREE.Color().setRGB(...c))
  return (rand, out) => {
    const t = rand() * (cols.length - 1), i = Math.min(Math.floor(t), cols.length - 2)
    return out.copy(cols[i]).lerp(cols[i + 1], t - i).multiplyScalar(1 - spread + 2 * spread * rand())
  }
}

/** A baked puppet taken for the creature keyed `key` wears its `roll` (rollTint, a tintRange) seeded by that key, so every peer and every visit agree; a skinned one is left white. */
export function tintFor(puppet, key, roll) {
  if (puppet.baked) tintOf(key, roll, puppet.tint)
}

/** The colour `roll` gives the creature keyed `key`, into `out`: what tintFor dresses its baked puppet in. */
export function tintOf(key, roll, out) {
  roll(mulberry32(hash32(keyHash(key), 0x71a7)), out)
  return out
}

// ---------------------------------------------------------------------------
// THE BAKE, once per skeleton. Each clip is n+1 rows at duration/n apart, the
// last row the clip's end, so a sample between two rows never wraps. A row is
// three texels a bone: the top three rows of bone.matrixWorld x boneInverse.
// `world` keeps the bones' own creature-space matrices on the CPU for the
// layers that read a bone (a saddle, a wrist, a grip).
// ---------------------------------------------------------------------------
const vats = new WeakMap()

function vatFor(asset) {
  let v = vats.get(asset.skeleton)
  if (!v) {
    v = bakeVat(asset)
    vats.set(asset.skeleton, v)
    // Off the GPU with the tiers; the data stays, so a later draw re-uploads it.
    asset.tiers[0].addEventListener('dispose', () => v.texture.dispose())
  } else if (v.clips.size !== asset.clips.length || asset.clips.some((c) => v.clips.get(c.name)?.duration !== c.duration)) {
    throw new Error('BakedPuppet: two assets share a skeleton but not their clips')
  }
  return v
}

function bakeVat(asset) {
  const t0 = performance.now()
  const src = asset.skeleton
  const copies = new Map()
  const rig = cloneBones(asset.root, copies)
  const bones = src.bones.map((b) => {
    const c = copies.get(b)
    if (!c) throw new Error(`BakedPuppet: bone ${b.name} is not under the root`)
    return c
  })
  const nb = bones.length
  let fps = FPS
  const rowCount = (f) => asset.clips.reduce((s, c) => s + Math.max(1, Math.ceil(c.duration * f)) + 1, 0)
  while (rowCount(fps) > MAX_ROWS && fps > 1) fps--
  const rows = rowCount(fps)
  if (rows > MAX_ROWS) throw new Error(`BakedPuppet: ${rows} rows of clip at 1 fps`)

  rig.updateMatrixWorld(true)
  const feet = asset.legs ? restFeet(rig, asset.legs) : null

  const world = new Float32Array(rows * nb * 16)
  const data = new Float32Array(rows * nb * 12)
  const mixer = new THREE.AnimationMixer(rig)
  const clips = new Map()
  const m = new THREE.Matrix4()
  let row = 0
  for (const clip of asset.clips) {
    const n = Math.max(1, Math.ceil(clip.duration * fps))
    clips.set(clip.name, { start: row, n, duration: clip.duration })
    mixer.stopAllAction()
    const action = mixer.clipAction(clip).reset().play()
    for (let f = 0; f <= n; f++, row++) {
      action.time = (clip.duration * f) / n
      mixer.update(0)
      rig.updateMatrixWorld(true)
      for (let j = 0; j < nb; j++) {
        bones[j].matrixWorld.toArray(world, (row * nb + j) * 16)
        m.multiplyMatrices(bones[j].matrixWorld, src.boneInverses[j])
        const e = m.elements, o = (row * nb + j) * 12
        // Rows of the column-major 4x4: the shader rebuilds it with transpose().
        data[o] = e[0]; data[o + 1] = e[4]; data[o + 2] = e[8]; data[o + 3] = e[12]
        data[o + 4] = e[1]; data[o + 5] = e[5]; data[o + 6] = e[9]; data[o + 7] = e[13]
        data[o + 8] = e[2]; data[o + 9] = e[6]; data[o + 10] = e[10]; data[o + 11] = e[14]
      }
    }
  }
  mixer.stopAllAction()
  mixer.uncacheRoot(rig)

  const texture = new THREE.DataTexture(data, nb * 3, rows, THREE.RGBAFormat, THREE.FloatType)
  texture.minFilter = texture.magFilter = THREE.NearestFilter
  texture.generateMipmaps = false
  texture.needsUpdate = true
  const v = { texture, uVat: { value: texture }, world, nb, rows, fps, clips, feet, sphere: poseSphere(asset.tiers), names: src.bones.map((b) => b.name) }
  console.log(`[baked-puppet] ${nb} bones x ${rows} rows at ${fps} fps in ${(performance.now() - t0).toFixed(0)} ms`)
  return v
}

/** Each leg's last joint at rest, creature space -- FootIK's `feet`, for a layer to read the ground under. */
function restFeet(rig, legs) {
  const byName = new Map()
  rig.traverse((b) => byName.set(b.name, b))
  const p = new THREE.Vector3()
  return legs.map((l) => {
    const name = THREE.PropertyBinding.sanitizeNodeName(l.chain[l.chain.length - 1])
    const b = byName.get(name)
    if (!b) throw new Error(`BakedPuppet: no bone named ${name}`)
    p.setFromMatrixPosition(b.matrixWorld)
    return { x: p.x, z: p.z }
  })
}

/** The (row, row, blend) of `clip` at `time`, into `out`. */
function rowsAt(clip, time, out) {
  const f = clip.duration > 0 ? (time / clip.duration) * clip.n : 0
  const r0 = Math.min(Math.floor(f), clip.n)
  out[0] = clip.start + r0
  out[1] = clip.start + Math.min(r0 + 1, clip.n)
  out[2] = f - r0
  return out
}

// ---------------------------------------------------------------------------
// THE SHADER. Three's skinning chunks, fed from the texture instead of the
// bone uniforms; the program is otherwise the settled material's, lighting
// patch and all. USE_SKINNING is never defined, so skinIndex and skinWeight
// are declared here. aVat is (start + n * 4096, negative to hold the end,
// frame at t0, frames a second, t0) and aMove (creature-space m/s, rad/s)
// since t0 against uClock: a coasting body (BakedPuppet.coast) plays and
// walks with no CPU write; every other body writes a still frame and zeros.
// ---------------------------------------------------------------------------
const VAT_PARS = /* glsl */ `
uniform highp sampler2D uVat;
uniform float uClock;
attribute vec4 skinIndex;
attribute vec4 skinWeight;
attribute vec4 aVat;
attribute vec4 aMove;
int vatA;
int vatB;
float vatS;
mat3 vatTurn;
vec3 vatGo;
void vatBegin() {
  float p = abs( aVat.x ), n = floor( p / 4096.0 ), start = p - n * 4096.0, t = uClock - aVat.w;
  float f = aVat.y + aVat.z * t;
  f = aVat.x < 0.0 ? clamp( f, 0.0, n ) : mod( f, n );
  float r = min( floor( f ), n );
  vatA = int( start + r );
  vatB = int( start + min( r + 1.0, n ) );
  vatS = f - r;
  float c = cos( aMove.w * t ), s = sin( aMove.w * t );
  vatTurn = mat3( c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c );
  vatGo = aMove.xyz * t;
}
mat4 vatBone( float i ) {
  int x = int( i + 0.5 ) * 3;
  vec4 r0 = mix( texelFetch( uVat, ivec2( x, vatA ), 0 ), texelFetch( uVat, ivec2( x, vatB ), 0 ), vatS );
  vec4 r1 = mix( texelFetch( uVat, ivec2( x + 1, vatA ), 0 ), texelFetch( uVat, ivec2( x + 1, vatB ), 0 ), vatS );
  vec4 r2 = mix( texelFetch( uVat, ivec2( x + 2, vatA ), 0 ), texelFetch( uVat, ivec2( x + 2, vatB ), 0 ), vatS );
  return transpose( mat4( r0, r1, r2, vec4( 0.0, 0.0, 0.0, 1.0 ) ) );
}
`
const VAT_BASE = /* glsl */ `
vatBegin();
mat4 boneMatX = vatBone( skinIndex.x );
mat4 boneMatY = vatBone( skinIndex.y );
mat4 boneMatZ = vatBone( skinIndex.z );
mat4 boneMatW = vatBone( skinIndex.w );
`
const VAT_NORMAL = /* glsl */ `
mat4 skinMatrix = skinWeight.x * boneMatX + skinWeight.y * boneMatY + skinWeight.z * boneMatZ + skinWeight.w * boneMatW;
objectNormal = vatTurn * vec4( skinMatrix * vec4( objectNormal, 0.0 ) ).xyz;
`
const VAT_SKIN = /* glsl */ `
{
  vec4 v = vec4( transformed, 1.0 );
  transformed = vatTurn * ( boneMatX * v * skinWeight.x + boneMatY * v * skinWeight.y + boneMatZ * v * skinWeight.z + boneMatW * v * skinWeight.w ).xyz + vatGo;
}
`

// ---------------------------------------------------------------------------
// VARIETY (design/pocket/peoples/variety.md). A look whose settled material
// given `varyMaterial` recolours its texture per instance: a mask column of
// the vary atlas splits skin, hair, cloth and accent (tribes-game recolor.ts's
// code), each region takes its instance colour at the painted brightness, and
// the instance's layer index picks a column of overlay strokes (beard, freckles,
// grime...) painted in the same UV space. Per instance: aVaryA/B/C pack the four
// colours, instanceColor the tint with the layer index added to its red. 16 vertex attributes in all, Chromium's
// WebGL cap -- another per-instance channel needs one of these repacked.
// ---------------------------------------------------------------------------
/** The tint's red stays under this, so a layer index rides above it in the same channel. */
const VARY_LAYER_STEP = 8
const VARY_VERTEX_PARS = /* glsl */ `
attribute vec4 aVaryA;
attribute vec4 aVaryB;
attribute vec4 aVaryC;
varying vec4 vVaryA;
varying vec4 vVaryB;
varying vec4 vVaryC;
`
const VARY_FRAGMENT_PARS = (columns) => /* glsl */ `
uniform sampler2D uVary;
uniform vec4 uRegionLuma;
varying vec4 vVaryA;
varying vec4 vVaryB;
varying vec4 vVaryC;
const float VARY_COLUMNS = ${columns.toFixed(1)};
const float VARY_LAYER_STEP = ${VARY_LAYER_STEP.toFixed(1)};
`
// The map has been sampled by now. The instance colour is the tint with the layer added to its red in steps of VARY_LAYER_STEP: the tint multiplies the recoloured result, the layer picks the overlay.
const VARY_FRAGMENT = /* glsl */ `
{
  float layer = floor( vColor.r / VARY_LAYER_STEP );
  vec3 lit = vec3( vColor.r - layer * VARY_LAYER_STEP, vColor.gb );
  vec2 vu = vec2( clamp( vMapUv.x, 0.002, 0.998 ), vMapUv.y );
  vec3 rm = texture2D( uVary, vec2( vu.x / VARY_COLUMNS, vu.y ) ).rgb;
  vec4 w = vec4( rm.r * ( 1.0 - rm.g ), rm.g * ( 1.0 - rm.r ), rm.b, rm.r * rm.g );
  vec3 skin = vVaryA.rgb;
  vec3 hair = vec3( vVaryA.a, vVaryB.rg );
  vec3 cloth = vec3( vVaryB.ba, vVaryC.r );
  vec3 accent = vVaryC.gba;
  float luma = dot( diffuseColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) );
  vec3 tint = w.x * skin / uRegionLuma.x + w.y * hair / uRegionLuma.y + w.z * cloth / uRegionLuma.z + w.w * accent / uRegionLuma.w;
  diffuseColor.rgb = mix( diffuseColor.rgb, luma * tint, min( 1.0, w.x + w.y + w.z + w.w ) );
  if ( layer > 0.5 ) {
    vec4 s = texture2D( uVary, vec2( ( layer + vu.x ) / VARY_COLUMNS, vu.y ) );
    // A grey overlay texel is the head's hair colour at that brightness (a beard).
    if ( abs( s.r - s.g ) < 0.005 && abs( s.g - s.b ) < 0.005 ) s.rgb = hair * s.r;
    diffuseColor.rgb = mix( diffuseColor.rgb, s.rgb, s.a );
  }
  diffuseColor.rgb *= lit;
}
`
// A wardrobe's skin replaces the painted atlas whole; the layer index picks it from the array.
const SKIN_FRAGMENT = /* glsl */ `
{
  float layer = floor( vColor.r / VARY_LAYER_STEP );
  vec3 lit = vec3( vColor.r - layer * VARY_LAYER_STEP, vColor.gb );
  diffuseColor.rgb = texture( uSkins, vec3( vMapUv, layer ) ).rgb * lit;
}
`

/**
 * The splice. `fade` adds the per-instance dissolve: puppet.js `dissolve` with
 * (cut, side) from `aFade`; a settled body writes (1, 1), which never discards.
 * An unlit material compiles its normal chunks only
 * under USE_ENVMAP, so `lit` false fetches the bones at the skinning instead.
 * `vary` (varyMaterial's record) adds the per-instance recolour.
 */
function vatSplice(shader, uVat, fade, lit = true, vary = null) {
  shader.uniforms.uVat = uVat
  shader.uniforms.uClock = uClock
  const swap = (src, chunk, by) => {
    if (!src.includes(chunk)) throw new Error(`BakedPuppet: the shader has no ${chunk}`)
    return src.replace(chunk, by)
  }
  let vs = shader.vertexShader
  vs = swap(vs, '#include <common>', `#include <common>\n${VAT_PARS}${fade ? 'attribute vec2 aFade;\nvarying vec2 vFade;\n' : ''}${vary ? VARY_VERTEX_PARS : ''}`)
  vs = swap(vs, '#include <skinbase_vertex>', lit ? VAT_BASE : '')
  vs = swap(vs, '#include <skinnormal_vertex>', lit ? VAT_NORMAL : '')
  vs = swap(vs, '#include <skinning_vertex>', (lit ? '' : VAT_BASE) + VAT_SKIN + (fade ? 'vFade = aFade;\n' : '') + (vary ? 'vVaryA = aVaryA;\nvVaryB = aVaryB;\nvVaryC = aVaryC;\n' : ''))
  shader.vertexShader = vs
  if (vary) {
    shader.uniforms.uVary = vary.uVary
    shader.uniforms.uRegionLuma = vary.uRegionLuma
    let fs = shader.fragmentShader
    if (vary.skins) shader.uniforms.uSkins = vary.skins.uSkins
    fs = swap(fs, '#include <common>', `#include <common>\n${VARY_FRAGMENT_PARS(vary.columns)}${vary.skins ? 'uniform highp sampler2DArray uSkins;\n' : ''}`)
    fs = swap(fs, '#include <color_fragment>', vary.skins ? SKIN_FRAGMENT : VARY_FRAGMENT)
    shader.fragmentShader = fs
  }
  if (fade) {
    let fs = shader.fragmentShader
    fs = swap(fs, '#include <common>', '#include <common>\nvarying vec2 vFade;')
    fs = swap(
      fs,
      '#include <clipping_planes_fragment>',
      '#include <clipping_planes_fragment>\n' +
        '{\n' +
        '\tfloat ign = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) );\n' +
        '\tif ( ( ign < vFade.x ? 1.0 : -1.0 ) * vFade.y < 0.0 ) discard;\n' +
        '}'
    )
    shader.fragmentShader = fs
  }
}

// ---------------------------------------------------------------------------
// LOOKS AND BATCHES. A look is a settled material's baked twin, built from it
// and following it: its onBeforeCompile runs first, its program key prefixes
// the twin's, and a recompile of it (lighting flips bump its version)
// recompiles the twin. Colour is white on the twin and rides each instance
// (plain.color x puppet.tint). A batch is one InstancedMesh: one look, one tier
// geometry; settled and dissolving bodies share it, the dissolve riding aFade.
// ---------------------------------------------------------------------------
export const bakedRoot = new THREE.Object3D()
bakedRoot.name = 'baked-puppets'
bakedRoot.updateMatrixWorld = function (force) {
  THREE.Object3D.prototype.updateMatrixWorld.call(this, force)
  flushBaked()
}

const looks = new Map() // plain -> look
const varies = new WeakMap() // plain -> { uVary, uRegionLuma, columns, skins }, the materials that recolour per instance

/**
 * Makes `plain` recolour per instance (see VARIETY above). `texture` is the vary atlas, `columns` its tile count (mask, then the layers), `luma` the mean linear brightness of the painted texture under each mask region (tools/peoples/paint-variety.mjs). Every puppet worn through `plain` then carries a `paint`. With `wardrobe` (humans.js loadWardrobe) a puppet's `paint.layer` is its skin's index in the wardrobe instead, and the colours do nothing.
 */
export function varyMaterial(plain, { texture, columns, luma }, wardrobe = null) {
  if (looks.has(plain)) throw new Error('varyMaterial: the material is already in use')
  varies.set(plain, { uVary: { value: texture }, uRegionLuma: { value: new THREE.Vector4(...luma) }, columns, skins: wardrobe && { uSkins: { value: wardrobe.texture } } })
}

/**
 * An unlit material over `map` wearing one paint at a time (the VARIETY splice with its colours as uniforms), for photographing a far card of a varied look. `wear(paint)` takes a puppet's `paint`; the same material is worn again for the next look.
 */
export function varyFlat(map, { texture, columns, luma }) {
  const u = {
    uVary: { value: texture }, uRegionLuma: { value: new THREE.Vector4(...luma) },
    uVaryA: { value: new THREE.Vector4() }, uVaryB: { value: new THREE.Vector4() }, uVaryC: { value: new THREE.Vector4() }, uVaryTint: { value: new THREE.Vector3(1, 1, 1) },
  }
  const material = new THREE.MeshBasicMaterial({ map, toneMapped: false })
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform vec4 uVaryA;\nuniform vec4 uVaryB;\nuniform vec4 uVaryC;\nuniform vec3 uVaryTint;\n#define vVaryA uVaryA\n#define vVaryB uVaryB\n#define vVaryC uVaryC\n#define vColor uVaryTint\nuniform sampler2D uVary;\nuniform vec4 uRegionLuma;\nconst float VARY_COLUMNS = ${columns.toFixed(1)};\nconst float VARY_LAYER_STEP = ${VARY_LAYER_STEP.toFixed(1)};`)
      .replace('#include <color_fragment>', VARY_FRAGMENT)
  }
  material.customProgramCacheKey = () => 'vary-flat'
  const wear = ({ skin: s, hair: h, cloth: c, accent: a, layer }) => {
    u.uVaryA.value.set(s.r, s.g, s.b, h.r)
    u.uVaryB.value.set(h.g, h.b, c.r, c.g)
    u.uVaryC.value.set(c.b, a.r, a.g, a.b)
    u.uVaryTint.value.set(1 + layer * VARY_LAYER_STEP, 1, 1)
  }
  return { material, wear }
}

/** A puppet's per-instance variety: the four region colours (linear) and the overlay layer, 0 for none. */
export function newPaint() {
  return { skin: new THREE.Color(1, 1, 1), hair: new THREE.Color(1, 1, 1), cloth: new THREE.Color(1, 1, 1), accent: new THREE.Color(1, 1, 1), layer: 0 }
}
const tintLooks = new Map() // vat -> look, the tier-tint row's
const active = new Set()

// The coasting clock: uClock is `clock` less an epoch moved up every REBASE_S, so float32 keeps millisecond steps; a move rewrites every coasting body's t0 once.
const REBASE_S = 256
let clock = 0, epoch = 0
const uClock = { value: 0 }

/** The clock coasting bodies (BakedPuppet.coast) are reckoned on, set once a frame before the scene draws. */
export function setBakedClock(seconds) {
  clock = seconds
  if (seconds - epoch > REBASE_S || seconds < epoch) epoch = seconds
  uClock.value = clock - epoch
}

function twin(plain, vat) {
  const m = new plain.constructor()
  m.copy(plain)
  m.color.set(0xffffff)
  m.onBeforeCompile = (shader, renderer) => {
    plain.onBeforeCompile(shader, renderer)
    vatSplice(shader, vat.uVat, true, true, varies.get(plain) ?? null)
  }
  m.customProgramCacheKey = () => `${plain.customProgramCacheKey()}|vat-fade${varies.has(plain) ? '-vary' : ''}`
  return m
}

function lookFor(plain, vat) {
  let look = looks.get(plain)
  if (look) {
    if (look.vat !== vat) throw new Error('BakedPuppet: one settled material is worn by two skeletons')
    return look
  }
  look = { plain, vat, vary: varies.has(plain), fade: true, version: plain.version, material: twin(plain, vat), batches: new Map() }
  looks.set(plain, look)
  plain.addEventListener('dispose', () => {
    dropLook(look)
    looks.delete(plain)
    for (const p of active) if (p.mats.plain === plain) active.delete(p)
  })
  return look
}

function tintLookFor(vat) {
  let look = tintLooks.get(vat)
  if (!look) {
    const m = new THREE.MeshBasicMaterial({ color: 0xffffff })
    m.onBeforeCompile = (shader) => vatSplice(shader, vat.uVat, false, false)
    m.customProgramCacheKey = () => 'tier-tint|vat'
    look = { plain: null, vat, vary: false, fade: false, material: m, batches: new Map() }
    tintLooks.set(vat, look)
  }
  return look
}

function dropLook(look) {
  for (const b of look.batches.values()) dropBatch(b)
  look.batches.clear()
  look.material.dispose()
}

function dropBatch(b) {
  b.mesh.removeFromParent()
  b.mesh.dispose()
  b.geometry.dispose()
}

/** The batch drawing `geometry` through `look`. */
function batchFor(look, geometry) {
  let b = look.batches.get(geometry)
  if (!b) {
    b = makeBatch(geometry, look.material, look.fade, look.vary, 32)
    look.batches.set(geometry, b)
    geometry.addEventListener('dispose', () => {
      if (look.batches.get(geometry) !== b) return
      look.batches.delete(geometry)
      dropBatch(b)
    })
  }
  return b
}

function makeBatch(tier, material, fade, vary, cap) {
  const geometry = new THREE.BufferGeometry()
  geometry.setIndex(tier.index)
  for (const name in tier.attributes) geometry.setAttribute(name, tier.attributes[name])
  // A wild strider's bare tier is its full one drawn short of the tack: dropped here, every wild one wears a saddle.
  geometry.setDrawRange(tier.drawRange.start, tier.drawRange.count)
  const b = { geometry, material, fade, vary, cap: 0, n: 0, mesh: null, vat: null, move: null, fadeAttr: null, varyAttrs: null, dirty: 0 }
  grow(b, cap)
  return b
}

function grow(b, cap) {
  if (b.mesh) { b.mesh.removeFromParent(); b.mesh.dispose() }
  const dyn = (n, size) => new THREE.InstancedBufferAttribute(new Float32Array(n * size), size).setUsage(THREE.DynamicDrawUsage)
  b.cap = cap
  b.dirty = DIRTY_ALL
  b.vat = dyn(cap, 4)
  b.geometry.setAttribute('aVat', b.vat)
  b.move = dyn(cap, 4)
  b.geometry.setAttribute('aMove', b.move)
  if (b.fade) {
    b.fadeAttr = dyn(cap, 2)
    b.geometry.setAttribute('aFade', b.fadeAttr)
  }
  if (b.vary) {
    b.varyAttrs = ['aVaryA', 'aVaryB', 'aVaryC'].map((name) => {
      const a = dyn(cap, 4)
      b.geometry.setAttribute(name, a)
      return a
    })
  }
  const mesh = new THREE.InstancedMesh(b.geometry, b.material, cap)
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  mesh.instanceColor = dyn(cap, 3)
  // Instances are culled one by one in flushBaked; the mesh's bounds are one rest body's.
  mesh.frustumCulled = false
  mesh.count = 0
  mesh.visible = false
  mesh.name = 'baked-puppet'
  b.mesh = mesh
  bakedRoot.add(mesh)
}

const _rows = [0, 0, 0]
// Which of a batch's buffers a frame changed; an unchanged one is not re-uploaded (a standing or coasting townsman's matrix, colour, clip and move repeat).
const D_MATRIX = 1, D_COLOR = 2, D_VAT = 4, D_FADE = 8, D_VARY = 16, D_MOVE = 32, DIRTY_ALL = 63
const _m16 = new Float32Array(16)
const f32 = Math.fround
const _col = new THREE.Color()
const _vary = new Float32Array(12)
const _vat = [0, 0, 0, 0]
const STILL = [0, 0, 0, 0]
const touched = new Set()

/** p's aVat (see THE SHADER), into `out`: a coasting body's clip from its t0 on, any other's frame now. Rows stay under MAX_ROWS = 4096, so start + n * 4096 is exact in a float. */
function vatOf(p, out) {
  const a = p.current, clip = a ? a._clip : p._rest
  const perS = clip.duration > 0 ? clip.n / clip.duration : 0
  out[0] = (clip.start + clip.n * 4096) * (p.coasting && !a.once ? 1 : -1)
  out[1] = (a ? a.time : 0) * perS
  out[2] = p.coasting ? p.mixer.timeScale * a.timeScale * perS : 0
  out[3] = p.coasting ? p.t0 - epoch : 0
  return out
}

/** `v`'s four floats into instance `i` of `attr`, flagging `flag` in b.dirty if any changed. */
function put4(b, attr, i, v, flag) {
  const a = attr.array, o = i * 4
  if (a[o] === f32(v[0]) && a[o + 1] === f32(v[1]) && a[o + 2] === f32(v[2]) && a[o + 3] === f32(v[3])) return
  a[o] = v[0]; a[o + 1] = v[1]; a[o + 2] = v[2]; a[o + 3] = v[3]
  b.dirty |= flag
}

function put(b, matrix, vat, move, color, cut, side, paint) {
  if (b.n === b.cap) {
    const keep = { m: b.mesh.instanceMatrix.array.slice(0, b.n * 16), c: b.mesh.instanceColor.array.slice(0, b.n * 3), v: b.vat.array.slice(0, b.n * 4), mv: b.move.array.slice(0, b.n * 4), f: b.fadeAttr?.array.slice(0, b.n * 2), y: b.varyAttrs?.map((a) => a.array.slice(0, b.n * 4)) }
    grow(b, b.cap * 2)
    b.mesh.instanceMatrix.array.set(keep.m)
    b.mesh.instanceColor.array.set(keep.c)
    b.vat.array.set(keep.v)
    b.move.array.set(keep.mv)
    if (b.fade) b.fadeAttr.array.set(keep.f)
    if (b.vary) keep.y.forEach((k, j) => b.varyAttrs[j].array.set(k))
  }
  const i = b.n++
  matrix.toArray(_m16)
  const ma = b.mesh.instanceMatrix.array
  for (let k = 0; k < 16; k++) if (ma[i * 16 + k] !== _m16[k]) { ma.set(_m16, i * 16); b.dirty |= D_MATRIX; break }
  const ca = b.mesh.instanceColor.array
  if (ca[i * 3] !== f32(color.r) || ca[i * 3 + 1] !== f32(color.g) || ca[i * 3 + 2] !== f32(color.b)) {
    ca[i * 3] = color.r; ca[i * 3 + 1] = color.g; ca[i * 3 + 2] = color.b
    b.dirty |= D_COLOR
  }
  put4(b, b.vat, i, vat, D_VAT)
  put4(b, b.move, i, move, D_MOVE)
  if (b.fade) {
    const fa = b.fadeAttr.array
    if (fa[i * 2] !== f32(cut) || fa[i * 2 + 1] !== f32(side)) {
      fa[i * 2] = cut; fa[i * 2 + 1] = side
      b.dirty |= D_FADE
    }
  }
  if (b.vary) {
    const { skin: s, hair: h, cloth: c, accent: a } = paint
    _vary[0] = s.r; _vary[1] = s.g; _vary[2] = s.b; _vary[3] = h.r; _vary[4] = h.g; _vary[5] = h.b
    _vary[6] = c.r; _vary[7] = c.g; _vary[8] = c.b; _vary[9] = a.r; _vary[10] = a.g; _vary[11] = a.b
    for (let j = 0; j < 3; j++) {
      const va4 = b.varyAttrs[j].array
      for (let k = 0; k < 4; k++) if (va4[i * 4 + k] !== _vary[j * 4 + k]) { for (let q = 0; q < 4; q++) va4[i * 4 + q] = _vary[j * 4 + q]; b.dirty |= D_VARY; break }
    }
  }
  touched.add(b)
}

/** True if `o` and every ancestor are visible and the chain ends in a scene. */
function drawn(o) {
  for (; o; o = o.parent) {
    if (!o.visible) return false
    if (o.isScene) return true
  }
  return false
}

const live = new Set()

// The camera the bodies are culled against (cullBakedTo); none, every body is drawn.
let view = null
// The sphere's growth for a frame's head turn (rad, times its distance) and travel (m). In the headset the flush runs before three poses this frame's eyes, so the test is against the last frame's: three leaves both eyes' union on the camera after each render.
const CULL_TURN = 0.15, CULL_PAD = 0.5
const _frustum = new THREE.Frustum()
const _pv = new THREE.Matrix4()
const _sphere = new THREE.Sphere()
const _eye = new THREE.Vector3()

/** Cull each baked body against `camera`'s frustum from now on; null draws every one. */
export function cullBakedTo(camera) { view = camera }

function inView(p) {
  _sphere.copy(p.vat.sphere).applyMatrix4(p.group.matrixWorld)
  if (p.coasting) _sphere.center.addScaledVector(p.vel, clock - p.t0)
  _sphere.radius += CULL_PAD + CULL_TURN * _sphere.center.distanceTo(_eye)
  return _frustum.intersectsSphere(_sphere)
}

/** Every active baked puppet into its batches. bakedRoot runs this inside the scene's matrix pass; a check script may call it itself. */
export function flushBaked() {
  for (const b of live) b.n = 0
  touched.clear()
  for (const look of looks.values()) {
    if (look.version !== look.plain.version) {
      look.version = look.plain.version
      look.material.map = look.plain.map
      look.material.needsUpdate = true
    }
  }
  const tint = tierTintOn()
  if (view) {
    _frustum.setFromProjectionMatrix(_pv.multiplyMatrices(view.projectionMatrix, view.matrixWorldInverse))
    _eye.setFromMatrixPosition(view.matrixWorld)
  }
  for (const p of active) {
    if (p.done) { active.delete(p); continue }
    if (!drawn(p.group)) continue
    p.group.updateWorldMatrix(true, false)
    if (view && !inView(p)) continue
    vatOf(p, _vat)
    const move = p.coasting ? p.move : STILL
    const settled = p.fade >= 1
    if (tint) {
      if (p.to < 0) continue
      put(batchFor(tintLookFor(p.vat), p.meshes[p.to].geometry), p.group.matrixWorld, _vat, move, TIER_TINTS[p.to].color, 1, 1, null)
      continue
    }
    const look = lookFor(p.mats.plain, p.vat)
    _col.copy(p.mats.plain.color).multiply(p.tint)
    if (look.vary) _col.r += p.paint.layer * VARY_LAYER_STEP
    if (p.to >= 0) put(batchFor(look, p.meshes[p.to].geometry), p.group.matrixWorld, _vat, move, _col, settled ? 1 : p.fade, 1, p.paint)
    if (!settled && p.from >= 0) put(batchFor(look, p.meshes[p.from].geometry), p.group.matrixWorld, _vat, move, _col, p.fade, -1, p.paint)
  }
  for (const b of live) if (!touched.has(b)) { b.mesh.count = 0; b.mesh.visible = false }
  for (const b of touched) {
    b.mesh.count = b.n
    b.mesh.visible = true
    if (b.dirty & D_MATRIX) b.mesh.instanceMatrix.needsUpdate = true
    if (b.dirty & D_COLOR) b.mesh.instanceColor.needsUpdate = true
    if (b.dirty & D_VAT) b.vat.needsUpdate = true
    if (b.dirty & D_MOVE) b.move.needsUpdate = true
    if (b.fade && b.dirty & D_FADE) b.fadeAttr.needsUpdate = true
    if (b.vary && b.dirty & D_VARY) for (const a of b.varyAttrs) a.needsUpdate = true
    b.dirty = 0
  }
  live.clear()
  for (const b of touched) live.add(b)
}

/** The batches drawing right now, for a check script: `[{ mesh, n }]`. */
export function bakedBatches() {
  return [...live].map((b) => ({ mesh: b.mesh, n: b.n }))
}

// ---------------------------------------------------------------------------
// THE PUPPET. What a layer reads off a Puppet, kept: `actions` and `current`
// with a writable `time` and `timeScale` and getClip(), `mixer.timeScale`,
// `skeleton.bones[i].matrixWorld` and `bones` by name (creature space, at the
// current time), `meshes[k].geometry` (swappable), `feet` and plant/unplant
// (recorded, not solved).
// ---------------------------------------------------------------------------
class BakedAction {
  constructor(clip, baked, once) {
    this._source = clip
    this._clip = baked
    this.once = once
    this.time = 0
    this.timeScale = 1
  }

  getClip() { return this._source }
}

class BakedBone {
  constructor(owner, i, name) {
    this.owner = owner
    this.i = i
    this.name = name
    this._m = new THREE.Matrix4()
    this._at = null
    this._t = NaN
  }

  /** This bone in creature space at the puppet's current time, as Puppet's detached rig has it. */
  get matrixWorld() {
    const p = this.owner
    const a = p.current
    const t = a ? a.time : 0
    if (this._at === a && this._t === t) return this._m
    this._at = a
    this._t = t
    rowsAt(a ? a._clip : p._rest, t, _rows)
    const w = p.vat.world, nb = p.vat.nb, e = this._m.elements
    const o0 = (_rows[0] * nb + this.i) * 16, o1 = (_rows[1] * nb + this.i) * 16, s = _rows[2]
    for (let k = 0; k < 16; k++) e[k] = w[o0 + k] + (w[o1 + k] - w[o0 + k]) * s
    return this._m
  }
}

export class BakedPuppet {
  constructor(asset, mats, { oneShot = null } = {}) {
    this.baked = true
    this.vat = vatFor(asset)
    this.group = new THREE.Group()
    this.group.matrixAutoUpdate = false
    this.mats = mats
    this.tint = new THREE.Color(1, 1, 1)
    // Read by a varied look (varyMaterial); null on a puppet whose material is not.
    this.paint = varies.has(mats.plain) ? newPaint() : null
    this.meshes = asset.tiers.map((geometry) => ({ geometry, bindMatrix: IDENTITY }))
    this.bones = this.vat.names.map((name, i) => new BakedBone(this, i, name))
    this.skeleton = { bones: this.bones, boneInverses: asset.skeleton.boneInverses, dispose: () => active.delete(this) }
    this.mixer = { timeScale: 1 }
    this.actions = new Map(asset.clips.map((clip) => [clip.name, new BakedAction(clip, this.vat.clips.get(clip.name), !!oneShot?.has(clip.name))]))
    // Before any clip plays a body holds the first clip's first frame.
    this._rest = this.vat.clips.get(asset.clips[0].name)
    this.current = null
    this.cue = -1
    this.solver = null
    this._planted = false
    this._heading = 0
    this.from = -1
    this.to = -1
    this.fade = 1
    this.fadeS = 0
    this.coasting = false
    this.t0 = 0
    this.origin = { x: 0, y: 0, z: 0, heading: 0 }
    this.vel = new THREE.Vector3()
    this.turn = 0
    this.move = [0, 0, 0, 0]
  }

  get tier() { return this.to }

  /**
   * From `t0` on the GPU plays the current clip and moves the body at world
   * velocity `vel` and turn rate `turn` (rad/s) from `origin` ({ x, y, z, heading },
   * where group.matrix, scale `k`, must stand it at t0) with no further write;
   * the bones (BakedBone) and `current.time` hold t0's until land(). Settled
   * bodies only: a dissolve is stepped.
   */
  coast(t0, origin, vel, turn, k) {
    if (!this.current || this.fade < 1) throw new Error('BakedPuppet.coast: nothing playing, or mid-dissolve')
    this.coasting = true
    this.t0 = t0
    Object.assign(this.origin, origin)
    this.vel.copy(vel)
    this.turn = turn
    // The shader moves the creature-space vertex, under group.matrix: vel turned by -heading, over the scale.
    const c = Math.cos(origin.heading), s = Math.sin(origin.heading)
    this.move[0] = (c * vel.x - s * vel.z) / k
    this.move[1] = vel.y / k
    this.move[2] = (s * vel.x + c * vel.z) / k
    this.move[3] = turn
  }

  /** Where the coast puts the body at `t`, into `out` { x, y, z, heading }. */
  coastAt(t, out) {
    const o = this.origin, d = t - this.t0
    out.x = o.x + this.vel.x * d
    out.y = o.y + this.vel.y * d
    out.z = o.z + this.vel.z * d
    out.heading = o.heading + this.turn * d
    return out
  }

  /** Off the coast at `t`: the clip's clock brought on to t, stepped by step() from here. group.matrix is the caller's to bring on. */
  land(t) {
    if (!this.coasting) return
    this.coasting = false
    this._advance(t - this.t0)
  }

  get done() { return this.to === -1 && this.fade >= 1 }

  /** Puppet.play without the crossfade: a new clip cuts in at 0, or at `at` seconds. */
  play(name, cue = 0, at = -1) {
    const next = this.actions.get(name)
    if (!next) throw new Error(`BakedPuppet: no clip named ${name}`)
    if (this.current === next && this.cue === cue) return
    if (this.coasting) throw new Error('BakedPuppet.play: coasting -- land() first')
    this.cue = cue
    next.time = at >= 0 ? at % next._clip.duration : 0
    this.current = next
  }

  show(tier, seconds = lodFadeS()) {
    if (tier === this.to) return
    this.fadeS = seconds
    const reversing = tier === this.from && this.fade < 1
    this.from = this.to
    this.to = tier
    this.fade = seconds <= 0 ? 1 : reversing ? 1 - this.fade : 0
    if (!this.done) active.add(this)
  }

  /** Tier 0 alone, `share` of its pixels kept, by a caller that runs the dissolve on its own clock: call after each step(). */
  hold(share) {
    this.to = 0
    this.from = -1
    this.fade = share
    active.add(this)
  }

  get feet() {
    if (!this.vat.feet) throw new Error('BakedPuppet: this body has no legs named -- re-ship it')
    return this.vat.feet
  }

  get planted() { return this._planted }

  get plantHeading() { return this._heading }

  plant(dys, heading = 0) {
    if (!this.vat.feet) throw new Error('BakedPuppet: this body has no legs named -- re-ship it')
    this._planted = true
    this._heading = heading
  }

  unplant() { this._planted = false }

  /** The clip's clock and the dissolve. A loop wraps either way; a one-shot holds its end, as clampWhenFinished does. */
  step(dt) {
    if (this.coasting) throw new Error('BakedPuppet.step: coasting -- land() first')
    this._advance(dt)
    if (this.fade < 1) this.fade = Math.min(1, this.fade + dt / this.fadeS)
    if (this.done) active.delete(this)
  }

  _advance(dt) {
    const a = this.current
    if (!a) return
    const d = a._clip.duration
    const t = a.time + dt * this.mixer.timeScale * a.timeScale
    a.time = a.once ? Math.min(Math.max(t, 0), d) : d > 0 ? ((t % d) + d) % d : 0
  }

  release() {
    this.coasting = false
    this.current = null
    this.cue = -1
    this.from = -1
    this.to = -1
    this.fade = 1
    this._planted = false
    active.delete(this)
  }
}
