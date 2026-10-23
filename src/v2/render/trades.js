// The towns' works (DESIGN.md §32 Trades), laid out by layers/towns.js and layers/trades.js: the smithy, the farms' fields and sheds, and a swamp town's boardwalks (boardwalks.js). Prop arrays in the town's frame, merged into the town's mesh as one more part.
import THREE from '../../three-instance.js'
import { LAYER } from '../../textures.js'
import { addGeometry, propArrays } from './signposts.js'
import { TRADES, smithyLayout, fenceRuns } from '../layers/trades.js'
import { boardwalkArrays, boardwalkSolids } from './boardwalks.js'
import { fenceRun } from './craft-fences.js'
import { Striders } from './striders.js'

const WHITE = [1, 1, 1]
const DARK = [0.06, 0.05, 0.05]
const SOOT = [0.28, 0.27, 0.27]
const EMBER = [2.6, 0.9, 0.2]
const IRONISH = [0.22, 0.22, 0.24]
const BURLAP = [0.72, 0.6, 0.42]

// Shared unit primitives, scaled per use.
const UNIT = {
  box: new THREE.BoxGeometry(1, 1, 1),
  cyl: new THREE.CylinderGeometry(0.5, 0.5, 1, 10),
  cyl6: new THREE.CylinderGeometry(0.5, 0.5, 1, 6),
  cone: new THREE.ConeGeometry(0.5, 1, 4),
  ball: new THREE.SphereGeometry(0.5, 8, 6),
  // Half a cylinder along z, the round side up: a forge's arch.
  arch: new THREE.CylinderGeometry(0.5, 0.5, 1, 10, 1, false, -Math.PI / 2, Math.PI).rotateX(-Math.PI / 2),
}

const _m = new THREE.Matrix4()
const _q = new THREE.Quaternion()
const _v = new THREE.Vector3()
const _s = new THREE.Vector3()
const _up = new THREE.Vector3(0, 1, 0)

// A piece in frame `f` (a Matrix4): unit geometry `g` at local (x, y, z) scaled (sx, sy, sz), turned `ry` about y.
function put(out, f, g, x, y, z, sx, sy, sz, layer, tint, ry = 0) {
  _m.compose(_v.set(x, y, z), _q.setFromAxisAngle(_up, ry), _s.set(sx, sy, sz)).premultiply(f)
  addGeometry(out, g, _m, layer, tint)
}

// A w x h beam from point a to point b (Vector3s in frame f), its width level: a box, or `g` (unit, along z).
function beam(out, f, a, b, w, h, layer, tint, g = UNIT.box) {
  const d = new THREE.Vector3().subVectors(b, a)
  const len = d.length()
  const yaw = Math.atan2(d.x, d.z)
  const pitch = Math.atan2(d.y, Math.hypot(d.x, d.z))
  _m.makeRotationY(yaw).multiply(new THREE.Matrix4().makeRotationX(-pitch)).scale(_s.set(w, h, len))
  _m.setPosition((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2).premultiply(f)
  addGeometry(out, g, _m, layer, tint)
}

const frameOf = (town, x, y, z, yaw) => new THREE.Matrix4().makeRotationY(yaw).setPosition(x - town.x, y, z - town.z)

// The open-sided smithy: stone floor, beamed posts, a tiled gable along x, the arched forge at the back with its chimney, the anvils on stumps and the quench tub.
function smithy(out, town, w, detail) {
  const S = TRADES.smithy
  const L = smithyLayout(w.anvils)
  const f = frameOf(town, w.x, w.y, w.z, w.yaw)
  const top = S.post
  const ridge = top + S.rise
  put(out, f, UNIT.box, 0, (w.plinth + 0.12) / 2, 0, S.w, 0.12 - w.plinth, S.d, LAYER.STONE, WHITE)
  for (const [x, z] of L.posts) put(out, f, UNIT.box, x, (top - 0.3) / 2, z, 0.26, top - 0.3, 0.26, LAYER.TIMBER_BEAM, WHITE)
  const V = (x, y, z) => new THREE.Vector3(x, y, z)
  const ex = S.w / 2 - 0.15
  const ez = S.d / 2 - 0.15
  for (const z of [ez, -ez]) beam(out, f, V(-ex - 0.2, top - 0.15, z), V(ex + 0.2, top - 0.15, z), 0.3, 0.3, LAYER.TIMBER_BEAM, WHITE)
  for (const x of [-ex, -1.75, 1.75, ex]) beam(out, f, V(x, top - 0.12, -ez), V(x, top - 0.12, ez), 0.26, 0.26, LAYER.TIMBER_BEAM, WHITE)
  // King posts up from the end ties to the ridge beam.
  for (const x of [-ex, ex]) put(out, f, UNIT.box, x, (top + ridge - 0.28) / 2, 0, 0.2, ridge - 0.28 - top, 0.2, LAYER.TIMBER_BEAM, WHITE)
  beam(out, f, V(-ex - 0.3, ridge - 0.16, 0), V(ex + 0.3, ridge - 0.16, 0), 0.24, 0.24, LAYER.TIMBER_BEAM, WHITE)
  // Two tiled slopes, eave to ridge, with plank sarking under.
  const half = S.d / 2 + S.over
  const slope = Math.hypot(half, S.rise * (half / (S.d / 2)))
  const pitch = Math.atan2(S.rise, S.d / 2)
  for (const side of [1, -1]) {
    const m = new THREE.Matrix4().makeTranslation(0, ridge - (Math.sin(pitch) * slope) / 2, (side * Math.cos(pitch) * slope) / 2)
    m.multiply(new THREE.Matrix4().makeRotationX(side * pitch)).premultiply(f)
    put(out, m, UNIT.box, 0, 0.07, 0, S.w + 2 * S.over, 0.1, slope, LAYER.ROOF_TILE, WHITE)
    put(out, m, UNIT.box, 0, -0.01, 0, S.w + 2 * S.over - 0.05, 0.06, slope - 0.05, LAYER.TIMBER_PLANK, WHITE)
  }
  // The forge: a stone hearth under an arched stone hood, the hood's mouth black inside with the embers on the lip before it, and the chimney rising from its back through the roof.
  const F = L.forge
  put(out, f, UNIT.box, F.x, F.h / 2, F.z, F.w, F.h, F.d, LAYER.STONE, WHITE)
  const mz = F.z + F.d / 2
  put(out, f, UNIT.arch, F.x, F.h, mz - 0.1 - 0.45, 1.4, 1.5, 0.9, LAYER.STONE, WHITE)
  put(out, f, UNIT.arch, F.x, F.h + 0.005, mz - 0.08 - 0.45, 0.9, 1.0, 0.9, LAYER.PLASTER, DARK)
  put(out, f, UNIT.box, F.x, F.h + 0.015, mz - 0.04, 0.8, 0.03, 0.12, LAYER.PLASTER, EMBER)
  put(out, f, UNIT.box, F.x, (F.h + ridge + 0.9) / 2, F.z - 0.25, 0.8, ridge + 0.9 - F.h, 0.7, LAYER.STONE, WHITE)
  put(out, f, UNIT.box, F.x, ridge + 0.95, F.z - 0.25, 0.95, 0.12, 0.85, LAYER.STONE, SOOT)
  for (const a of L.anvils) {
    put(out, f, UNIT.cyl6, a.x, 0.22, a.z, 0.5, 0.45, 0.5, LAYER.TIMBER_BEAM, WHITE)
    put(out, f, UNIT.box, a.x, 0.5, a.z, 0.62, 0.12, 0.24, LAYER.STONE, IRONISH)
    put(out, f, UNIT.box, a.x, 0.6, a.z, 0.48, 0.08, 0.28, LAYER.STONE, IRONISH)
    put(out, f, UNIT.cone, a.x + 0.36, 0.6, a.z, 0.12, 0.26, 0.12, LAYER.STONE, IRONISH, 0)
    if (detail === 2) put(out, f, UNIT.box, a.x - 0.2, 0.66, a.z + 0.1, 0.25, 0.04, 0.05, LAYER.TIMBER_BEAM, WHITE)
  }
  const T = L.tub
  put(out, f, UNIT.cyl, T.x, 0.28, T.z, T.r * 2, 0.56, T.r * 2, LAYER.TIMBER_PLANK, WHITE)
  put(out, f, UNIT.cyl, T.x, 0.565, T.z, T.r * 1.8, 0.01, T.r * 1.8, LAYER.PLASTER, [0.08, 0.12, 0.14])
}

// A field's fence in the town's regional style (craft-fences.js), following the ground. Its tilled earth and furrows are the terrain's (layers/fields.js), its carrots render/carrots.js's.
function field(out, town, w, ground) {
  const c = Math.cos(w.yaw)
  const s = Math.sin(w.yaw)
  const at = (lx, lz, dy = 0) => {
    const x = w.x + lx * c + lz * s
    const z = w.z - lx * s + lz * c
    return new THREE.Vector3(x - town.x, ground(x, z) + dy, z - town.z)
  }
  for (const run of fenceRuns(w.outline, w.gate)) fenceRun(out, run.map(([lx, lz]) => at(lx, lz)), town.biome)
}

// The farm's shed: four posts, plank back and sides, a thatched gable, and barrels and grain sacks under it.
function shed(out, town, w, detail) {
  const S = TRADES.shed
  const f = frameOf(town, w.x, w.y, w.z, w.yaw)
  const h = 2.1
  const hx = S.w / 2 - 0.1
  const hz = S.d / 2 - 0.1
  put(out, f, UNIT.box, 0, (w.plinth + 0.1) / 2, 0, S.w, 0.1 - w.plinth, S.d, LAYER.TIMBER_HEWN, WHITE)
  for (const x of [hx, -hx]) for (const z of [hz, -hz]) put(out, f, UNIT.box, x, h / 2, z, 0.18, h, 0.18, LAYER.TIMBER_BEAM, WHITE)
  put(out, f, UNIT.box, 0, h / 2, -hz, S.w - 0.2, h, 0.06, LAYER.TIMBER_PLANK, WHITE)
  for (const x of [hx, -hx]) put(out, f, UNIT.box, x, h / 2, 0, 0.06, h, S.d - 0.2, LAYER.TIMBER_PLANK, WHITE)
  const rise = 1.1
  const half = S.d / 2 + 0.35
  const pitch = Math.atan2(rise, S.d / 2)
  const slope = half / Math.cos(pitch)
  for (const side of [1, -1]) {
    const m = new THREE.Matrix4().makeTranslation(0, h + rise - (Math.sin(pitch) * slope) / 2, (side * Math.cos(pitch) * slope) / 2)
    m.multiply(new THREE.Matrix4().makeRotationX(side * pitch)).premultiply(f)
    put(out, m, UNIT.box, 0, 0.08, 0, S.w + 0.6, 0.16, slope, LAYER.THATCH, [1.06, 0.98, 0.78])
  }
  for (const x of [hx, -hx]) {
    const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([x, h, hz, x, h, -hz, x, h + rise, 0, x, h, -hz, x, h, hz, x, h + rise, 0], 3))
    g.computeVertexNormals()
    addGeometry(out, g, f, LAYER.TIMBER_PLANK, WHITE)
  }
  for (const [x, z] of [[-0.9, -0.5], [-0.25, -0.6], [-0.6, 0.15]]) {
    put(out, f, UNIT.cyl, x, 0.45, z, 0.6, 0.85, 0.6, LAYER.TIMBER_PLANK, WHITE)
    if (detail === 2) for (const y of [0.2, 0.7]) put(out, f, UNIT.cyl, x, y, z, 0.63, 0.05, 0.63, LAYER.STONE, IRONISH)
  }
  for (const [x, y, z, r] of [[0.7, 0.22, -0.5, 0.3], [1.1, 0.22, -0.4, 0.5], [0.85, 0.5, -0.45, -0.2], [0.9, 0.22, 0.2, 1.2]]) put(out, f, UNIT.ball, x, y, z, 0.55, 0.45, 0.42, LAYER.PLASTER, BURLAP, r)
}

/** Prop arrays for a town's works at `detail`, in the town's frame (placedArrays' shape). `ground(x, z)` is the live ground the fields and boardwalks follow. */
export function tradeArrays(town, detail, ground) {
  const out = propArrays()
  for (const w of town.works) {
    if (w.kind === 'smithy') smithy(out, town, w, detail)
    else if (w.kind === 'field') field(out, town, w, ground)
    else if (w.kind === 'shed') shed(out, town, w, detail)
    else if (w.kind !== 'pen' && w.kind !== 'woodpile') throw new Error(`unknown work ${w.kind}`)
  }
  boardwalkArrays(out, town, ground)
  Striders.addRails(out, town, ground)
  const n = out.position.length / 3
  return { position: Float32Array.from(out.position), normal: Float32Array.from(out.normal), uvProj: Float32Array.from(out.uvProj), texLayer: Float32Array.from(out.texLayer), color: Float32Array.from(out.color), index: Uint32Array.from(out.index), tris: out.index.length / 3, verts: n }
}

/** The works' solids for the walker, oriented boxes with a floor and top: smithy floor, forge, anvils and tub; shed floor and contents; boardwalk. Fields are open ground, and the woodpiles are town props (town-props.js). `ground(x, z)` is the live ground the boardwalks follow. */
export function tradeSolids(town, ground) {
  const out = []
  const add = (w, lx, lz, hx, hz, y0, y1) => {
    const c = Math.cos(w.yaw)
    const s = Math.sin(w.yaw)
    out.push({ x: w.x + lx * c + lz * s, z: w.z - lx * s + lz * c, c, s, hx, hz, y0: w.y + y0, y1: w.y + y1 })
  }
  for (const w of town.works) {
    if (w.kind === 'smithy') {
      const L = smithyLayout(w.anvils)
      add(w, 0, 0, TRADES.smithy.w / 2, TRADES.smithy.d / 2, w.plinth, 0.12)
      add(w, L.forge.x, L.forge.z, L.forge.w / 2, L.forge.d / 2, 0, L.forge.h + 0.6)
      for (const a of L.anvils) add(w, a.x, a.z, 0.3, 0.15, 0, 0.64)
      add(w, L.tub.x, L.tub.z, L.tub.r, L.tub.r, 0, 0.57)
    } else if (w.kind === 'shed') {
      add(w, 0, 0, TRADES.shed.w / 2, TRADES.shed.d / 2, w.plinth, 0.1)
    }
  }
  out.push(...boardwalkSolids(town, ground))
  return out
}
