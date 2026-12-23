// The marionette (design/pocket/wildlife/far-creatures.md): a creature or person past its mesh, as flat pictures of its parts riding its own bones. Every species is rows of one table read by ONE InstancedMesh of loose quads. tools/creatures/marionette/marionette.js builds a set of them, and bake.mjs there ships the roster's.
import * as THREE from 'three'
import { FADE_FRAGMENT, IGN_GLSL } from '../../material.js'
import { glowTime } from '../../creature-glow.js'

export const QUADS = 32 // in the shared mesh; a species' unused ones collapse
export const COLS = 9 // texels a quad's row has in the table
export const ROUND = 1, END = 2, FLAT = 3, ANGLED = 4, HEAD = 5
export const BUMP = 2 // a picture's directions are kept at 1/BUMP of its width
export const TILES = 8 // pictures across, and up, one layer of the arrays
const ACROSS = 8 // species side by side in the table, so that no roster makes it taller than a texture may be

// ---- which of the two draws it ----------------------------------------------------------------

/** A body's longest side at scale 1, in metres. */
export const longestM = ({ bounds: { min, max } }) => Math.max(...max.map((v, i) => v - min[i]))
/** Where a being drawn `size` metres long, growth included, stops being its mesh, in metres (far-creatures.md "Where it shows"). */
export const swapM = (size) => Math.min(60, 8 + 12 * size)
/** Where a creature vanishes; a person does at PERSON_GONE_M, whatever their size. */
export const goneM = (size) => 3 * swapM(size)
export const PERSON_GONE_M = 70
/** Seconds a swap, an appearance or a vanishing takes to dither through. */
const DISSOLVE_S = 0.35
/** Coming nearer, a being changes at this share of the distance it changed at going away, so that one standing on a line does not flicker. */
const RETURN = 0.9
/** A move this long in one update is a teleport, which cuts where a step would dissolve. */
export const CUT_M = 10
export const GONE = 0, FAR = 1, MESH = 2

/** What a being `d` metres off is drawn as, being `was` until now, when it vanishes at `gone`. */
export function rungAt(d, size, was, gone = goneM(size)) {
  if (d < swapM(size) * (was === MESH ? 1 : RETURN)) return MESH
  return d <= gone * (was === GONE ? RETURN : 1) ? FAR : GONE
}
/** Put being `b` on `rung` with no dissolve. */
export const settle = (b, rung) => { b.from = b.to = rung; b.p = 1 }
/** Move being `b` toward `rung`. A dissolve cut short by its own reverse runs back from where it is; any other change waits for it to end. */
export function stepRung(b, rung, dt) {
  b.p = Math.min(1, b.p + dt / DISSOLVE_S)
  if (rung === b.to || (b.p < 1 && rung !== b.from)) return
  b.p = 1 - b.p
  b.from = b.to
  b.to = rung
}
/** How much of `b` is drawn as `rung`, 0 to 1. */
export const share = (b, rung) => (b.to === rung ? b.p : b.from === rung ? 1 - b.p : 0)

/** Dither a material by its flat varying `vPropFade`, 1 for solid. Below 1 its size is the share of pixels kept; f and f - 1 keep opposite pixels, so the two halves of a swap cover each once (FADE_FRAGMENT, src/material.js). */
const dissolves = (fragmentShader) => fragmentShader.replace('#include <common>', `#include <common>\nflat varying float vPropFade;\n${IGN_GLSL}`).replace('#include <alphatest_fragment>', `#include <alphatest_fragment>\n${FADE_FRAGMENT}`)

/** `material` with a per-instance dissolve, `aFade`: positive, the mesh's half of a swap. */
export function fading(material) {
  const before = material.onBeforeCompile, key = material.customProgramCacheKey()
  material.onBeforeCompile = (s, r) => {
    before.call(material, s, r)
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aFade;\nflat varying float vPropFade;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPropFade = aFade;')
    s.fragmentShader = dissolves(s.fragmentShader)
  }
  material.customProgramCacheKey = () => `${key}-fading`
  return material
}

/** Upload only the first `n` instances of an attribute. */
export function sendFirst(attribute, n) {
  attribute.clearUpdateRanges()
  attribute.addUpdateRange(0, n * attribute.itemSize)
  attribute.needsUpdate = true
}

// ---- the shader ------------------------------------------------------------------------------------

const VERT = /* glsl */ `
  uniform highp sampler2D uPose;
  uniform highp sampler2D uTable;
  attribute vec4 aInstA;
  attribute vec4 aInstB; // the clip it is leaving: first texel, frames, frame position, and how much of it is left
  attribute vec3 aKind; // the species, how far its look's colours lie past its first look's, and its dissolve
  flat varying float vPropFade;
  varying vec2 vMUv;
  flat varying vec2 vMPic;
  flat varying vec3 vMUp;
  flat varying vec3 vMOut;
  flat varying vec4 vMGlow;
  vec4 mTexel( float i ) { int n = int( i ); int w = textureSize( uPose, 0 ).x; return texelFetch( uPose, ivec2( n % w, n / w ), 0 ); }
  vec3 mRot( vec4 q, vec3 v ) { vec3 t = 2.0 * cross( q.xyz, v ); return v + q.w * t + cross( q.xyz, t ); }
  // clip = ( first texel, frames (negative: plays once), frame position, joints ).
  void mClip( vec4 clip, float j, out vec4 q, out vec3 t ) {
    float frames = abs( clip.y ), f0 = floor( clip.z );
    float f1 = clip.y > 0.0 ? mod( f0 + 1.0, frames ) : min( f0 + 1.0, frames - 1.0 );
    float u = clip.z - f0, b0 = clip.x + f0 * clip.w * 2.0 + j * 2.0, b1 = clip.x + f1 * clip.w * 2.0 + j * 2.0;
    vec4 qa = mTexel( b0 ), qb = mTexel( b1 );
    q = normalize( mix( qa, dot( qa, qb ) < 0.0 ? - qb : qb, u ) );
    t = mix( mTexel( b0 + 1.0 ).xyz, mTexel( b1 + 1.0 ).xyz, u );
  }
  // The bone's pose this moment.
  void mBone( float j, out vec4 q, out vec3 t ) {
    mClip( aInstA, j, q, t );
    if ( aInstB.w <= 0.0 ) return;
    vec4 q2; vec3 t2;
    mClip( vec4( aInstB.xyz, aInstA.w ), j, q2, t2 );
    q = normalize( mix( q, dot( q, q2 ) < 0.0 ? - q2 : q2, aInstB.w ) );
    t = mix( t, t2, aInstB.w );
  }
  vec4 mRow( int c ) { int k = int( aKind.x + 0.5 ); return texelFetch( uTable, ivec2( ( k % ${ACROSS} ) * ${COLS} + c, ( k / ${ACROSS} ) * ${QUADS} + int( position.z + 0.5 ) ), 0 ); }
`
const BODY = /* glsl */ `
  vec3 mFront = vec3( 0.0 );
  vec3 mP = vec3( 0.0 );
  vPropFade = aKind.z;
  vMUv = vec2( 0.0 ); vMPic = vec2( 0.0 ); vMUp = vec3( 0.0 ); vMOut = vec3( 0.0 ); vMGlow = vec4( 0.0 );
  vec4 m0 = mRow( 0 ), m1 = mRow( 1 ), m2 = mRow( 2 ), m7 = mRow( 7 );
  vec2 c = position.xy; // 0..1 across and along
  if ( m2.w > 0.5 ) {
    mat3 im = mat3( instanceMatrix );
    vec3 eye = ( cameraPosition - instanceMatrix[ 3 ].xyz ) * im / dot( im[ 0 ], im[ 0 ] ); // hers, in the creature's own frame
    vec4 qA, qB; vec3 tA, tB;
    mBone( m0.w, qA, tA );
    mBone( m1.w, qB, tB );
    vec3 A = mRot( qA, m0.xyz ) + tA, B = mRot( qB, m1.xyz ) + tB;
    vec4 r; vec3 n, up, right; float view = 0.0;
    if ( m2.w < 1.5 || m2.w > 4.5 ) { // ROUND: runs down its bone, spun about it to face her
      vec3 ax = B - A; float len = length( ax ); ax /= max( len, 1e-5 );
      vec3 e = eye - 0.5 * ( A + B );
      vec3 r0 = mRot( qA, m2.xyz ); r0 = normalize( r0 - ax * dot( r0, ax ) );
      vec3 r1 = cross( ax, r0 );
      n = normalize( e - ax * dot( e, ax ) );
      vec2 az = vec2( dot( n, r0 ), dot( n, r1 ) );
      view = abs( az.x ) >= abs( az.y ) ? ( az.x > 0.0 ? 0.0 : 2.0 ) : ( az.y > 0.0 ? 1.0 : 3.0 );
      if ( m2.w > 4.5 ) { view = mod( floor( atan( az.y, az.x ) / 0.78539816 + 0.5 ) + 8.0, 8.0 ); r = mRow( 3 ); }
      else r = mRow( 3 + int( view ) );
      up = ax; right = cross( up, n );
      mP = A + up * mix( r.x, r.y, c.y ) * len / m7.y + right * mix( r.z, r.w, c.x );
      if ( m7.w > 0.5 && abs( dot( normalize( e ), ax ) ) > 0.75 ) mP = A;
    } else if ( m2.w < 2.5 ) { // END: the part seen end-on, square to its bone, which narrows to nothing from the side
      vec3 ax = normalize( B - A );
      vec3 e = normalize( eye - 0.5 * ( A + B ) );
      float f = dot( e, ax ); view = f >= 0.0 ? 0.0 : 1.0;
      n = f >= 0.0 ? ax : - ax;
      up = mRot( qA, m2.xyz ); up = normalize( up - ax * dot( up, ax ) ); right = cross( up, n );
      r = mRow( 3 + int( view ) );
      vec4 ln = mRow( 5 );
      mP = A + ax * mix( ln.x, ln.y, 0.5 + 0.3 * f ) + up * mix( r.x, r.y, c.y ) + right * mix( r.z, r.w, c.x );
      if ( abs( f ) < ( m7.w > 0.5 ? 0.75 : 0.35 ) ) mP = A;
    } else if ( m2.w < 3.5 ) { // FLAT: stays at its bones' own angle, each edge on its own bone
      vec3 nA = mRot( qA, m2.xyz );
      view = dot( eye - A, nA ) >= 0.0 ? 0.0 : 1.0;
      r = mRow( 3 + int( view ) );
      vec3 up0 = m1.xyz - m0.xyz, n0 = view < 0.5 ? m2.xyz : - m2.xyz;
      vec3 rest = m0.xyz + up0 * mix( r.x, r.y, c.y ) + cross( up0, n0 ) * mix( r.z, r.w, c.x );
      mP = c.y < 0.5 ? mRot( qA, rest ) + tA : mRot( qB, rest ) + tB;
      n = view < 0.5 ? nA : - nA; up = mRot( qA, up0 );
    } else { // ANGLED: the whole creature, still, from the nearest of 8 headings
      float h = atan( eye.z, eye.x ) / 0.78539816;
      view = mod( floor( h + 0.5 ) + 8.0, 8.0 );
      n = normalize( vec3( eye.x, 0.0, eye.z ) ); up = vec3( 0.0, 1.0, 0.0 ); right = cross( up, n );
      r = mRow( 3 );
      mP = up * mix( r.x, r.y, c.y ) + right * mix( r.z, r.w, c.x );
    }
    // The frame the picture's directions are in, as the quad stands now.
    vMUp = normalize( normalMatrix * im * up );
    vMOut = normalize( normalMatrix * im * n );
    mFront = mP + normalize( eye - mP ) * m7.z;
    vec2 sz = vec2( r.w - r.z, r.y - r.x );
    vMUv = 0.5 + ( c - 0.5 ) * sz / max( sz.x, sz.y );
    vMPic = m7.x + view + vec2( aKind.y, 0.0 );
    vMGlow = mRow( 8 );
  }
`

// The pictures share layers, so a mip is chosen here and a sample kept half a texel of it inside its own tile, which is what an edge clamp would do.
const FRAG = /* glsl */ `
  uniform highp sampler2DArray uPics;
  uniform highp sampler2DArray uBumps;
  uniform float uGlowTime;
  varying vec2 vMUv;
  flat varying vec2 vMPic; // its colours, and its directions, which every look of a species shares
  flat varying vec3 vMUp;
  flat varying vec3 vMOut;
  flat varying vec4 vMGlow; // colour, and 1 where it burns steady
  vec4 mPicture( highp sampler2DArray pics, float pic, float lod ) {
    float width = float( textureSize( pics, 0 ).x / ${TILES} );
    lod = clamp( lod + log2( width ), 0.0, log2( width ) );
    float inset = 0.5 * exp2( ceil( lod ) ) / width;
    vec2 tile = vec2( mod( pic, ${TILES}.0 ), mod( floor( pic / ${TILES}.0 ), ${TILES}.0 ) );
    return textureLod( pics, vec3( ( tile + clamp( vMUv, inset, 1.0 - inset ) ) / ${TILES}.0, floor( pic / ${TILES * TILES}.0 ) ), lod );
  }
`

/** Every species of `set`, one InstancedMesh. A set is `{ kinds, pictures, table, pics, bumps }`: `pictures` how many there are, `kinds[k].block` the pictures one look of kind k takes and, when it has more looks than one, `kinds[k].more` how far past its first look's the second's start, `table` from `tableOf`, `pics` and `bumps` arrays of TILES x TILES pictures a layer, the bumps' alpha the share of each texel that glows. */
export class Marionettes {
  constructor({ kinds, pictures, table, pics, bumps }, { pose, max }) {
    this.kinds = kinds
    this.pictures = pictures
    this.textures = [table, pics, bumps]
    const g = new THREE.BufferGeometry(), pos = [], ix = []
    for (let q = 0; q < QUADS; q++) { pos.push(0, 0, q, 1, 0, q, 1, 1, q, 0, 1, q); const b = q * 4; ix.push(b, b + 1, b + 2, b, b + 2, b + 3) }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3))
    g.setIndex(ix)
    const each = (n) => new THREE.InstancedBufferAttribute(new Float32Array(max * n), n).setUsage(THREE.DynamicDrawUsage)
    g.setAttribute('aInstA', this.a = each(4))
    g.setAttribute('aInstB', this.b = each(4))
    g.setAttribute('aKind', this.k = each(3))
    const material = new THREE.MeshLambertMaterial({ alphaTest: 0.42, side: THREE.DoubleSide })
    material.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { uPose: { value: pose }, uTable: { value: table }, uPics: { value: pics }, uBumps: { value: bumps }, uGlowTime: glowTime })
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${VERT}`).replace('#include <skinbase_vertex>', BODY).replace('#include <skinning_vertex>', 'transformed = mP;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvec4 mF = projectionMatrix * modelViewMatrix * instanceMatrix * vec4( mFront, 1.0 );\ngl_Position.z = mF.z / mF.w * gl_Position.w;')
      s.fragmentShader = dissolves(s.fragmentShader)
        .replace('#include <common>', `#include <common>\n${FRAG}`)
        .replace('#include <map_fragment>', 'vec2 mDx = dFdx( vMUv ), mDy = dFdy( vMUv );\nfloat mLod = 0.5 * log2( max( max( dot( mDx, mDx ), dot( mDy, mDy ) ), 1e-12 ) );\ndiffuseColor *= mPicture( uPics, vMPic.x, mLod );')
        .replace('#include <normal_fragment_begin>', 'vec4 mB = mPicture( uBumps, vMPic.y, mLod );\nmB.xyz = mB.xyz * 2.0 - 1.0;\nvec3 normal = normalize( cross( vMUp, vMOut ) * mB.x + vMUp * mB.y + vMOut * mB.z );\nvec3 nonPerturbedNormal = normal;')
        .replace('#include <emissivemap_fragment>', 'float mFlick = vMGlow.w > 0.5 ? 1.0 : 0.7 + 0.18 * sin( uGlowTime * 9.0 + vMUv.y * 20.0 ) + 0.12 * sin( uGlowTime * 23.0 + vMUv.x * 15.0 );\ntotalEmissiveRadiance += vMGlow.rgb * mB.a * mFlick;')
    }
    material.customProgramCacheKey = () => 'marionettes'
    this.mesh = new THREE.InstancedMesh(g, material, max)
    this.mesh.name = 'marionettes'
    this.mesh.frustumCulled = false
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.mesh.instanceColor = each(3)
    this.mesh.count = 0
    this.mesh.visible = false
    this.n = 0
  }
  begin() { this.n = 0 }
  /** One being: `clip` is `{ start, frames, at, joints }`, `from` the clip it is leaving with `left` of it still showing. `fade` is 1 or, mid-dissolve, minus the share shown. */
  put(kind, matrix, clip, { look = 0, fade = 1, tint = null, from = null, left = 0 } = {}) {
    const i = this.n++
    if (i >= this.mesh.instanceMatrix.count) throw new Error('marionette pool is full')
    this.mesh.setMatrixAt(i, matrix)
    this.a.setXYZW(i, clip.start, clip.frames, clip.at, clip.joints)
    if (left > 0) this.b.setXYZW(i, from.start, from.frames, from.at, left)
    else this.b.setXYZW(i, 0, 1, 0, 0)
    const { block, more } = this.kinds[kind]
    this.k.setXYZ(i, kind, look === 0 ? 0 : more + (look - 1) * block, fade)
    if (tint) this.mesh.instanceColor.setXYZ(i, tint.r, tint.g, tint.b)
    else this.mesh.instanceColor.setXYZ(i, 1, 1, 1)
  }
  end() {
    this.mesh.count = this.n
    this.mesh.visible = this.n > 0
    if (this.n > 0) for (const a of [this.mesh.instanceMatrix, this.mesh.instanceColor, this.a, this.b, this.k]) sendFirst(a, this.n)
  }
  dispose() {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
    this.mesh.dispose()
    for (const t of this.textures) t.dispose()
  }
}

// ---- a set's textures -------------------------------------------------------------------------------

/** The table of `kinds`, each `{ rows }`, a row COLS * 4 numbers. */
export function tableOf(kinds) {
  const width = ACROSS * COLS, height = Math.ceil(kinds.length / ACROSS) * QUADS, data = new Float32Array(width * height * 4)
  kinds.forEach(({ rows }, k) => rows.forEach((r, q) => data.set(r, ((Math.floor(k / ACROSS) * QUADS + q) * width + (k % ACROSS) * COLS) * 4)))
  const t = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.FloatType)
  t.needsUpdate = true
  return t
}

/** An array texture of layers `width` texels square. */
export function layersOf(data, width, colorSpace) {
  const t = new THREE.DataArrayTexture(data, width, width, data.length / (width * width * 4))
  t.colorSpace = colorSpace
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.magFilter = THREE.LinearFilter
  t.generateMipmaps = true
  t.needsUpdate = true
  return t
}

/** A shipped sheet's pixels as layers, `across` side by side: `take(rgba, out, at, i)` moves texel i of a layer into `out` at byte `at`. */
async function readSheet(url, { width, layers, across }, out, take) {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`)
  const image = await createImageBitmap(await res.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' })
  if (image.width !== across * width || image.height !== Math.ceil(layers / across) * width) throw new Error(`${url} is ${image.width} x ${image.height}, not ${layers} layers of ${width}`)
  const canvas = new OffscreenCanvas(width, width), c = canvas.getContext('2d', { willReadFrequently: true })
  for (let l = 0; l < layers; l++) {
    c.drawImage(image, (l % across) * -width, Math.floor(l / across) * -width)
    const px = c.getImageData(0, 0, width, width).data
    for (let i = 0, at = l * width * width * 4; i < px.length; i += 4) take(px, out, at + i, i)
  }
  image.close()
}

/** The shipped set without its pictures, which is all a headless gate needs: `index` index.json, `rows` table.bin's buffer, `poses` poses.bin's. `kindOf` is form key, or people's mesh, to kind. `people` is each people's mesh to its `{ joints, sizeM, longestM, color, regions, clips, looks }`, the clips' starts counted from the first texel of `poses`. */
export function setOf(index, rows, poses) {
  const table = new Float32Array(rows), n = COLS * 4
  let at = 0
  const kinds = index.kinds.map(({ quads, block, more }) => ({ block, more, rows: Array.from({ length: quads }, () => table.subarray(at, (at += n))) }))
  if (at !== table.length) throw new Error(`marionettes: table.bin holds ${table.length / n} rows, the index ${at / n}`)
  if (poses.byteLength !== index.poses * 8) throw new Error(`marionettes: poses.bin holds ${poses.byteLength / 8} texels, the index ${index.poses}`)
  const people = new Map(index.kinds.filter((k) => k.person).map(({ id, person }) => [id, person]))
  return { kinds, pictures: index.pictures, table: tableOf(kinds), kindOf: new Map(index.kinds.map(({ id }, k) => [id, k])), people, poses: new Uint16Array(poses) }
}

/** The set of every creature and person as bake.mjs shipped it. Colour, cover and glow lie in opaque sheets of their own: a canvas loses the colour under a clear texel. */
export async function loadMarionettes(base = '/creatures/marionettes/') {
  const get = async (f, as) => {
    const r = await fetch(base + f)
    if (!r.ok) throw new Error(`marionettes: ${f} ${r.status}`)
    return r[as]()
  }
  const [index, rows, poses] = await Promise.all([get('index.json', 'json'), get('table.bin', 'arrayBuffer'), get('poses.bin', 'arrayBuffer')])
  const { px, layers, bumpLayers, across } = index, wide = px * TILES, low = wide / BUMP
  const pics = new Uint8Array(layers * wide * wide * 4), bumps = new Uint8Array(bumpLayers * low * low * 4)
  const colour = (from, out, at, i) => { out[at] = from[i]; out[at + 1] = from[i + 1]; out[at + 2] = from[i + 2] }
  await Promise.all([
    readSheet(`${base}colour.webp`, { width: wide, layers, across }, pics, colour),
    readSheet(`${base}cover.webp`, { width: wide, layers, across }, pics, (from, out, at, i) => { out[at + 3] = from[i] }),
    readSheet(`${base}bumps.webp`, { width: low, layers: bumpLayers, across }, bumps, colour),
    readSheet(`${base}glow.webp`, { width: low, layers: bumpLayers, across }, bumps, (from, out, at, i) => { out[at + 3] = from[i] }),
  ])
  const set = { ...setOf(index, rows, poses), pics: layersOf(pics, wide, THREE.SRGBColorSpace), bumps: layersOf(bumps, low, THREE.NoColorSpace) }
  // Fifty megabytes the graphics card has its own copy of.
  for (const t of [set.pics, set.bumps]) t.onUpdate = () => { t.image.data = null; t.onUpdate = null }
  return set
}
