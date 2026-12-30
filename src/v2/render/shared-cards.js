import { halveDraw } from './ab-switch.js'
import THREE from '../../three-instance.js'
import { HEAD_EYE_DECL, HEAD_EYE_GLSL, bindHeadEye } from '../../head-eye.js'
import { FADE_FRAGMENT, FADE_VERTEX, IGN_GLSL, cardFacing, facingNormal, propClockUniform } from '../../material.js'
import { TEX_SIZE } from '../../textures.js'
import { AXIS_VIEWS, CARD_TIER, HEADING_CARD_VERTEX, SPUN_VIEWS, bakeCritterCard, billboardVertex, critterCardExtents, spunBounds, tierTintSplice } from './critters.js'
import { PropMeshes } from './prop-arena.js'

// ---------------------------------------------------------------------------
// THE SHARED CARDS. Every far card of the ground litter (stumps, logs, skeletons, skulls, mushrooms) is one instance of ONE unit quad in ONE InstancedMesh, so the whole band is a single draw call however many kinds there are. A layer's instance carries its picture index in `aLayerShift` (PropArena `cards`); the quad's extents come from a uniform row per picture and its picture from a layer of one 128 px array.
//
// A picture is SPUN (the quad turns about the instance's Y to face her, billboardVertex), CANOPY (spun, and lit as a tree card is: material.js facingNormal at the trees' cardFacing and the trees' albedo-weighted night lift, so a clump matches the single cards around it; every other picture is facingNormal at 1, CARD_NORMAL), AXIAL (the piece lies along its own Z and its card stands along it: turned about Y from the piece's X toward her by its picture's turn share, then rolled about its axis from upright toward her by its roll share; a log takes no turn and the whole roll, a boat half the roll and a quarter of the turn, so a boat seen from above leans toward her and never lies flat on the water, and one seen end-on shows some of its side), FIXED (the quad stays in the XY plane the instance matrix put it in: a face on a wall) HEADING (the side view along the instance's +X, turned toward her only as far as keeps it within 45 degrees of face-on: critters.js HEADING_CARD_VERTEX, the wildlife cards' rule), VIEWS (a canopy with a picture for each side she can stand on, and from above: `addViews`), HOUSE (one picture from the level and one from above, on a quad that leans back as a VIEWS card's does: `addHouse`), SPAN (a bridge along its own Z: one picture from its side and one from above, on a quad rolled about its length to face her: `addSpan`) or ROCK (stood up in world space facing her about the box centre of a rolled, squashed solid, sized to its ellipsoid across the view, pushed toward her and shaded as a lump: `addRockPicture`).
//
// Pictures are stored top row first (the prop atlas's order); critter bakes arrive bottom row first and `setCritterPixels` flips them.
//
// THE PICTURE TABLE IS A TEXTURE, not a uniform array: a vec4 uniform array costs a vertex uniform register per row and the Quest guarantees about 256 of them, which capped the pool at 32 pictures. Each picture's (box, mode) is two RGBA32F texels the vertex shader texelFetches, and the pictures' layers grow by doubling, so the pool holds every far card in the game (flora, creatures, litter) in its one draw. The ceiling is the device's MAX_ARRAY_TEXTURE_LAYERS (WebGL2 guarantees 256), checked on the first draw. A picture is ~85 KB of GPU memory with its mips, and as much again on the CPU.
// ---------------------------------------------------------------------------

export const MAX_PICTURES = 2048
const FIRST_PICTURES = 32

const SPUN = 0
const AXIAL = 1
const FIXED = 2
const CANOPY = 3
const HEADING = 4
const ROCK = 5
const VIEWS = 6
const HOUSE = 7
const SPAN = 8
/** How far above the horizon each of a SPAN card's two pictures is taken from, and how high she must stand over or under its length for the second to show, in radians. */
export const SPAN_VIEWS = [15, 65].map((d) => (d * Math.PI) / 180)
const SPAN_FROM = (40 * Math.PI) / 180
/** How far above the horizon a VIEWS card's crown pictures, and a HOUSE card's second, are taken from, and how high she must stand over its middle for them to show, in radians. Two pictures miss a tree's true place by about as much where they change over (design/pocket/flora/ragged-trees.md). */
export const CROWN_VIEW = (30 * Math.PI) / 180
const CROWN_FROM = (17 * Math.PI) / 180
/** How much of the way a VIEWS or HOUSE card leans back to face an eye above it, as Aurora's tree cards do (flora.js CARD_TILT). */
const VIEW_TILT = 0.5

const VERTEX_COMMON = /* glsl */ `
  #define PROP_FADE_ATTRIBUTE
  attribute float aPropFade;
  attribute float aLayerShift;
  uniform float uPropClock;
  uniform highp sampler2D uCardTable;
  varying float vPropFade;
  varying vec2 vCardUv;
  flat varying float vCardLayer;
  flat varying float vCardCanopy;
  flat varying float vCardRock;
  flat varying vec3 vCardFront;
  flat varying vec3 vCardSx;
  flat varying vec3 vCardSy;
  varying vec2 vCardFan;
  ${HEAD_EYE_DECL}`

// Table row 0 is the box (cx, cy, halfWidth, halfHeight) in the instance's frame; row 1 the mode (kind, tilt or roll share, turn share, 0). A rock's rows are (hx, hy, hz, push) and (kind, frame width, frame height, round): see addRockPicture. Spun and fixed: the picture stands in the XY plane centred at (cx, cy). Axial: the picture runs along -Z through (cx, cy, 0), turned about Y and rolled about its own length toward the eye by the two shares. A turn share under 1 flips sides as she crosses the keel's line end-on: both oblique views are equally right there.
const VERTEX_BODY = /* glsl */ `
  {
    float cardId = floor( aLayerShift + 0.5 );
    int ci = int( cardId );
    vec4 cb = texelFetch( uCardTable, ivec2( ci, 0 ), 0 );
    vec4 cm = texelFetch( uCardTable, ivec2( ci, 1 ), 0 );
    float ck = cm.x;
    vCardLayer = cardId;
    vCardCanopy = abs( ck - 3.0 ) < 0.5 || abs( ck - 6.0 ) < 0.5 ? 1.0 : 0.0;
    vCardRock = 0.0;
    vCardFront = vec3( 0.0 );
    vCardSx = vec3( 0.0 );
    vCardSy = vec3( 0.0 );
    vCardFan = vec2( 0.0 );
    vCardUv = vec2( position.x + 0.5, 0.5 - position.y );
    if ( ck > 7.5 ) {
      // Its box is (middle along Z, middle up the picture, half length, half height).
      mat4 cim = modelMatrix * instanceMatrix;
      vec3 cd = ${HEAD_EYE_GLSL} - cim[ 3 ].xyz;
      vec3 ce = vec3( dot( cim[ 0 ].xyz, cd ) / dot( cim[ 0 ].xyz, cim[ 0 ].xyz ), dot( cim[ 1 ].xyz, cd ) / dot( cim[ 1 ].xyz, cim[ 1 ].xyz ), dot( cim[ 2 ].xyz, cd ) / dot( cim[ 2 ].xyz, cim[ 2 ].xyz ) );
      float ca = length( ce.xy ) > 1e-4 ? atan( ce.y, abs( ce.x ) ) : 0.0, cs = sin( ca ), cc = cos( ca );
      bool cOver = abs( ca ) > ${SPAN_FROM.toFixed(5)};
      if ( cOver ) { cb = texelFetch( uCardTable, ivec2( ci + 1, 0 ), 0 ); vCardLayer = cardId + 1.0; }
      float cv = cb.y + 2.0 * position.y * cb.w;
      transformed = vec3( ( ce.x < 0.0 ? cs : -cs ) * cv, cc * cv, cb.x - 2.0 * position.x * cb.z );
      // From above it stands toward her until its lower edge clears the banks, smaller by as much as it is nearer.
      if ( cOver && ca > 0.0 ) transformed = mix( transformed, ce, max( 0.0, cb.w - cb.y ) * cc / cs / length( cd ) );
    } else if ( ck > 6.5 ) {
      // Built in the world about the foot, then carried back. An instance scaled by -1 along an axis shows its pictures mirrored.
      mat4 cim = modelMatrix * instanceMatrix;
      vec3 cd = ${HEAD_EYE_GLSL} - cim[ 3 ].xyz;
      float cl = length( cd.xz ), csize = length( cim[ 1 ].xyz );
      vec2 cf = cl > 1e-4 ? cd.xz / cl : vec2( 0.0, 1.0 );
      float ctall = cb.y * csize, ce = atan( cd.y - ctall, cl ), cs = sin( ce );
      bool cOver = ce > ${CROWN_FROM.toFixed(5)};
      if ( cOver ) { cb = texelFetch( uCardTable, ivec2( ci + 1, 0 ), 0 ); vCardLayer = cardId + 1.0; }
      if ( determinant( mat3( cim ) ) < 0.0 ) vCardUv.x = 1.0 - vCardUv.x;
      float cp1 = ${VIEW_TILT.toFixed(2)} * max( ce, 0.0 ), clong = csize / cos( ce - cp1 ), cX = 2.0 * position.x * cb.z * csize, cY = ( cb.y + 2.0 * position.y * cb.w ) * clong;
      vec3 cg = vec3( cf.y, 0.0, -cf.x ) * cX + vec3( -cf.x * sin( cp1 ), cos( cp1 ), -cf.y * sin( cp1 ) ) * cY;
      if ( cOver ) {
        // From above it stands toward her until its lowest edge clears the ground, smaller by as much as it is nearer.
        float cnear = max( max( 0.0, cb.w - cb.y ) * clong * cos( cp1 ) / cs, cs * ctall );
        cg = cg * ( 1.0 - cnear / length( cd ) ) + cnear * normalize( cd );
      }
      transformed = inverse( mat3( cim ) ) * cg;
    } else if ( ck > 5.5 ) {
      // Built in the world about the foot, then carried back. The instance may stretch it along its X, Y and Z and lean its X and Z up a slope: a clump lies as its trees do (game/world/trees.js).
      mat4 cim = modelMatrix * instanceMatrix;
      vec3 cd = ${HEAD_EYE_GLSL} - cim[ 3 ].xyz;
      float cl = length( cd.xz ), cyl = length( cim[ 1 ].xyz );
      vec2 cf = cl > 1e-4 ? cd.xz / cl : normalize( cim[ 2 ].xz ), cr = vec2( cf.y, -cf.x );
      float cx = dot( cf, normalize( cim[ 0 ].xz ) ), cz = dot( cf, normalize( cim[ 2 ].xz ) );
      bool cSide = abs( cx ) > abs( cz );
      float cw = ( cSide ? cx : cz ) < 0.0 ? -1.0 : 1.0;
      float ce = atan( cd.y - cb.y * cyl, cl ), cs = sin( ce ), cc = cos( ce );
      bool cOver = ce > ${CROWN_FROM.toFixed(5)};
      // Where a metre to the right in the picture goes in the world, and a metre toward her.
      vec3 cp = cw * ( cSide ? -cim[ 2 ].xyz : cim[ 0 ].xyz ), cq = cw * ( cSide ? cim[ 0 ].xyz : cim[ 2 ].xyz );
      // How far up her view each climbs.
      float cpu = cm.z * ( cp.y * cc - dot( cp.xz, cf ) * cs ), cqu = cq.y * cc - dot( cq.xz, cf ) * cs;
      // The thing's height and depth about its middle, which the picture shows as one: it is sized to put both nearest where they are from her height.
      float cn = float( cSide ), cdeep = texelFetch( uCardTable, ivec2( ci + ( cSide ? 0 : 1 ), 0 ), 0 ).z, ch = 1.1 * cb.y;
      cb = texelFetch( uCardTable, ivec2( ci + ( cOver ? 2 : 0 ) + ( cSide ? 1 : 0 ), 0 ), 0 );
      vCardLayer = cardId + ( cOver ? 2.0 : 0.0 ) + cn;
      if ( cw < 0.0 ) vCardUv.x = 1.0 - vCardUv.x;
      vec2 cv = cOver ? vec2( ${Math.cos(CROWN_VIEW).toFixed(5)} * ch, ${Math.sin(CROWN_VIEW).toFixed(5)} * 0.5 * cdeep ) : vec2( ch, 0.0 );
      float ck1 = ( cv.x * cyl * cc * ch - cv.y * cqu * 0.5 * cdeep ) / dot( cv, cv );
      // One thing alone is never flatter than its outline is from there, or a tall tree would be a line from overhead.
      if ( cOver && cm.z < 0.5 ) ck1 = max( ck1, ( cc * cyl * ch + cs * 0.5 * cdeep ) / ( cv.x + cv.y ) );
      // As wide as it looks from between its two sides.
      float cwide = min( length( cp.xz ), length( vec2( dot( cp.xz, cr ), dot( cq.xz, cr ) * cdeep / cb.z ) ) );
      float cX = cb.x + 2.0 * position.x * cb.z, cY = ( cb.y + 2.0 * position.y * cb.w ) * ck1 + cX * cpu;
      // It turns about its foot and leans only part of the way back, longer by what that lean then hides from her.
      float cp1 = ${VIEW_TILT.toFixed(2)} * max( ce, 0.0 ), clong = 1.0 / cos( ce - cp1 );
      vec3 cg = vec3( cr.x, 0.0, cr.y ) * cX * cwide + vec3( -cf.x * sin( cp1 ), cos( cp1 ), -cf.y * sin( cp1 ) ) * cY * clong;
      if ( cOver ) {
        // From above it stands toward her until its lowest corner clears the ground and it is as high as the thing's middle, smaller by as much as it is nearer.
        float cnear = max( max( 0.0, ( cb.w - cb.y ) * ck1 + cb.z * abs( cpu ) ) * clong * cos( cp1 ) / cs, cs * cyl * ch ), cfar = 1.0 - cnear / length( cd );
        cg = cg * cfar + cnear * normalize( cd );
      }
      transformed = inverse( mat3( cim ) ) * cg;
    } else if ( abs( ck - 5.0 ) < 0.5 ) {
      // Assumes the group's modelMatrix carries no rotation: the card is built in world space and carried back.
      mat4 cim = modelMatrix * instanceMatrix;
      mat3 cia = mat3( cim );
      vec3 cc = ( cim * vec4( 0.0, cb.y, 0.0, 1.0 ) ).xyz;
      vec3 cd = normalize( ${HEAD_EYE_GLSL} - cc );
      vec3 cr = cross( vec3( 0.0, 1.0, 0.0 ), cd );
      cr = dot( cr, cr ) > 1e-8 ? normalize( cr ) : vec3( 1.0, 0.0, 0.0 );
      vec3 cu = cross( cd, cr );
      vec2 cq = vec2( 2.0 * position.x * cm.y, -1.0 + ( 2.0 * position.y + 1.0 ) * cm.z );
      vec3 cw = cc + cd * cb.w * length( ( cd * cia ) * cb.xyz )
        + cr * cq.x * length( ( cr * cia ) * cb.xyz )
        + cu * cq.y * length( ( cu * cia ) * cb.xyz );
      transformed = ( inverse( cim ) * vec4( cw, 1.0 ) ).xyz;
      vCardRock = 1.0;
      vCardFront = mat3( viewMatrix ) * ( cd + cu * ( cm.z - 1.0 ) * cm.w );
      vCardSx = mat3( viewMatrix ) * cr * cm.y * cm.w;
      vCardSy = mat3( viewMatrix ) * cu * cm.z * cm.w;
      vCardFan = 2.0 * position.xy;
    } else if ( abs( ck - 2.0 ) < 0.5 ) {
      transformed = vec3( cb.x + 2.0 * position.x * cb.z, cb.y + 2.0 * position.y * cb.w, 0.0 );
    } else if ( abs( ck - 4.0 ) < 0.5 ) {
      transformed = vec3( cb.x + 2.0 * position.x * cb.z, cb.y + 2.0 * position.y * cb.w, 0.0 );
      ${HEADING_CARD_VERTEX}
    } else if ( abs( ck - 1.0 ) < 0.5 ) {
      mat4 cim = modelMatrix * instanceMatrix;
      vec3 cd = ${HEAD_EYE_GLSL} - cim[ 3 ].xyz;
      vec3 ce = vec3( dot( cim[ 0 ].xyz, cd ) / dot( cim[ 0 ].xyz, cim[ 0 ].xyz ), dot( cim[ 1 ].xyz, cd ) / dot( cim[ 1 ].xyz, cim[ 1 ].xyz ), dot( cim[ 2 ].xyz, cd ) / dot( cim[ 2 ].xyz, cim[ 2 ].xyz ) ) - vec3( cb.xy, 0.0 );
      float cy = length( ce.xz ) > 1e-4 ? ( ce.x < 0.0 ? -1.0 : 1.0 ) * atan( ce.z, abs( ce.x ) ) * cm.z : 0.0;
      vec2 cp = vec2( cos( cy ), sin( cy ) );
      float ch = dot( cp, ce.xz );
      float ca = length( vec2( ch, ce.y ) ) > 1e-4 ? atan( ce.y, abs( ch ) ) * cm.y : 0.0;
      vec2 cu = vec2( ch < 0.0 ? sin( ca ) : -sin( ca ), cos( ca ) );
      float cl = -2.0 * position.x * cb.z;
      float cv = 2.0 * position.y * cb.w;
      transformed = vec3( cb.x + cp.x * cu.x * cv - cp.y * cl, cb.y + cu.y * cv, cp.y * cu.x * cv + cp.x * cl );
    } else {
      transformed = vec3( cb.x + 2.0 * position.x * cb.z, cb.y + 2.0 * position.y * cb.w, 0.0 );
      ${billboardVertex(false, 'vCardUv', 'cm.y')}
    }
    ${FADE_VERTEX}
  }`

const FRAGMENT_COMMON = /* glsl */ `
  varying float vPropFade;
  varying vec2 vCardUv;
  flat varying float vCardLayer;
  flat varying float vCardCanopy;
  flat varying float vCardRock;
  flat varying vec3 vCardFront;
  flat varying vec3 vCardSx;
  flat varying vec3 vCardSy;
  varying vec2 vCardFan;
  uniform float uCardFacing;
  uniform highp sampler2DArray uCardPics;
  ${IGN_GLSL}`

/** The extents of the card for a piece of `bounds` (setCritterAsset's): `{ kind, cx, cy, hw, hh }` for `addPicture`. `core` is where an axial piece's axis runs in its frame. A fixed card is the side view as it stands, `bounds` already the width it spans; a spun or heading card is as wide as the piece's widest side. */
export function cardPicture(kind, bounds, core = { x: 0, y: 0 }) {
  if (kind === 'fixed') {
    const ext = critterCardExtents(bounds)
    return { kind, cx: 0, cy: (ext.y0 + ext.y1) / 2, hw: ext.hx, hh: (ext.y1 - ext.y0) / 2 }
  }
  if (kind === 'axial') {
    const ext = critterCardExtents(bounds)
    return { kind, cx: core.x, cy: core.y, hw: ext.hz, hh: (ext.y1 - ext.y0) / 2 }
  }
  const ext = critterCardExtents(spunBounds(bounds))
  return { kind, cx: 0, cy: (ext.y0 + ext.y1) / 2, hw: ext.hx, hh: (ext.y1 - ext.y0) / 2 }
}

export class SharedCards {
  /**
   * @param capacity  instances the one mesh can hold, drawn at once across every layer.
   */
  constructor(capacity) {
    if (!(capacity > 0)) throw new Error(`SharedCards: need a positive capacity, got ${capacity}`)
    this.capacity = capacity
    this.claimed = 0
    this.owners = []
    this.pictures = 0
    this.room = FIRST_PICTURES
    this.stride = TEX_SIZE * TEX_SIZE * 4
    this.table = new THREE.DataTexture(new Float32Array(this.room * 2 * 4), this.room, 2, THREE.RGBAFormat, THREE.FloatType)
    this.table.minFilter = this.table.magFilter = THREE.NearestFilter
    this.table.needsUpdate = true
    this.texture = new THREE.DataArrayTexture(new Uint8Array(this.stride * this.room), TEX_SIZE, TEX_SIZE, this.room)
    this.texture.format = THREE.RGBAFormat
    this.texture.type = THREE.UnsignedByteType
    this.texture.colorSpace = THREE.SRGBColorSpace
    // Mipmapped: the tree clumps are drawn out to 1500 m, where an unfiltered 128 px picture shimmers.
    this.texture.minFilter = THREE.LinearMipmapLinearFilter
    this.texture.magFilter = THREE.LinearFilter
    this.texture.generateMipmaps = true
    // A clump's card is several times as wide as it is tall: without this its mips are picked for the squeezed height and smear the trees together sideways.
    this.texture.anisotropy = 4
    this.texture.needsUpdate = true

    this.material = this._material()
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]), 3))
    geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]), 3))
    geo.setIndex([0, 1, 2, 0, 2, 3])
    this.meshes = new PropMeshes([{ geometries: [geo] }], [capacity], this.material, 'v2-shared-cards', { layerShift: true })
    this.group = new THREE.Group()
    this.group.name = 'v2-shared-cards'
    for (const mesh of this.meshes.meshes) this.group.add(mesh)
    this.deviceLayers = null
    this.meshes.meshes[0].onBeforeRender = (renderer) => this._checkDevice(renderer)
  }

  _checkDevice(renderer) {
    if (this.deviceLayers === null) {
      const gl = renderer.getContext()
      this.deviceLayers = gl.getParameter(gl.MAX_ARRAY_TEXTURE_LAYERS)
    }
    if (this.room > this.deviceLayers) throw new Error(`SharedCards: ${this.pictures} pictures need ${this.room} layers; this device's array texture holds ${this.deviceLayers}`)
  }

  /** Double the picture stack and its table, keeping what is in them. The textures keep their identity, so the material's uniforms still point at them; dispose drops the GPU storage, which the next upload reallocates at the new depth. */
  _grow() {
    if (this.room >= MAX_PICTURES) throw new Error(`SharedCards: ${MAX_PICTURES} pictures is the table's size`)
    const room = this.room * 2
    const pics = new Uint8Array(this.stride * room)
    pics.set(this.texture.image.data)
    this.texture.dispose()
    this.texture.image = { data: pics, width: TEX_SIZE, height: TEX_SIZE, depth: room }
    this.texture.needsUpdate = true
    const table = new Float32Array(room * 2 * 4)
    const old = this.table.image.data
    table.set(old.subarray(0, this.room * 4), 0)
    table.set(old.subarray(this.room * 4), room * 4)
    this.table.dispose()
    this.table.image = { data: table, width: room, height: 2 }
    this.table.needsUpdate = true
    this.room = room
  }

  /** Trace-only A/B: draw half of each mesh's instances, so a saving that tracks the count is per-instance work and one that does not is fill. */
  setHalf(on) {
    for (const mesh of this.meshes.meshes) halveDraw(mesh, on)
  }

  /** Triangles in one card, for the layers' bills. */
  get cardTris() {
    return 2
  }

  /** Record `n` instances as `owner`'s worst case. The sum may exceed the capacity -- every layer's pool full at once with all of it far away does not happen -- so a real overflow is reported when the mesh actually fills (PropMeshes._room), not here. */
  claim(owner, n) {
    this.claimed += n
    this.owners.push(`${owner}:${n}`)
  }

  /** A new picture slot from `cardPicture`'s answer; returns its index, the value a layer writes with `setLayerShiftAt`. `tilt` pitches a spun card toward an eye above it by that fraction of her elevation (critters.js billboardVertex); `roll` and `turn` are the shares of the roll about its length and the turn about Y toward her an axial card takes (header). `canopy` lights a spun card as a tree card (header). */
  addPicture({ kind, cx, cy, hw, hh, tilt = 0, roll = 1, turn = 0, canopy = false }) {
    if (!['spun', 'axial', 'fixed', 'heading'].includes(kind)) throw new Error(`SharedCards: a picture is 'spun', 'axial', 'fixed' or 'heading', not ${kind}`)
    if (!(hw > 0) || !(hh > 0)) throw new Error(`SharedCards: need a positive half width and height, got ${hw} x ${hh}`)
    if (!(tilt >= 0 && tilt <= 1)) throw new Error(`SharedCards: tilt must be in [0, 1], got ${tilt}`)
    if (tilt && kind !== 'spun') throw new Error(`SharedCards: only a spun picture tilts, not ${kind}`)
    if (!(roll >= 0 && roll <= 1)) throw new Error(`SharedCards: roll must be in [0, 1], got ${roll}`)
    if (roll !== 1 && kind !== 'axial') throw new Error(`SharedCards: only an axial picture rolls, not ${kind}`)
    if (!(turn >= 0 && turn <= 1)) throw new Error(`SharedCards: turn must be in [0, 1], got ${turn}`)
    if (turn && kind !== 'axial') throw new Error(`SharedCards: only an axial picture turns, not ${kind}`)
    if (canopy && kind !== 'spun') throw new Error(`SharedCards: only a spun picture is a canopy, not ${kind}`)
    if (this.pictures === this.room) this._grow()
    const i = this.pictures++
    const t = this.table.image.data
    t.set([cx, cy, hw, hh], i * 4)
    t.set([kind === 'axial' ? AXIAL : kind === 'fixed' ? FIXED : kind === 'heading' ? HEADING : canopy ? CANOPY : SPUN, kind === 'axial' ? roll : tilt, turn, 0], (this.room + i) * 4)
    this.table.needsUpdate = true
    return i
  }

  /** A VIEWS card: four pictures in a row, from its front (+Z), its right (+X) and CROWN_VIEW above each, each `{ cx, cy, hw, hh }` about its foot. The back and the left are the first two mirrored. Returns the first, the value a layer writes with `setLayerShiftAt`; `spread` says it is several things on the ground, each to stand where it does, and not one, which stays upright whichever way she sees it. */
  addViews(boxes, spread) {
    if (boxes.length !== 4) throw new Error(`SharedCards: a thing with views has 4 pictures, got ${boxes.length}`)
    const [first] = boxes.map(({ cx, cy, hw, hh }) => this.addPicture({ kind: 'spun', canopy: true, cx, cy, hw, hh }))
    this.table.image.data.set([VIEWS, 0, spread ? 1 : 0], (this.room + first) * 4)
    return first
  }

  /** A HOUSE card: its picture from the level, then the one from CROWN_VIEW above, each `{ cx, cy, hw, hh }` about its foot. Returns the first, the value a layer writes with `setLayerShiftAt`. */
  addHouse(level, above) {
    const [first] = [level, above].map(({ cx, cy, hw, hh }) => this.addPicture({ kind: 'spun', cx, cy, hw, hh }))
    this.table.image.data.set([HOUSE, 0, 0, 0], (this.room + first) * 4)
    return first
  }

  /** A SPAN card: its picture from the side, then the one from above, each SPAN_VIEWS over its level and `{ cx, cy, hw, hh }` about its middle, cx along its Z. Returns the first, the value a layer writes with `setLayerShiftAt`. */
  addSpan(side, above) {
    const [first] = [side, above].map(({ cx, cy, hw, hh }) => this.addPicture({ kind: 'axial', cx, cy, hw, hh }))
    this.table.image.data.set([SPAN, 0, 0, 0], (this.room + first) * 4)
    return first
  }

  /** A ROCK picture: `box` the half extents of the solid's ellipsoid in its own frame, origin at the foot; `push` how far toward her the card stands, as a share of that ellipsoid's depth along the view; `frame` the photograph's width and height in units of the box's half extents (impostorCardExtents of a unit box, the bottom edge at the foot); `round` how far the normal leans out toward the card's rim, so it shades as the solid's visible hemisphere does. */
  addRockPicture({ hx, hy, hz }, push, frame, round) {
    if (!(hx > 0) || !(hy > 0) || !(hz > 0)) throw new Error(`SharedCards: a rock needs positive half extents, got ${hx} x ${hy} x ${hz}`)
    if (!(push >= 0 && push <= 1)) throw new Error(`SharedCards: a rock's push must be in [0, 1], got ${push}`)
    if (!(frame.width > 0) || !(frame.height > 0)) throw new Error(`SharedCards: a rock needs a positive frame, got ${frame.width} x ${frame.height}`)
    if (!(round >= 0)) throw new Error(`SharedCards: a rock's round must be non-negative, got ${round}`)
    if (this.pictures === this.room) this._grow()
    const i = this.pictures++
    const t = this.table.image.data
    t.set([hx, hy, hz, push], i * 4)
    t.set([ROCK, frame.width, frame.height, round], (this.room + i) * 4)
    this.table.needsUpdate = true
    return i
  }

  /** The table's rows as fresh Vector4s, for the gates: `box[i]` and `mode[i]` per picture. */
  get box() {
    return this._rows(0)
  }

  get mode() {
    return this._rows(this.room)
  }

  _rows(at) {
    const t = this.table.image.data
    return Array.from({ length: this.pictures }, (_, i) => new THREE.Vector4().fromArray(t, (at + i) * 4))
  }

  /** Picture `i`'s texels, top row first, for a bake to write in place; call `upload` after. */
  pixels(i) {
    return this.texture.image.data.subarray(i * this.stride, (i + 1) * this.stride)
  }

  /** Copy texels already top row first (another layer of the prop atlas) into picture `i`. */
  setPixels(i, data) {
    if (data.length !== this.stride) throw new Error(`SharedCards: a picture is ${TEX_SIZE} px square, got ${data.length / 4} texels`)
    this.pixels(i).set(data)
    this.upload()
  }

  /** Copy a critter bake (bottom row first, TEX_SIZE square) into picture `i`. */
  setCritterPixels(i, data) {
    const row = TEX_SIZE * 4
    if (data.length !== this.stride) throw new Error(`SharedCards: a critter card is ${TEX_SIZE} px square, got ${data.length / 4} texels`)
    const dst = this.pixels(i)
    for (let y = 0; y < TEX_SIZE; y++) dst.set(data.subarray(y * row, (y + 1) * row), (TEX_SIZE - 1 - y) * row)
    this.upload()
  }

  /** Photograph `geometry` (wearing `map`), or an Object3D already posed and wearing its own unlit material (bakeCritterCard), into picture `i`, as the `kind` of card it was added as. `views` (one view name, `bounds` taken as is) replaces the kind's own view: a person's spun card is its front. */
  bake(renderer, i, geometry, map, bounds, kind, views = null) {
    if (views !== null && views.length !== 1) throw new Error('SharedCards.bake: a picture is one view')
    const texture = views !== null
      ? bakeCritterCard(renderer, geometry, map, bounds, views)
      : bakeCritterCard(renderer, geometry, map, kind === 'spun' || kind === 'heading' ? spunBounds(bounds) : bounds, kind === 'axial' ? AXIS_VIEWS : SPUN_VIEWS)
    this.setCritterPixels(i, texture.image.data)
    texture.dispose()
  }

  upload() {
    this.texture.needsUpdate = true
  }

  _material() {
    const material = new THREE.MeshLambertMaterial({ color: 0xffffff, alphaTest: 0.5, side: THREE.DoubleSide })
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uPropClock = propClockUniform()
      shader.uniforms.uCardTable = { value: this.table }
      shader.uniforms.uCardPics = { value: this.texture }
      shader.uniforms.uCardFacing = cardFacing
      bindHeadEye(shader.uniforms)
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\n${VERTEX_COMMON}`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>\n${VERTEX_BODY}`)
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\n${FRAGMENT_COMMON}`)
        .replace('#include <map_fragment>', `#include <map_fragment>\ndiffuseColor *= texture( uCardPics, vec3( vCardUv, vCardLayer ) );\n${FADE_FRAGMENT}`)
        // A rock's rounded normal is interpolated exactly as the bake-matched 3x3 fan's normalized vertex normals were (centre, edge midpoints, corners): lerping the raw vector across the quad tilts the middle too far and the card reads 15% dark under a front sun.
        .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>\nif ( vCardRock > 0.5 ) { vec2 cfa = abs( vCardFan ); bool cfx = cfa.x >= cfa.y; float cft = max( cfa.x, cfa.y ); vec3 cfj = cfx ? sign( vCardFan.x ) * vCardSx : sign( vCardFan.y ) * vCardSy; vec3 cfn = cfx ? sign( vCardFan.y ) * vCardSy : sign( vCardFan.x ) * vCardSx; normal = normalize( mix( normalize( vCardFront ), mix( normalize( vCardFront + cfj ), normalize( vCardFront + cfj + cfn ), min( cfa.x, cfa.y ) / max( cft, 1e-4 ) ), cft ) ); }\nelse ${facingNormal('( vCardCanopy > 0.5 ? uCardFacing : 1.0 )')}`)
      tierTintSplice(shader, CARD_TIER)
    }
    material.customProgramCacheKey = () => 'shared-card'
    return material
  }

  get stats() {
    return { capacity: this.capacity, claimed: this.claimed, used: this.meshes.meshes[0].count, pictures: this.pictures, refused: this.meshes.refused }
  }

  dispose() {
    this.meshes.dispose()
    this.texture.dispose()
    this.table.dispose()
    this.material.dispose()
  }
}
