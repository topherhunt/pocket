/**
 * Work out how a bird holds its wings shut and write it to the rig as `wings[].fold` (design/44-rig-kit.md "Candidate clips").
 *
 *   node tools/creatures/oh/fold-wings.mjs <id...>     fit, write rigs/<id>.json and the working rig map
 *
 * Each wing joint takes one turn. The search lays the wing's skin along the flank: against the body but not in it,
 * trailing toward the tail with its upper side out, no higher than the back, clear of the ground, and stretching the shoulder's skin as little as it can.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { readRig, refreshMap } from '../rig-kit.mjs'
import { decompose } from './glb.ts'
import { below, readSkin, skinned, trunkOf } from './solver/body-check.ts'
import { foldWing, namesOf } from './solver/gait.ts'
import { poser } from './solver/limb.ts'
import { loadSkeleton, qConj, qMul, qRotate } from './solver/skeleton.ts'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const CELLS = 14

/** The body's half width by height and length, from its trunk's skin; a gap inside the outline takes its neighbours' width. */
function flank(at, trunk) {
  const lo = [Infinity, Infinity], hi = [-Infinity, -Infinity]
  for (const v of trunk) for (const k of [0, 1]) { lo[k] = Math.min(lo[k], at[v * 3 + k]); hi[k] = Math.max(hi[k], at[v * 3 + k]) }
  const cell = (k, x) => Math.floor(((x - lo[k]) / (hi[k] - lo[k])) * CELLS)
  const w = new Float32Array(CELLS * CELLS), top = new Float32Array(CELLS).fill(-Infinity)
  for (const v of trunk) {
    const i = Math.min(CELLS - 1, cell(0, at[v * 3])), j = Math.min(CELLS - 1, cell(1, at[v * 3 + 1]))
    w[i * CELLS + j] = Math.max(w[i * CELLS + j], Math.abs(at[v * 3 + 2]))
    top[i] = Math.max(top[i], at[v * 3 + 1])
  }
  for (let pass = 0; pass < 3; pass++) for (let i = 0; i < CELLS; i++) for (let j = 0; j < CELLS; j++) if (!w[i * CELLS + j]) {
    const near = [[0, 1], [0, -1], [1, 0], [-1, 0]].map(([a, b]) => (i + a >= 0 && i + a < CELLS && j + b >= 0 && j + b < CELLS ? w[(i + a) * CELLS + j + b] : 0)).filter(Boolean)
    if (near.length > 1) w[i * CELLS + j] = near.reduce((a, b) => a + b) / near.length
  }
  for (let i = 1; i < CELLS; i++) if (top[i] === -Infinity) top[i] = top[i - 1]
  return {
    width: (x, y) => { const i = cell(0, x), j = cell(1, y); return i < 0 || j < 0 || i >= CELLS || j >= CELLS ? 0 : w[i * CELLS + j] },
    back: (x) => top[Math.max(0, Math.min(CELLS - 1, cell(0, x)))],
    tail: lo[0],
  }
}

function fitWing(id, wing, map, skel, skin, layer) {
  const { byName } = namesOf(skel)
  const bones = [...new Set(wing.chain)].slice(0, 3)
  const joints = bones.map((b) => byName.get(b))
  const mine = below(skel, joints[0])
  const size = map.height
  const bind = skinned(skin, (j) => skel.world(j))
  const wings = new Set(map.wings.flatMap((w) => [...below(skel, byName.get(w.chain[0]))]))
  const trunk = trunkOf(skel, map, skin).filter((v) => !wings.has(skin.owner[v]))
  const body = flank(bind, trunk)
  const verts = skin.owner.flatMap((j, v) => (mine.has(j) ? [v] : []))
  const own = new Set(verts), edges = []
  for (let f = 0; f < skin.faces.length; f += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) {
    const [p, q] = [skin.faces[f + a], skin.faces[f + b]]
    if (p < q && (own.has(p) || own.has(q))) { const l = Math.hypot(...[0, 1, 2].map((k) => bind[p * 3 + k] - bind[q * 3 + k])); if (l > 0.01 * size) edges.push([p, q, l]) }
  }
  const { lateral } = map.frame
  const pair = (x) => ({ id: wing.id, side: wing.side, chain: wing.chain.map((b) => byName.get(b)), fold: joints.map((joint, i) => {
    const v = x.slice(i * 3, i * 3 + 3), angle = Math.hypot(...v)
    return { joint, axis: angle ? v.map((c) => c / angle) : [0, 1, 0], angle }
  }) })
  const gap = (0.02 + 0.03 * layer) * size
  const root = skel.pos(joints[0])[0], bound = joints.map((j) => qConj(decompose(skel.world(j)).rotation))
  const cost = (x) => {
    const p = poser(skel)
    foldWing(p, skel, pair(x), 1)
    const at = skinned(skin, (j) => p.world(j))
    let c = 0
    for (const v of verts) {
      const [px, py, pz] = [at[v * 3], at[v * 3 + 1], at[v * 3 + 2]]
      const out = pz * lateral[2] * wing.side, want = body.width(px, py) + gap
      const off = out - want
      c += (off < 0 ? 5 : 2) * off * off
      c += 8 * Math.max(0, py - body.back(px) - 0.01 * size) ** 2
      c += 8 * Math.max(0, map.ground + 0.22 * size - py) ** 2
      c += 0.5 * Math.max(0, body.tail - px) ** 2 + 6 * Math.max(0, px - root - 0.06 * size) ** 2
    }
    c /= verts.length * size * size
    joints.forEach((j, i) => {
      const upper = qRotate(qMul(p.rotation(j), bound[i]), [0, 1, 0])
      c += 0.03 * Math.max(0, 0.6 - upper[2] * lateral[2] * wing.side) ** 2
    })
    let s = 0
    for (const [p, q, l] of edges) { const r = Math.hypot(at[p * 3] - at[q * 3], at[p * 3 + 1] - at[q * 3 + 1], at[p * 3 + 2] - at[q * 3 + 2]) / l - 1; s += Math.min(4, r * r) }
    c += 0.02 * (s / edges.length)
    for (let i = 0; i < joints.length; i++) { const a = Math.hypot(...x.slice(i * 3, i * 3 + 3)); c += 0.001 * a * a + 0.2 * Math.max(0, a - (i ? 1.3 : 2.2)) ** 2 }
    return c
  }
  // Both a flat swing back and one that drops the wing first; -y turns the left wing's tip toward the tail or +y does, so try each.
  const starts = []
  for (const y of [-1.4, 1.4]) for (const d of [-1, 0, 1]) starts.push([d, y, 0, 0, 0, 0, 0, 0, 0].slice(0, joints.length * 3))
  const found = starts.map((s) => simplex(cost, s, 900)).sort((a, b) => a.c - b.c)[0]
  const best = simplex(cost, found.x, 1500)
  console.log(`${id} ${wing.id}: ${best.c.toFixed(4)} from ${cost(starts[0].map(() => 0)).toFixed(4)} open`)
  const r3 = (v) => Math.round(v * 1000) / 1000
  return pair(best.x).fold.map((f, i) => ({ bone: bones[i], axis: f.axis.map(r3), angle: r3(f.angle) }))
}

/** Nelder-Mead: no slope to give it, and only nine numbers. */
function simplex(cost, x0, steps) {
  const n = x0.length
  let pts = [x0, ...x0.map((_, i) => x0.map((v, k) => (k === i ? v + 0.35 : v)))].map((x) => ({ x, c: cost(x) }))
  for (let s = 0; s < steps; s++) {
    pts.sort((a, b) => a.c - b.c)
    const worst = pts[n], mid = x0.map((_, k) => pts.slice(0, n).reduce((m, p) => m + p.x[k], 0) / n)
    const go = (t) => { const x = mid.map((m, k) => m + t * (worst.x[k] - m)); return { x, c: cost(x) } }
    const r = go(-1)
    if (r.c < pts[0].c) { const e = go(-2); pts[n] = e.c < r.c ? e : r }
    else if (r.c < pts[n - 1].c) pts[n] = r
    else {
      const k = go(0.5)
      if (k.c < worst.c) pts[n] = k
      else pts = pts.map((p, i) => { if (!i) return p; const x = p.x.map((v, j) => (v + pts[0].x[j]) / 2); return { x, c: cost(x) } })
    }
  }
  return pts.sort((a, b) => a.c - b.c)[0]
}

for (const id of process.argv.slice(2)) {
  const rig = readRig(id), map = refreshMap(id)
  const file = path.join(HERE, '../work', id, 'rig-fixed.glb')
  const skel = loadSkeleton(file), skin = readSkin(file)
  rig.wings.forEach((w, i) => { w.fold = fitWing(id, w, map, skel, skin, rig.wings.length - 1 - i) })
  const raw = path.join(HERE, '../rigs', `${id}.json`)
  const indent = /^\{\n( +)/.exec(fs.readFileSync(raw, 'utf8'))[1].length
  fs.writeFileSync(raw, JSON.stringify(rig, null, indent) + (fs.readFileSync(raw, 'utf8').endsWith('\n') ? '\n' : ''))
  refreshMap(id)
}
