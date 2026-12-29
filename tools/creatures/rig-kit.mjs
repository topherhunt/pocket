/**
 * Rig a remeshed roster creature from a hand-authored skeleton and animate it.
 *
 *   node tools/creatures/rig-kit.mjs <command> <id> [flags]
 *
 *   frame  <id> [--write] [--flip] [--near deg]   find the mirror plane; --write stores frame.yaw in rigs/<id>.json, --flip turns it 180, --near searches only within 20 of deg
 *   probe  <id>                      numbers in the canonical frame: bbox, side profile, horizontal slices
 *   trace  <id> --from x,y,z --to x,y,z [--n 5]   joint positions along the body tube between two surface points
 *   view   <id> [--bones] [--views side,top,front]  Blender renders with a grid, and the skeleton when --bones
 *   bind   <id>                      Blender: skin the tiers (the adaptive LOD0 alone, once built) to the skeleton -> work/<id>/rig-fixed.glb + rig-map.json
 *   clips  <id> [--sheet [--view side|front|quarter|right]] [clip ...]  build the clip list, print foot diagnostics, optional contact sheets
 *   pack   <id>                      merge every anim-*.glb into work/<id>/rigged.glb for the review page
 *   all    <id> [--sheet]            bind + clips + pack
 *
 * The authored file is tools/creatures/rigs/<id>.json; the format and the
 * workflow are in design/44-rig-kit.md. Canonical frame: forward +X, up +Y,
 * feet on y=0, mirror plane z=0, the creature's LEFT at -Z.
 */

import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { readAccessor, readGlb, writeAccessor, writeGlb } from './apply-rig-edit.mjs'
import { buildClip, clipList, footFaults } from './anim/build.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const WORK = path.join(HERE, 'work')
const RIGS = path.join(HERE, 'rigs')
const BLENDER = '/Applications/Blender.app/Contents/MacOS/Blender'
/** Concurrent Blender processes across every rig-kit caller; each binds in ~300-600 MB. */
const BLENDER_SLOTS = 3
const BLENDER_MB = 1000
/** Roughness for each gloss level in tools/creatures/gloss.json. */
const GLOSS_ROUGHNESS = { 0: 1.0, 0.5: 0.55, 1: 0.3 }

const r4 = (v) => Math.round(v * 1e4) / 1e4
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])

export const rigFileOf = (id) => path.join(RIGS, `${id}.json`)
export function readRig(id) {
  const file = rigFileOf(id)
  if (!fs.existsSync(file)) throw new Error(`no ${path.relative(process.cwd(), file)} -- run: rig-kit.mjs frame ${id} --write`)
  return JSON.parse(fs.readFileSync(file, 'utf8'))
}
const writeRig = (id, rig) => fs.writeFileSync(rigFileOf(id), `${JSON.stringify(rig, null, 2)}\n`)

// --- the mesh, in the canonical frame ---------------------------------------

/**
 * The tiers to bind: the adaptive LOD0 alone once tools/mesh/adaptive/build.mjs has installed it (design/43-remesh.md), else the remesh
 * tiers from batch-mesh's index or, for a person meshed by tools/peoples/mesh.mjs, its state.json. All share the dense source's frame.
 */
function tierFiles(id) {
  const adaptive = path.join(WORK, id, 'meshes', '0-adaptive.glb')
  if (fs.existsSync(adaptive)) return [{ tris: loadPositions(adaptive).I.length / 3, file: adaptive }]
  const remesh = JSON.parse(fs.readFileSync(path.join(WORK, 'batch-remesh.json'), 'utf8'))[id]
  if (remesh?.tiers?.length) return remesh.tiers.map((t) => ({ tris: t.tris, file: path.join(WORK, id, 'meshes', t.file) }))
  const stateFile = path.join(WORK, id, 'state.json')
  const state = fs.existsSync(stateFile) ? JSON.parse(fs.readFileSync(stateFile, 'utf8')) : null
  const mesh = state?.meshes?.find((m) => m.file === state.pickedMesh)
  if (!mesh?.lods?.length) throw new Error(`${id} has no remeshed tiers in work/batch-remesh.json or work/${id}/state.json`)
  const stem = mesh.file.replace(/\.glb$/, '')
  return mesh.lods.map((l) => ({ tris: l.targetTris, file: path.join(WORK, id, 'meshes', `${stem}-lod${l.level}.glb`) }))
}

function loadPositions(file) {
  const { json, bin } = readGlb(file)
  const prim = json.meshes[0].primitives[0]
  return { json, bin, prim, P: readAccessor(json, bin, prim.attributes.POSITION), I: readAccessor(json, bin, prim.indices) }
}

const rotY = (deg) => {
  const c = Math.cos((deg * Math.PI) / 180), s = Math.sin((deg * Math.PI) / 180)
  return (x, z) => [x * c + z * s, -x * s + z * c]
}

/** A frame's turn: yaw about +Y, then, for a mesh modelled standing on a slope, pitch (+ raises the nose) and roll (+ raises the left side). Degrees. */
function frameTurn({ yaw, pitch = 0, roll = 0 }) {
  const turn = rotY(yaw), rad = Math.PI / 180
  const cp = Math.cos(pitch * rad), sp = Math.sin(pitch * rad), cr = Math.cos(roll * rad), sr = Math.sin(roll * rad)
  return (x0, y0, z0) => {
    const [x1, z1] = turn(x0, z0)
    const x = x1 * cp - y0 * sp, y = x1 * sp + y0 * cp
    return [x, y * cr - z1 * sr, y * sr + z1 * cr]
  }
}

/** Raw tier positions -> canonical: the frame's turn, then its shift, so the bbox centres on x, the mirror plane is z=0 and the lowest vertex is y=0. */
function toCanonical(P, frame) {
  const turn = frameTurn(frame)
  const out = new Float32Array(P.length)
  for (let i = 0; i < P.length; i += 3) turn(P[i], P[i + 1], P[i + 2]).forEach((v, k) => { out[i + k] = v + frame.shift[k] })
  return out
}

/** Welded vertices and their edge graph: a UV seam splits a vertex, and a walk over unwelded ones stops at the seam. */
function weld(P, I) {
  const key = new Map(), V = [], remap = new Int32Array(P.length / 3)
  for (let i = 0; i < P.length / 3; i++) {
    const k = `${P[i * 3].toFixed(5)},${P[i * 3 + 1].toFixed(5)},${P[i * 3 + 2].toFixed(5)}`
    if (!key.has(k)) { key.set(k, V.length); V.push([P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]) }
    remap[i] = key.get(k)
  }
  const T = []
  for (let t = 0; t < I.length; t += 3) T.push([remap[I[t]], remap[I[t + 1]], remap[I[t + 2]]])
  const adj = V.map(() => new Set())
  for (const [a, b, c] of T) { adj[a].add(b).add(c); adj[b].add(a).add(c); adj[c].add(a).add(b) }
  return { V, T, adj: adj.map((s) => [...s]) }
}

export function canonicalMesh(id, rig, tier = 0) {
  const { P, I } = loadPositions(tierFiles(id)[tier].file)
  return weld(toCanonical(P, rig.frame), I)
}

// --- frame ------------------------------------------------------------------

/** Mean distance from each mirrored sample point to its nearest mesh vertex, on a hash grid. */
function mirrorScore(pts, all, cell) {
  const grid = new Map()
  const k = (x, y, z) => `${Math.floor(x / cell)},${Math.floor(y / cell)},${Math.floor(z / cell)}`
  for (const p of all) { const kk = k(...p); if (!grid.has(kk)) grid.set(kk, []); grid.get(kk).push(p) }
  let total = 0
  for (const [x, y, z] of pts) {
    const m = [x, y, -z]
    let best = cell * 2
    const [gx, gy, gz] = [Math.floor(m[0] / cell), Math.floor(m[1] / cell), Math.floor(m[2] / cell)]
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) {
      for (const q of grid.get(`${gx + a},${gy + b},${gz + c}`) ?? []) best = Math.min(best, dist(m, q))
    }
    total += best
  }
  return total / pts.length
}

/**
 * The yaw and shift that best put the mesh's mirror plane on z=0 with its long axis on x. Which end is the head is the caller's call.
 * A short, narrow body can mirror better front-to-back than left-to-right (dapplekit); `near` pins the search to the right plane.
 */
function findFrame(id, near = null) {
  const { P, I } = loadPositions(tierFiles(id)[0].file)
  const { V, T } = weld(P, I)
  const pts = V.filter((_, i) => i % Math.max(1, Math.floor(V.length / 1500)) === 0)
  // Mirrored vertices land between the mirror side's vertices on a 2000-triangle
  // mesh, so they are scored against points spread over its surface instead.
  const surface = T.flatMap(([a, b, c]) => [[1, 0, 0], [0, 1, 0], [0, 0, 1], [1 / 3, 1 / 3, 1 / 3], [0.5, 0.5, 0], [0, 0.5, 0.5], [0.5, 0, 0.5],
    [2 / 3, 1 / 6, 1 / 6], [1 / 6, 2 / 3, 1 / 6], [1 / 6, 1 / 6, 2 / 3]].map(([u, v, w]) => [0, 1, 2].map((k) => V[a][k] * u + V[b][k] * v + V[c][k] * w)))
  const size = Math.max(...[0, 1, 2].map((k) => Math.max(...V.map((p) => p[k])) - Math.min(...V.map((p) => p[k]))))
  const placed = (list, yaw, dz) => {
    const turn = rotY(yaw)
    const q = list.map((p) => { const [x, z] = turn(p[0], p[2]); return [x, p[1], z] })
    const zs = V.map((p) => turn(p[0], p[2])[1])
    const mid = (Math.min(...zs) + Math.max(...zs)) / 2 + dz
    return q.map((p) => [p[0], p[1], p[2] - mid])
  }
  const score = (yaw, dz = 0) => mirrorScore(placed(pts, yaw, dz), placed(surface, yaw, dz), size / 25)
  let best = { yaw: 0, s: Infinity, dz: 0 }
  const [from, to] = near == null ? [0, 180] : [near - 20, near + 20]
  for (let yaw = from; yaw < to; yaw += 4) { const s = score(yaw); if (s < best.s) best = { yaw, s, dz: 0 } }
  for (let yaw = best.yaw - 4; yaw <= best.yaw + 4; yaw += 0.5) {
    for (let dz = -0.04 * size; dz <= 0.04 * size; dz += 0.01 * size) {
      const s = score(yaw, dz)
      if (s < best.s) best = { yaw, s, dz }
    }
  }
  const all = V.map((p) => { const [x, z] = rotY(best.yaw)(p[0], p[2]); return [x, p[1], z] })
  const xs = all.map((p) => p[0]), ys = all.map((p) => p[1]), zs = all.map((p) => p[2])
  const midZ = (Math.min(...zs) + Math.max(...zs)) / 2 + best.dz
  return {
    yaw: r4(((best.yaw % 360) + 360) % 360),
    shift: [r4(-(Math.min(...xs) + Math.max(...xs)) / 2), r4(-Math.min(...ys)), r4(-midZ)],
    symmetry: r4(best.s / size),
  }
}

// --- probe ------------------------------------------------------------------

/**
 * The cross-section of the mesh at height y, as connected loops: each loop's
 * centre and extent. Low slices find feet and leg columns, one loop per leg.
 */
export function sliceAt(mesh, y) {
  const { V, T } = mesh
  const parent = new Map()
  const find = (a) => { while (parent.get(a) !== a) { parent.set(a, parent.get(parent.get(a))); a = parent.get(a) } return a }
  const pts = new Map()
  for (const tri of T) {
    const hits = []
    for (let e = 0; e < 3; e++) {
      const a = tri[e], b = tri[(e + 1) % 3]
      const ya = V[a][1], yb = V[b][1]
      if ((ya - y) * (yb - y) >= 0 || ya === yb) continue
      const u = (y - ya) / (yb - ya)
      const k = a < b ? `${a}_${b}` : `${b}_${a}`
      if (!pts.has(k)) pts.set(k, [V[a][0] + (V[b][0] - V[a][0]) * u, V[a][2] + (V[b][2] - V[a][2]) * u])
      if (!parent.has(k)) parent.set(k, k)
      hits.push(k)
    }
    if (hits.length === 2) parent.set(find(hits[0]), find(hits[1]))
  }
  const loops = new Map()
  for (const k of pts.keys()) { const r = find(k); if (!loops.has(r)) loops.set(r, []); loops.get(r).push(pts.get(k)) }
  return [...loops.values()].filter((l) => l.length >= 3).map((l) => {
    const xs = l.map((p) => p[0]), zs = l.map((p) => p[1])
    return {
      x: r4(xs.reduce((s, v) => s + v, 0) / l.length), z: r4(zs.reduce((s, v) => s + v, 0) / l.length),
      x0: r4(Math.min(...xs)), x1: r4(Math.max(...xs)), z0: r4(Math.min(...zs)), z1: r4(Math.max(...zs)),
    }
  }).sort((a, b) => b.x - a.x || a.z - b.z)
}

function probe(id) {
  const rig = readRig(id)
  const mesh = canonicalMesh(id, rig)
  const { V } = mesh
  const ext = [0, 1, 2].map((k) => [Math.min(...V.map((p) => p[k])), Math.max(...V.map((p) => p[k]))])
  const f = (v) => v.toFixed(3).padStart(6)
  console.log(`${id}  canonical frame (forward +X, up +Y, left -Z), yaw ${rig.frame.yaw}`)
  console.log(`  bbox x ${f(ext[0][0])}..${f(ext[0][1])}  y ${f(ext[1][0])}..${f(ext[1][1])}  z ${f(ext[2][0])}..${f(ext[2][1])}`)
  console.log('\n  side profile, tail (-x) to head (+x): at each x, mesh y-range and z half-width')
  const n = 16, [x0, x1] = ext[0]
  for (let i = 0; i < n; i++) {
    const a = x0 + ((x1 - x0) * i) / n, b = x0 + ((x1 - x0) * (i + 1)) / n
    const band = V.filter((p) => p[0] >= a && p[0] <= b)
    if (!band.length) continue
    const ys = band.map((p) => p[1]), zs = band.map((p) => Math.abs(p[2]))
    console.log(`  x ${f((a + b) / 2)}   y ${f(Math.min(...ys))}..${f(Math.max(...ys))}   |z| <= ${f(Math.max(...zs))}`)
  }
  const h = ext[1][1]
  console.log('\n  horizontal slices: one line per separate loop of mesh (legs show as one loop each)')
  for (const frac of [0.02, 0.08, 0.15, 0.25, 0.35, 0.5, 0.65, 0.8]) {
    const loops = sliceAt(mesh, h * frac)
    console.log(`  y ${f(h * frac)} (${Math.round(frac * 100)}%): ${loops.length} loop(s)`)
    for (const l of loops.slice(0, 10)) console.log(`      centre x ${f(l.x)} z ${f(l.z)}   x ${f(l.x0)}..${f(l.x1)}  z ${f(l.z0)}..${f(l.z1)}`)
    if (loops.length > 10) console.log(`      ... ${loops.length - 10} more`)
  }
}

// --- trace ------------------------------------------------------------------

/**
 * Joint positions INSIDE a tube -- a tail, a neck, a serpent -- between two
 * surface points: vertices are binned by geodesic distance from `from`, kept
 * only near the shortest surface path (so a leg branching off the tube does not
 * drag a bin's centre), and each bin's centroid is a joint.
 */
function trace(id, from, to, n) {
  const mesh = canonicalMesh(id, readRig(id))
  const { V, adj } = mesh
  const nearest = (p) => V.reduce((b, v, i) => (dist(v, p) < dist(V[b], p) ? i : b), 0)
  const geodesic = (src) => {
    const d = new Float64Array(V.length).fill(Infinity)
    d[src] = 0
    const heap = [[0, src]]
    while (heap.length) {
      heap.sort((a, b) => a[0] - b[0])
      const [dv, v] = heap.shift()
      if (dv > d[v]) continue
      for (const w of adj[v]) {
        const nd = dv + dist(V[v], V[w])
        if (nd < d[w]) { d[w] = nd; heap.push([nd, w]) }
      }
    }
    return d
  }
  const a = nearest(from), b = nearest(to)
  const da = geodesic(a), db = geodesic(b)
  const D = da[b]
  if (!Number.isFinite(D)) throw new Error('the two points are on disconnected parts of the mesh')
  const out = []
  for (let k = 0; k < n; k++) {
    const t = (k + 0.5) / n
    const ring = V.filter((_, i) => Math.abs(da[i] / D - t) < 0.5 / n && da[i] + db[i] < D * 1.6)
    if (!ring.length) { out.push(null); continue }
    out.push([0, 1, 2].map((c) => r4(ring.reduce((s, p) => s + p[c], 0) / ring.length)))
  }
  console.log(`surface path ${D.toFixed(3)} long, ${n} joint positions from --from to --to:`)
  for (const p of out) console.log(`  ${p ? JSON.stringify(p) : '(empty bin)'}`)
}

// --- the skeleton -----------------------------------------------------------

/** Expand `.L` joints marked `mirror` into `.R` twins across z=0, and legs/wings/arms with `mirror` into their right-side copies. */
export function expandRig(rig) {
  const joints = []
  const R = (name) => name.replace(/\.L$/, '.R')
  for (const j of rig.joints) {
    joints.push(j)
    if (!j.mirror) continue
    if (!j.name.endsWith('.L')) throw new Error(`joint ${j.name} has mirror but its name does not end in .L`)
    if (!(j.at[2] < 0)) throw new Error(`joint ${j.name} is on the left (.L) but its z ${j.at[2]} is not negative -- the left is -Z`)
    const flip = (p) => [p[0], p[1], -p[2]]
    joints.push({ name: R(j.name), parent: j.parent?.endsWith('.L') ? R(j.parent) : j.parent, at: flip(j.at), ...(j.tip ? { tip: flip(j.tip) } : {}) })
  }
  const names = new Set()
  for (const j of joints) {
    if (names.has(j.name)) throw new Error(`joint ${j.name} is listed twice`)
    names.add(j.name)
  }
  for (const j of joints) if (j.parent && !names.has(j.parent)) throw new Error(`joint ${j.name} has parent ${j.parent}, which is not a joint`)
  if (joints.filter((j) => !j.parent).length !== 1) throw new Error('a rig needs exactly one root joint (parent null)')
  const mirrored = (v) => (typeof v === 'string' ? R(v)
    : Array.isArray(v) ? v.map(mirrored)
      : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [R(k), mirrored(x)])) : v)
  const pairs = (list = []) => list.flatMap(({ mirror, ...g }) => {
    if (!mirror) return [g]
    // A chain name without .L maps to itself, so the right copy would silently drive the left joints.
    const unpaired = g.chain.filter((n) => !n.endsWith('.L'))
    if (unpaired.length) throw new Error(`${g.id} mirrors to ${mirror} but ${unpaired.join(', ')} do not end in .L`)
    // A turn mirrored across z = 0 keeps its angle and flips its axis in the plane.
    const fold = g.fold?.map((f) => ({ ...f, bone: R(f.bone), axis: [-f.axis[0], -f.axis[1], f.axis[2]] }))
    return [g, { ...mirrored(g), id: mirror, ...(g.side ? { side: -g.side } : {}), ...(g.hingeAxis ? { hingeAxis: g.hingeAxis } : {}), ...(fold ? { fold } : {}) }]
  })
  const ripple = (rig.ripple ?? []).flatMap((c) => (c.every((n) => n.endsWith('.L')) && names.has(R(c[0])) ? [c, c.map(R)] : [c]))
  const out = { ...rig, joints, legs: pairs(rig.legs), wings: pairs(rig.wings), arms: pairs(rig.arms), ...(rig.ripple ? { ripple } : {}) }
  for (const c of ripple) for (const n of c) if (!names.has(n)) throw new Error(`ripple names ${n}, which is not a joint`)
  for (const g of ['spine', 'head', 'tail']) for (const n of out[g] ?? []) if (!names.has(n)) throw new Error(`${g} names ${n}, which is not a joint`)
  if (out.maw && !names.has(out.maw.joint)) throw new Error(`maw names ${out.maw.joint}, which is not a joint`)
  for (const g of ['legs', 'wings', 'arms']) {
    for (const c of out[g]) for (const n of c.chain) if (!names.has(n)) throw new Error(`${g} ${c.id} names ${n}, which is not a joint`)
  }
  return out
}

/** Where each joint's bone ends: its `tip`, its only child, its child in a named body chain, or a short stub along its parent's bone. */
function boneTails(rig) {
  const byName = new Map(rig.joints.map((j) => [j.name, j]))
  const chained = new Set([...(rig.spine ?? []), ...(rig.head ?? []), ...(rig.tail ?? [])])
  return rig.joints.map((j) => {
    const kids = rig.joints.filter((c) => c.parent === j.name)
    let tail = j.tip ?? (kids.length === 1 ? kids[0].at : kids.find((c) => chained.has(c.name))?.at ?? kids[0]?.at)
    if (!tail || dist(tail, j.at) < 1e-4) {
      const p = j.parent ? byName.get(j.parent).at : [j.at[0] - 0.05, j.at[1], j.at[2]]
      const d = sub(j.at, p), l = Math.hypot(...d) || 1
      tail = [0, 1, 2].map((k) => j.at[k] + (d[k] / l) * 0.03)
    }
    return { name: j.name, parent: j.parent, head: j.at, tail }
  })
}

/**
 * `rigid: [{ bone, min, max, soft? }]`: every vertex inside the box (canonical frame) is bound wholly
 * to `bone`, fading to its heat weights over `soft` metres outside. Heat weighting hands a shell, a
 * horn or a growth that overhangs the legs to whichever bone it can see, so it folds with a stride.
 */
function rigidOf(rig) {
  const names = new Set(rig.joints.map((j) => j.name))
  for (const r of rig.rigid ?? []) if (!names.has(r.bone)) throw new Error(`rigid box names bone ${r.bone}, which is not a joint`)
  return (rig.rigid ?? []).map(({ bone, min, max, soft = 0 }) => ({ bone, min, max, soft }))
}

// --- Blender ----------------------------------------------------------------

const alive = (pid) => { try { process.kill(pid, 0); return true } catch { return false } }

/**
 * Run a Blender script under a machine-wide slot: at most BLENDER_SLOTS at once
 * across every rig-kit process, each killed if it passes BLENDER_MB. Fanned-out
 * agents each call this, and nothing else keeps their total under the memory cap.
 */
export function runBlender(script, args) {
  const lockRoot = path.join(WORK, '.blender-slots')
  fs.mkdirSync(lockRoot, { recursive: true })
  let slot = null
  const deadline = Date.now() + 30 * 60 * 1000
  while (slot === null) {
    for (let i = 0; i < BLENDER_SLOTS && slot === null; i++) {
      const dir = path.join(lockRoot, `slot-${i}`)
      try { fs.mkdirSync(dir); fs.writeFileSync(path.join(dir, 'pid'), String(process.pid)); slot = dir } catch {
        const pidFile = path.join(dir, 'pid')
        const pid = fs.existsSync(pidFile) ? Number(fs.readFileSync(pidFile, 'utf8')) : 0
        const age = fs.existsSync(dir) ? Date.now() - fs.statSync(dir).mtimeMs : 0
        if ((pid && !alive(pid)) || (!pid && age > 10000)) fs.rmSync(dir, { recursive: true, force: true })
      }
    }
    if (slot === null) {
      if (Date.now() > deadline) throw new Error('waited 30 minutes for a Blender slot')
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 2000) // sleeps in this process: no program is launched to wait
    }
  }
  const watch = `"$0" "$@" & p=$!
    while kill -0 $p 2>/dev/null; do r=$(($(/bin/ps -o rss= -p $p || echo 0) / 1024)); if [ -n "$r" ] && [ "$r" -gt ${BLENDER_MB} ]; then kill -9 $p; echo "rig-kit: Blender passed ${BLENDER_MB} MB, killed" >&2; exit 9; fi; /bin/sleep 1; done; wait $p`
  try {
    return execFileSync('/bin/sh', ['-c', watch, BLENDER, '--background', '--factory-startup', '--python', script, '--', ...args],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 << 20 })
  } catch (e) {
    const said = `${e.stdout ?? ''}\n${e.stderr ?? ''}`.split('\n').filter((l) => /Error|error|rig-kit|Traceback|line \d+/.test(l))
    throw new Error(`Blender failed: ${said.slice(-10).join('\n') || e.message}`)
  } finally {
    fs.rmSync(slot, { recursive: true, force: true })
  }
}
const KIT_PY = path.join(HERE, 'rig-kit.py')
const SHEET_PY = path.join(HERE, 'anim', 'sheet.py')

/** Write each tier, moved into the canonical frame, to work/<id>/rigkit/tier-<tris>.glb. */
function canonicalTiers(id, rig) {
  const dir = path.join(WORK, id, 'rigkit')
  fs.mkdirSync(dir, { recursive: true })
  const turn = frameTurn(rig.frame)
  return tierFiles(id).map(({ tris, file }) => {
    const { json, bin } = readGlb(file)
    for (const prim of json.meshes.flatMap((m) => m.primitives)) {
      const P = toCanonical(readAccessor(json, bin, prim.attributes.POSITION), rig.frame)
      writeAccessor(json, bin, prim.attributes.POSITION, P)
      const acc = json.accessors[prim.attributes.POSITION]
      acc.min = [0, 1, 2].map((k) => Math.min(...P.filter((_, i) => i % 3 === k)))
      acc.max = [0, 1, 2].map((k) => Math.max(...P.filter((_, i) => i % 3 === k)))
      if (prim.attributes.NORMAL !== undefined) {
        const N = readAccessor(json, bin, prim.attributes.NORMAL)
        for (let i = 0; i < N.length; i += 3) N.set(turn(N[i], N[i + 1], N[i + 2]), i)
        writeAccessor(json, bin, prim.attributes.NORMAL, N)
      }
    }
    const out = path.join(dir, `tier-${tris}.glb`)
    writeGlb(out, json, bin)
    return { tris, file: out }
  })
}

function view(id, { bones, views }) {
  const rig = readRig(id)
  const [top] = canonicalTiers(id, rig)
  const dir = path.join(WORK, id, 'rigkit')
  const args = ['view', '--mesh', top.file, '--out', path.join(dir, 'view'), '--views', views]
  if (bones) {
    const jf = path.join(dir, 'bones.json')
    fs.writeFileSync(jf, JSON.stringify(boneTails(expandRig(rig))))
    args.push('--bones', jf)
  }
  const out = runBlender(KIT_PY, args)
  for (const l of out.split('\n').filter((x) => x.startsWith('rig-kit: view'))) console.log(l.replace('rig-kit: view ', ''))
  for (const v of views.split(',')) console.log(path.join(dir, `view-${v}.png`))
}

// --- bind and the rig map ---------------------------------------------------

function glossOf(id, rig) {
  if (rig.gloss !== undefined) return GLOSS_ROUGHNESS[rig.gloss]
  const g = JSON.parse(fs.readFileSync(path.join(HERE, 'gloss.json'), 'utf8')).gloss[id]
  if (g === undefined) throw new Error(`${id} has no entry in tools/creatures/gloss.json`)
  return GLOSS_ROUGHNESS[g]
}

/** The rig map gait.mjs and pose.mjs read, in the canonical frame. */
export function rigMap(rig) {
  const at = new Map(rig.joints.map((j) => [j.name, j.at]))
  const ys = rig.joints.map((j) => j.at[1])
  const ground = Math.min(...ys), height = Math.max(...ys) - ground
  const centre = [0, 1, 2].map((k) => rig.joints.reduce((s, j) => s + j.at[k], 0) / rig.joints.length)
  const parentOf = new Map(rig.joints.map((j) => [j.name, j.parent]))
  const legs = rig.legs.map((l) => {
    if (l.chain.length < 3) throw new Error(`leg ${l.id} has ${l.chain.length} joints, the IK needs at least 3`)
    for (let i = 1; i < l.chain.length; i++) {
      if (dist(at.get(l.chain[i]), at.get(l.chain[i - 1])) < 1e-3) throw new Error(`leg ${l.id} has a zero-length bone at ${l.chain[i]}`)
      if (parentOf.get(l.chain[i]) !== l.chain[i - 1]) throw new Error(`leg ${l.id}: ${l.chain[i]} is not the child of ${l.chain[i - 1]}`)
    }
    const foot = l.chain.at(-1), p = at.get(foot)
    return {
      id: l.id, foot, ...(l.toe ? { toe: l.toe } : {}), chain: l.chain, attach: parentOf.get(l.chain[0]),
      ...(l.give ? { give: l.give } : {}), ...(l.hingeAxis ? { hingeAxis: l.hingeAxis } : {}),
      restFoot: p.map(r4), station: { fore: r4(p[0] - centre[0]), lat: r4(-(p[2] - centre[2])) },
    }
  })
  const fores = legs.map((l) => l.station.fore)
  const spread = fores.length ? Math.max(...fores) - Math.min(...fores) : 0
  const hipHeight = legs.length ? legs.reduce((s, l) => s + at.get(l.chain[0])[1], 0) / legs.length - ground : 0
  const length = Math.max(...rig.joints.map((j) => j.at[0])) - Math.min(...rig.joints.map((j) => j.at[0]))
  return {
    source: 'rig-fixed.glb',
    note: `Written by tools/creatures/rig-kit.mjs from rigs/${rig.id}.json; edit that file, not this one.`,
    plan: rig.plan,
    frame: { forward: [1, 0, 0], lateral: [0, 0, -1], centre: centre.map(r4), yawDegrees: 0 },
    ground: r4(ground),
    height: r4(height),
    wheelbase: r4(rig.wheelbase ?? (spread > 0.2 * height ? spread : hipHeight > 0 ? hipHeight : length / 2)),
    spine: rig.spine ?? [], head: rig.head ?? [], tail: rig.tail ?? [],
    legs,
    ...(rig.wings?.length ? { wings: rig.wings.map(({ id, side, chain, fold }) => ({ id, side, chain, ...(fold ? { fold } : {}) })) } : {}),
    ...(rig.arms?.length ? { arms: rig.arms.map(({ mirror, ...a }) => a) } : {}),
    ...(rig.faceYaw ? { faceYaw: rig.faceYaw } : {}),
    ...(rig.extraHeads ? { extraHeads: rig.extraHeads } : {}),
    ...(rig.extraTails ? { extraTails: rig.extraTails } : {}),
    ...(rig.ripple ? { ripple: rig.ripple } : {}),
    ...(rig.perch ? { perch: rig.perch } : {}),
    ...(rig.maw ? { maw: rig.maw } : {}),
    ...(rig.tongue ? { tongue: rig.tongue } : {}),
    ...(rig.hover ? { hover: rig.hover } : {}),
    ...(rig.styles ? { styles: rig.styles } : {}),
    clips: rig.clips ?? [],
    ...(rig.clipTweaks ? { clipTweaks: rig.clipTweaks } : {}),
    ...(rig.extraClips ? { extraClips: rig.extraClips } : {}),
    unclaimed: [],
  }
}

function bind(id) {
  const rig = expandRig(readRig(id))
  const map = rigMap(rig)
  const tiers = canonicalTiers(id, rig)
  const dir = path.join(WORK, id)
  const jf = path.join(dir, 'rigkit', 'bones.json')
  fs.writeFileSync(jf, JSON.stringify(boneTails(rig)))
  const rf = path.join(dir, 'rigkit', 'rigid.json')
  fs.writeFileSync(rf, JSON.stringify(rigidOf(rig)))
  const out = runBlender(KIT_PY, ['bind', '--tiers', tiers.map((t) => `${t.tris}=${t.file}`).join(','), '--bones', jf, '--rigid', rf,
    '--roughness', String(glossOf(id, rig)), '--out', path.join(dir, 'rig-fixed.glb'),
    // A crowd crosses LOD lines mid-gesture, so a person's lower tiers copy the top tier's weights instead of their own heat bind.
    ...(rig.plan === 'human' ? ['--weights', 'transfer'] : [])])
  fs.writeFileSync(path.join(dir, 'rig-map.json'), JSON.stringify(map, null, 2))
  for (const l of out.split('\n').filter((x) => x.startsWith('rig-kit:'))) console.log(l)
  return map
}

// --- clips and pack ---------------------------------------------------------

const mm = (v) => `${(v * 1000).toFixed(1)}mm`

/** Rewrite rig-map.json from rigs/<id>.json so clip edits apply without a rebind; joint edits still need one. */
export function refreshMap(id) {
  const rig = expandRig(readRig(id))
  const bound = fs.readFileSync(path.join(WORK, id, 'rigkit', 'bones.json'), 'utf8')
  if (JSON.stringify(boneTails(rig)) !== bound) throw new Error(`rigs/${id}.json joints changed since the last bind -- run: rig-kit.mjs all ${id}`)
  const rf = path.join(WORK, id, 'rigkit', 'rigid.json')
  if (JSON.stringify(rigidOf(rig)) !== (fs.existsSync(rf) ? fs.readFileSync(rf, 'utf8') : '[]')) throw new Error(`rigs/${id}.json rigid changed since the last bind -- run: rig-kit.mjs all ${id}`)
  const map = rigMap(rig)
  fs.writeFileSync(path.join(WORK, id, 'rig-map.json'), JSON.stringify(map, null, 2))
  return map
}

function clips(id, { sheets, only, view = 'side' }) {
  const map = refreshMap(id)
  const listed = clipList(map)
  const names = only.length ? only.map((n) => listed.find((l) => l.split('/').at(-1) === n) ?? n) : listed
  if (!names.length) throw new Error(`rigs/${id}.json lists no clips`)
  let bad = 0
  for (const name of names) {
    const { stats, spec, name: base } = buildClip(id, name)
    const warn = footFaults(spec, stats)
    if (warn.length) bad++
    console.log(`${base.padEnd(12)} slide ${mm(stats.stanceSlide)}  sink ${mm(stats.penetration)}  float ${mm(stats.stanceFloat)}  ik ${mm(stats.ikStance)}/${mm(stats.ikSwing)}  loop ${(stats.loopGap * 180 / Math.PI).toFixed(2)}deg ${warn.join(' ')}`)
    if (sheets) console.log(`             sheet ${sheet(id, base, view)}`)
  }
  return bad
}

/** A contact sheet per clip, through the same slot and memory cap as every Blender run. */
function sheet(id, name, view) {
  const dir = path.join(WORK, id)
  const out = path.join(dir, 'sheets', `${name}-${view}.png`)
  fs.mkdirSync(path.dirname(out), { recursive: true })
  runBlender(SHEET_PY, ['--in', path.join(dir, `anim-${name}.glb`), '--out', out, '--forward', '1', '0', '--ground', '0', '--frames', '8', '--view', view])
  return out
}

/**
 * `glow: { color, strength, warm?, bright?, steady?, boxes? }`: an emissive mask baked per vertex as
 * `_GLOW`, 1 inside any box (canonical frame) fading to 0 over its `soft` metres, or 1 everywhere
 * without boxes. `warm` further keys it on orange albedo in the shader, so cracks glow and the skin
 * between them does not; `bright` keys it on pale albedo, so eyes glow and the dark face around them
 * does not; `violet` keys it on purple albedo. `steady` drops the fire flicker, which lives in src/creature-glow.js.
 */
function glowOf(rig) {
  if (!rig.glow) return null
  const { color, strength, warm = false, bright = false, violet = false, steady = false, boxes = [] } = rig.glow
  if (color?.length !== 3 || !(strength > 0)) throw new Error(`rigs/${rig.id}.json glow needs color [r,g,b] and strength > 0`)
  if (warm + bright + violet > 1) throw new Error(`rigs/${rig.id}.json glow keys on one of warm, bright and violet albedo`)
  return { color, strength, warm, bright, violet, steady, boxes: boxes.map(({ min, max, soft = 0 }) => ({ min, max, soft })) }
}

function glowMask(boxes, p) {
  if (!boxes.length) return 1
  let best = 0
  for (const { min, max, soft } of boxes) {
    const d = Math.hypot(...[0, 1, 2].map((k) => Math.max(min[k] - p[k], 0, p[k] - max[k])))
    best = Math.max(best, d === 0 ? 1 : soft > 0 ? Math.max(0, 1 - d / soft) : 0)
  }
  return best
}

/** One GLB with the rig and every built clip, for the review page. */
function pack(id) {
  const map = JSON.parse(fs.readFileSync(path.join(WORK, id, 'rig-map.json'), 'utf8'))
  const dir = path.join(WORK, id)
  const { json, bin } = readGlb(path.join(dir, 'rig-fixed.glb'))
  const parts = [bin]
  let at = bin.length
  json.animations = []
  const append = (bytes) => {
    const pad = (4 - (at % 4)) % 4
    if (pad) { parts.push(Buffer.alloc(pad)); at += pad }
    json.bufferViews.push({ buffer: 0, byteOffset: at, byteLength: bytes.length })
    parts.push(Buffer.from(bytes)); at += bytes.length
    return json.bufferViews.length - 1
  }
  const glow = glowOf(readRig(id))
  if (glow) {
    for (const mesh of json.meshes) {
      for (const prim of mesh.primitives) {
        const pos = readAccessor(json, bin, prim.attributes.POSITION)
        const mask = new Float32Array(pos.length / 3)
        for (let i = 0; i < mask.length; i++) mask[i] = glowMask(glow.boxes, [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]])
        json.accessors.push({ bufferView: append(Buffer.from(mask.buffer)), componentType: 5126, count: mask.length, type: 'SCALAR' })
        prim.attributes._GLOW = json.accessors.length - 1
      }
      mesh.extras = { ...mesh.extras, glow: { color: glow.color, strength: glow.strength, warm: glow.warm, bright: glow.bright, violet: glow.violet, steady: glow.steady } }
    }
  }
  const names = clipList(map).map((n) => n.split('/').at(-1))
  for (const name of names) {
    const file = path.join(dir, `anim-${name}.glb`)
    if (!fs.existsSync(file)) throw new Error(`no ${path.basename(file)} -- run clips first`)
    const a = readGlb(file)
    const anim = a.json.animations[0]
    const accMap = new Map()
    const take = (i) => {
      if (accMap.has(i)) return accMap.get(i)
      const acc = a.json.accessors[i], view = a.json.bufferViews[acc.bufferView]
      const bytes = a.bin.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength)
      json.accessors.push({ ...acc, bufferView: append(bytes), byteOffset: 0 })
      accMap.set(i, json.accessors.length - 1)
      return json.accessors.length - 1
    }
    json.animations.push({
      name,
      samplers: anim.samplers.map((s) => ({ ...s, input: take(s.input), output: take(s.output) })),
      channels: anim.channels.map((c) => {
        const nodeName = a.json.nodes[c.target.node].name
        const node = json.nodes.findIndex((n) => n.name === nodeName)
        if (node < 0) throw new Error(`${name} drives ${nodeName}, which rig-fixed.glb does not have`)
        return { ...c, target: { ...c.target, node } }
      }),
    })
  }
  const out = Buffer.concat(parts)
  json.buffers[0].byteLength = out.length
  writeGlb(path.join(dir, 'rigged.glb'), json, out)
  console.log(`rigged.glb: ${names.length} clips (${names.join(', ')}), ${Math.round(out.length / 1024)} KB`)
  writeIndex()
}

/** work/batch-rig.json, what the review page reads: every packed creature's tiers and clips. Rebuilt whole by each pack, so concurrent packs cannot drop each other's entries. */
function writeIndex() {
  const index = {}
  for (const id of fs.readdirSync(WORK).sort()) {
    const file = path.join(WORK, id, 'rigged.glb')
    if (!fs.existsSync(file)) continue
    const { json } = readGlb(file)
    index[id] = { tiers: json.meshes.map((m) => Number(m.name.replace('tier', ''))).sort((a, b) => b - a), clips: json.animations.map((a) => a.name) }
  }
  const tmp = path.join(WORK, `.batch-rig-${process.pid}.json`)
  fs.writeFileSync(tmp, `${JSON.stringify(index, null, 1)}\n`)
  fs.renameSync(tmp, path.join(WORK, 'batch-rig.json'))
}

// --- main -------------------------------------------------------------------

function main() {
  const [cmd, id, ...rest] = process.argv.slice(2)
  const flag = (n) => rest.includes(`--${n}`)
  const val = (n, d) => (rest.includes(`--${n}`) ? rest[rest.indexOf(`--${n}`) + 1] : d)
  const vec = (n) => val(n).split(',').map(Number)
  if (!cmd || !id) { console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('*/')[0]); process.exit(1) }
  if (cmd === 'frame') {
    const found = findFrame(id, rest.includes('--near') ? Number(val('near')) : null)
    if (flag('flip')) { found.yaw = r4((found.yaw + 180) % 360); found.shift = [-found.shift[0], found.shift[1], -found.shift[2]] }
    console.log(`${id}: yaw ${found.yaw}, shift ${found.shift.join(',')}, mirror misfit ${found.symmetry} (mean mirror gap as a fraction of size: ~0.03 is a normal lumpy mesh, above ~0.06 suspect the plane)`)
    if (flag('write')) {
      const rig = fs.existsSync(rigFileOf(id)) ? readRig(id) : { id, plan: null, joints: [], clips: [] }
      rig.frame = { yaw: found.yaw, shift: found.shift }
      writeRig(id, rig)
      console.log(`wrote frame to rigs/${id}.json -- check the side view: the head must be on the right (+X); if not, rerun with --flip`)
    }
  } else if (cmd === 'probe') probe(id)
  else if (cmd === 'trace') trace(id, vec('from'), vec('to'), Number(val('n', 5)))
  else if (cmd === 'view') view(id, { bones: flag('bones'), views: val('views', 'side,top,front') })
  else if (cmd === 'bind') bind(id)
  else if (cmd === 'clips') {
    const view = val('view', 'side')
    process.exitCode = clips(id, { sheets: flag('sheet'), view, only: rest.filter((a) => !a.startsWith('--') && a !== view) }) ? 1 : 0
  }
  else if (cmd === 'pack') pack(id)
  else if (cmd === 'all') {
    bind(id)
    const bad = clips(id, { sheets: flag('sheet'), only: [] })
    pack(id)
    if (bad) { console.log(`${bad} clip(s) flagged above`); process.exitCode = 1 }
  } else throw new Error(`unknown command ${cmd}`)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main()
