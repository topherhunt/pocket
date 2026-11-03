// Gate for the v5 game's ground and the Player's rule seam (src/world/ground.js, src/player.js `rule`, src/v5/move.js).
//
//   node scripts/check-game-walk.mjs
//
// A synthetic world is encoded with format.encodeWalkTile and read back, so SpanWalk is fed exactly what the package ships. Scenarios drive Player frame by frame down one row of the world each; the fuzz walks and teleports a seeded random world 10^4 times and checks every frame against an oracle built from the unencoded source and move.js's hop. The last section reports, without failing, where the contour slide and _unstick fight the rule.

import * as THREE from 'three'

import { Player, LOCOMOTION } from '../src/player.js'
import { landingHarm } from '../src/v2/vitals.js'
import { hop, fallHurt, MOVE } from '../src/v5/move.js'
import { COLUMNS, NONE, TILE, encodeWalkTile, decodeWalkTile } from '../src/world/format.js'
import { SpanWalk } from '../src/world/ground.js'

let failures = 0
const check = (ok, label, detail = '') => {
  if (!ok) failures++
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${label}${detail ? `   ${detail}` : ''}`)
}
const warnings = []
console.warn = (...a) => warnings.push(a.join(' '))

// ---- the world: fn(X, Z) is null (no floor) or { spans: [{ top, ceil?, slide? }], water?: y }, spans ascending.
function buildGround(fn, is, js) {
  const ground = new SpanWalk()
  for (const i of is) {
    for (const j of js) {
      const start = new Uint32Array(COLUMNS + 1), water = new Uint8Array(COLUMNS).fill(NONE)
      const top = [], ceil = [], slide = [], waters = []
      for (let c = 0; c < COLUMNS; c++) {
        const col = fn(i * TILE + (c % TILE), j * TILE + Math.floor(c / TILE))
        for (const s of col === null ? [] : col.spans) {
          top.push(s.top)
          ceil.push(s.ceil === undefined ? Infinity : s.ceil)
          slide.push(s.slide ? 1 : 0)
        }
        start[c + 1] = top.length
        if (col !== null && col.water !== undefined) {
          let w = waters.findIndex((q) => q.y === col.water)
          if (w < 0) w = waters.push({ y: col.water, kind: 'pool' }) - 1
          water[c] = w
        }
      }
      const zero = () => new Uint8Array(COLUMNS)
      ground.addTile(decodeWalkTile(encodeWalkTile({
        i, j, start, top: Float32Array.from(top), ceil: Float32Array.from(ceil), slide: Uint8Array.from(slide),
        kind: zero(), flags: zero(), region: zero().fill(NONE), water, waters, hops: [],
      })))
    }
  }
  return ground
}

const DT = 1 / 72
const GO = { move: 1, strafe: 0, lift: 0, turn: 0, unstick: false, instant: true }
const STOP = { ...GO, move: 0 }
const EAST = -Math.PI / 2
const BASE = { parasail: false, swim: false }
const SWIM = { parasail: false, swim: true }

function player(ground, ctx, x, z, y, yaw = EAST, bounds = { x0: -60, x1: 60, z0: -10, z1: 200 }) {
  const rig = new THREE.Group()
  const camera = new THREE.PerspectiveCamera()
  camera.position.y = LOCOMOTION.eyeHeight
  camera.rotation.y = yaw
  rig.add(camera)
  const p = new Player(rig, camera, ground, { bounds, rule: { hop, ctx } })
  p.spawnAt(x, z, y)
  rig.updateMatrixWorld(true)
  return p
}
function frame(p, input = GO, dt = DT) {
  p.update(dt, input)
  p.rig.updateMatrixWorld(true)
}
// Walks `seconds` and reports where she was, the lowest feet she stood at, whether she was ever swimming, and the damage her landings did.
function walk(p, seconds, input = GO) {
  const r = { minStand: Infinity, swam: false, harm: 0, blockedFrames: 0, zMin: p.rig.position.z, zMax: p.rig.position.z }
  for (let f = 0; f < Math.round(seconds / DT); f++) {
    frame(p, input)
    r.minStand = Math.min(r.minStand, p.standY)
    r.swam ||= p.swimming
    r.harm += landingHarm(p)
    if (p.blocked) r.blockedFrames++
    r.zMin = Math.min(r.zMin, p.rig.position.z)
    r.zMax = Math.max(r.zMax, p.rig.position.z)
  }
  for (let f = 0; f < 200; f++) { frame(p, STOP); r.harm += landingHarm(p) }
  r.x = p.rig.position.x
  r.z = p.rig.position.z
  r.y = p.rig.position.y
  return r
}

// ---- scenarios: one row of the world each, 14 m apart, 7 m wide, walked west to east
const G = 10
const ROW = 14
const flat = (top) => ({ spans: [{ top }] })
function scenarioWorld(X, Z) {
  const k = Math.round(Z / ROW), dz = Z - ROW * k
  if (k < 0 || k > 12 || Math.abs(dz) > 3 || Math.abs(X) > 60) return null
  const inSpan = (a, b) => X >= a && X <= b
  switch (k) {
    case 0: return flat(X < -20 ? G : 5.5) // 4.5 m cliff
    case 1: return flat(X < -20 ? G : 7.2) // 2.8 m ledge
    case 2: return flat(X < -20 ? G : 7.6) // 2.4 m ledge
    case 3: // ravine 10 m deep, a 3 m bridge over it
      if (!inSpan(-10, 10)) return flat(G)
      return Math.abs(dz) <= 1 ? { spans: [{ top: 0, ceil: 9.5 }, { top: G }] } : flat(0)
    case 4: return inSpan(-30, 0) ? { spans: [{ top: G, ceil: 15.5 }, { top: 16 }] } : flat(G) // a platform over the path
    case 6: return inSpan(-20, 20) ? { spans: [{ top: G }], water: 10.5 } : flat(G) // 0.5 m of water
    case 7: return inSpan(-20, 20) ? { spans: [{ top: G }], water: 11.5 } : flat(G) // 1.5 m of water
    case 8: return X < -20 ? flat(G) : { spans: [{ top: 7.2 }], water: 8.7 } // 2.8 m ledge into 1.5 m of water
    case 9: return inSpan(-10, 0) ? { spans: [{ top: G, ceil: G + 1.7 }] } : flat(G) // 1.7 m ceiling
    case 10: return inSpan(-10, 0) ? { spans: [{ top: G, ceil: G + 2.0 }] } : flat(G) // 2.0 m tunnel
    case 11: return inSpan(-10, 0) ? { spans: [{ top: G, slide: true }] } : flat(G) // too steep to stand
    default: return flat(G)
  }
}
const world = buildGround(scenarioWorld, [-1, 0], [-1, 0, 1, 2, 3])
const zc = (k) => ROW * k
const at = (k, ctx, x = -50, y = G) => player(world, ctx, x, zc(k), y)

console.log('\n=== game walk checks ===\n')

console.log('cliffs and ledges')
{
  const r = walk(at(0, BASE), 75)
  check(r.x > -21.2 && r.x < -20.4 && r.minStand === G && r.harm === 0, 'she stops at the lip of a 4.5 m cliff and stays on top', `x ${r.x.toFixed(2)}, lowest feet ${r.minStand}`)
  check(r.blockedFrames > 100, 'and is told she is blocked', `${r.blockedFrames} blocked frames`)
}
{
  const r = walk(at(1, BASE), 75)
  check(r.x > 0 && Math.abs(r.minStand - 7.2) < 0.01, 'she walks off a 2.8 m ledge and stands 2.8 m lower', `x ${r.x.toFixed(2)}, feet ${r.minStand}`)
  check(r.harm === fallHurt(2.8) && r.harm === 16, 'and the landing costs move.js fallHurt(2.8) = 16 hp, once', `harm ${r.harm}`)
}
{
  const r = walk(at(2, BASE), 75)
  check(r.x > 0 && Math.abs(r.minStand - 7.6) < 0.01 && r.harm === 0, 'a 2.4 m ledge is walked off for nothing', `harm ${r.harm}`)
}

console.log('\nthe bridge and the ravine')
{
  const r = walk(at(3, BASE), 75)
  check(r.x > 20 && r.minStand > 9.99, 'she crosses the bridge and never drops to the ravine floor', `x ${r.x.toFixed(2)}, lowest feet ${r.minStand}`)
  check(r.harm === 0, 'with no damage', `harm ${r.harm}`)
}
{
  const p = player(world, BASE, -50, zc(3) + 2, G)
  const r = walk(p, 75)
  check(r.minStand === G && r.harm === 0, 'beside the bridge she never goes down into the ravine (the contour slide may lead her along the lip onto the bridge)', `x ${r.x.toFixed(2)}, lowest feet ${r.minStand}`)
}
{
  const r = walk(at(3, BASE, -5, 0), 20)
  check(r.x > 9.3 && r.x < 10.6 && r.minStand === 0 && r.y < 0.1, 'under the bridge she stays on the ravine floor and stops at its far wall', `x ${r.x.toFixed(2)}, lowest feet ${r.minStand}, y ${r.y.toFixed(2)}`)
}

console.log('\nfloors over floors')
{
  const r = walk(at(4, BASE), 75)
  check(r.x > 5 && r.minStand === G && Math.abs(r.y - G) < 0.05, 'she walks under a platform 6 m up on the ground beneath it', `x ${r.x.toFixed(2)}, y ${r.y.toFixed(2)}`)
}
{
  const r = walk(at(4, BASE, -20, 16), 40)
  check(r.x > 0.3 && r.x < 0.6 && r.minStand === 16 && r.harm === 0, 'she is refused the 6 m step off the platform edge and stays on top', `x ${r.x.toFixed(2)}, lowest feet ${r.minStand}`)
}

console.log('\nwater')
{
  const r = walk(at(6, BASE), 75)
  check(r.x > 25 && !r.swam && r.minStand === G, 'she wades 0.5 m of water without swimming', `x ${r.x.toFixed(2)}`)
}
{
  const r = walk(at(7, BASE), 30)
  check(r.x > -21.2 && r.x < -20.4 && !r.swam, 'she is refused 1.5 m of water without swim', `x ${r.x.toFixed(2)}`)
  const s = walk(at(7, SWIM), 75)
  check(s.swam && s.x > 25 && Math.abs(s.y - G) < 0.05, 'with swim she swims across and climbs out the far side', `x ${s.x.toFixed(2)}, swam ${s.swam}, y ${s.y.toFixed(2)}`)
}
{
  const r = walk(at(8, BASE), 30)
  check(r.x > -21.2 && r.x < -20.4 && r.harm === 0, 'she is refused a 2.8 m ledge into 1.5 m of water without swim', `x ${r.x.toFixed(2)}`)
  const s = walk(at(8, SWIM), 40)
  check(s.x > -19 && s.swam, 'with swim she takes it, the water cushioning the fall', `x ${s.x.toFixed(2)}, harm ${s.harm}`)
}

console.log('\nheadroom and slopes')
{
  const r = walk(at(9, BASE), 30)
  check(r.x > -11.2 && r.x < -10.4, 'she is refused under a 1.7 m ceiling', `x ${r.x.toFixed(2)}`)
  const t = walk(at(10, BASE), 75)
  check(t.x > 5 && t.minStand === G, 'and walks a 2.0 m tunnel', `x ${t.x.toFixed(2)}`)
  const s = walk(at(11, BASE), 30)
  check(s.x > -11.2 && s.x < -10.4, 'a slide span is refused', `x ${s.x.toFixed(2)}`)
}

console.log('\nthe teleport (pathClear)')
{
  const p = (k, ctx) => at(k, ctx, -30)
  const z = zc(0)
  let q = p(0, BASE)
  check(!q.pathClear(-30, z, -10, z, G), 'a teleport across the 4.5 m cliff is refused')
  check(q.pathClear(-30, z, -22, z, G) && q.pathY === G && q.pathHurt === 0, 'one short of it is allowed, landing at 10', `pathY ${q.pathY}`)
  q = p(1, BASE)
  check(q.pathClear(-30, zc(1), -10, zc(1), G) && Math.abs(q.pathY - 7.2) < 0.01 && q.pathHurt === 16, 'a teleport off the 2.8 m ledge is allowed and priced at 16 hp', `pathY ${q.pathY}, pathHurt ${q.pathHurt}`)
  q.teleportTo(-10, zc(1), q.pathY)
  check(Math.abs(q.standY - 7.2) < 0.01 && landingHarm(q) === 0, 'and landing there stands her on the lower floor')
  q = p(2, BASE)
  check(q.pathClear(-30, zc(2), -10, zc(2), G) && q.pathHurt === 0, 'the 2.4 m ledge is free')
  q = p(7, BASE)
  check(!q.pathClear(-30, zc(7), 0, zc(7), G), 'a teleport into 1.5 m of water is refused without swim')
  q = p(7, SWIM)
  check(q.pathClear(-30, zc(7), 0, zc(7), G), 'and allowed with swim')
  q = at(3, BASE, -20)
  check(q.pathClear(-20, zc(3), 20, zc(3), G) && q.pathY === G && q.pathHurt === 0, 'a teleport along the bridge lands on the far bank, not the ravine floor', `pathY ${q.pathY}`)
  q = player(world, BASE, -20, zc(3) + 2, G)
  check(!q.pathClear(-20, zc(3) + 2, 20, zc(3) + 2, G), 'and beside the bridge it is refused')
  q = p(9, BASE)
  check(!q.pathClear(-30, zc(9), 0, zc(9), G), 'a teleport under the 1.7 m ceiling is refused')
  q = p(10, BASE)
  check(q.pathClear(-30, zc(10), 0, zc(10), G), 'and through the 2.0 m tunnel allowed')
  q = p(4, BASE)
  check(q.pathClear(-40, zc(4), 10, zc(4), G) && q.pathY === G, 'a teleport under the platform stays on the ground floor', `pathY ${q.pathY}`)
}

// ---- fuzz
function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const CELL = 8
const HEIGHTS = [10, 10, 10, 10, 10, 10, 10.5, 11, 12.8, 7.2, 8.5, 9.4, 5.2, 14]
// Ponds hold their surface near 10.5 so the banks round them are within a step of it.
const waterCell = (rnd) => {
  const depth = [0.4, 1.2, 1.7, 2.5][Math.floor(rnd() * 4)], surface = Math.round((10.2 + rnd() * 0.6) * 100) / 100
  return { spans: [{ top: Math.round((surface - depth) * 100) / 100 }], water: surface }
}
function fuzzWorld(seed) {
  const rnd = mulberry32(seed)
  const n = 128 / CELL
  const cells = []
  for (let a = 0; a < n * n; a++) {
    const r = rnd()
    const top = HEIGHTS[Math.floor(rnd() * HEIGHTS.length)]
    cells.push(r < 0.04 ? null
      : r < 0.08 ? { spans: [{ top, slide: true }] }
        : r < 0.12 ? { spans: [{ top, ceil: top + 1.7 }] }
          : r < 0.2 ? { spans: [{ top, ceil: top + 2.2 }] }
            : r < 0.40 ? waterCell(rnd)
              : r < 0.46 ? { spans: [{ top, ceil: top + 3.5 }, { top: top + 4.5 }] }
                : { spans: [{ top }] })
  }
  // bridges: a 3 m wide strip of an upper span over whatever is there, 2 m clear of the floor beneath
  const bridges = []
  for (let b = 0; b < 8; b++) {
    const horizontal = rnd() < 0.5
    bridges.push({ horizontal, at: Math.floor(rnd() * 120) - 60, from: Math.floor(rnd() * 80) - 60, len: 12 + Math.floor(rnd() * 30), top: HEIGHTS[Math.floor(rnd() * HEIGHTS.length)] + 6 })
  }
  const trunks = []
  for (let t = 0; t < 120; t++) trunks.push({ x: rnd() * 120 - 60, z: rnd() * 120 - 60, r: 0.2 + rnd() * 0.5 })
  const fn = (X, Z) => {
    if (Math.abs(X) > 62 || Math.abs(Z) > 62) return null
    const c = cells[Math.floor((Z + 64) / CELL) * n + Math.floor((X + 64) / CELL)]
    if (c === null) return null
    const spans = c.spans.map((s) => ({ ...s }))
    for (const b of bridges) {
      const along = b.horizontal ? X : Z, across = b.horizontal ? Z : X
      if (along >= b.from && along < b.from + b.len && Math.abs(across - b.at) <= 1 && spans.length === 1 && b.top - spans[0].top >= 4) {
        spans[0].ceil = Math.min(spans[0].ceil ?? Infinity, b.top - 0.5)
        spans.push({ top: b.top })
      }
    }
    return { spans, water: c.water }
  }
  return { fn, trunks }
}

const RING = Array.from({ length: 8 }, (_, k) => [Math.cos((k * Math.PI) / 4), Math.sin((k * Math.PI) / 4)])
// Independent of SpanWalk: the unencoded source, rounded to a column.
const srcSpans = (fn, x, z) => {
  const c = fn(Math.round(x), Math.round(z))
  return c === null ? [] : c.spans.map((s) => ({ top: s.top, ceil: s.ceil ?? Infinity, slide: !!s.slide, water: c.water ?? null }))
}
const near = (a, b) => Math.abs(a - b) < 2e-3
const levelOf = (s) => (s.water !== null && s.water - s.top > MOVE.wade ? s.water : s.top)
// Spans of the column at (x, z) one hop from `from`, with the hurt: what the rule allows, tried against every span there.
const hopsTo = (fn, from, x, z, ctx) => {
  const out = []
  for (const s of srcSpans(fn, x, z)) {
    const r = hop(from, s, ctx)
    if (r.ok) out.push({ span: s, hurt: r.hurt ?? 0 })
  }
  return out
}
// Whether `from` reaches a span with top `top` at (x2, z2) in one step, across the corner through either neighbour if it is diagonal; returns the hurts it could cost.
function reaches(fn, from, x, z, x2, z2, top, ctx) {
  const X = Math.round(x), Z = Math.round(z), X2 = Math.round(x2), Z2 = Math.round(z2)
  const hurts = []
  if (X === X2 && Z === Z2) {
    for (const s of srcSpans(fn, x2, z2)) if (near(s.top, top) && near(s.top, from.top)) hurts.push(0)
    return hurts
  }
  if (X === X2 || Z === Z2) {
    for (const h of hopsTo(fn, from, X2, Z2, ctx)) if (near(h.span.top, top)) hurts.push(h.hurt)
    return hurts
  }
  for (const [mx, mz] of [[X2, Z], [X, Z2]]) {
    for (const m of hopsTo(fn, from, mx, mz, ctx)) {
      for (const h of hopsTo(fn, m.span, X2, Z2, ctx)) if (near(h.span.top, top)) hurts.push(m.hurt + h.hurt)
    }
  }
  return hurts
}

function fuzzRun(label, ctx, seed, moves) {
  const { fn, trunks } = fuzzWorld(seed)
  const ground = buildGround(fn, [-1, 0], [-1, 0])
  ground.addFlora({ i: 0, j: 0, trunks })
  const rnd = mulberry32(seed ^ 0x9e3779b9)
  const bounds = { x0: -58, x1: 58, z0: -58, z1: 58 }
  const bad = []
  const fail = (m) => { if (bad.length < 8) bad.push(m) }
  const stats = { walks: 0, teleports: 0, tpRefused: 0, frames: 0, swum: 0, swimSeen: 0, hurtExpected: 0, hurtMoves: 0, blocked: 0 }
  const p = player(ground, ctx, 0, 0, undefined, 0, bounds)
  const standable = (x, z) => {
    const spans = srcSpans(fn, x, z)
    if (spans.length === 0) return null
    const s = spans[spans.length - 1]
    if (s.slide || !(s.ceil - s.top >= MOVE.head) || (s.water !== null && s.water - s.top > MOVE.wade)) return null
    if (trunks.some((t) => Math.hypot(t.x - x, t.z - z) < t.r + 0.6)) return null
    for (const [dx, dz] of RING) {
      const o = srcSpans(fn, x + dx * 0.3, z + dz * 0.3)
      if (!o.some((q) => !q.slide && q.top - EPS_FIT <= s.top + 1.5 && q.ceil >= s.top + MOVE.head)) return null
    }
    return s
  }
  const place = () => {
    for (let t = 0; t < 2000; t++) {
      const x = Math.round(rnd() * 100 - 50), z = Math.round(rnd() * 100 - 50)
      const s = standable(x, z)
      if (s === null) continue
      p.rig.position.set(x, 0, z)
      p.spawnAt(x, z, s.top)
      p.rig.updateMatrixWorld(true)
      for (let f = 0; f < 100; f++) frame(p, STOP)
      return
    }
    throw new Error(`fuzz ${label}: no place to stand`)
  }
  place()
  for (let m = 0; m < moves; m++) {
    const move = `${label} move ${m}`
    if (m % 20 === 0 && m > 0) place()
    if (rnd() < 0.2) {
      // a teleport: the landing the lob would ask pathClear about
      stats.teleports++
      const x0 = p.rig.position.x, z0 = p.rig.position.z
      const ang = rnd() * Math.PI * 2, d = 1 + rnd() * 14
      const x1 = Math.min(55, Math.max(-55, x0 + Math.cos(ang) * d)), z1 = Math.min(55, Math.max(-55, z0 + Math.sin(ang) * d))
      if (!p.pathClear(x0, z0, x1, z1, p.standY)) { stats.tpRefused++; continue }
      const landing = ground.spanAt(x1, z1, p.pathY, {})
      if (landing === null || landing.slide || !ground.fits(x1, z1, p.pathY, null, 0)) fail(`${move}: teleport lands on slide/rock/nothing at ${x1.toFixed(1)}, ${z1.toFixed(1)}`)
      // the oracle: a set of spans reachable along the sampled line
      let reach = srcSpans(fn, x0, z0).filter((s) => near(s.top, p.standY))
      const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 0.3))
      let px = x0, pz = z0
      for (let i = 1; i <= n && reach.length > 0; i++) {
        const qx = x0 + ((x1 - x0) * i) / n, qz = z0 + ((z1 - z0) * i) / n
        if (Math.round(qx) === Math.round(px) && Math.round(qz) === Math.round(pz)) { px = qx; pz = qz; continue }
        const next = []
        for (const from of reach) {
          const tryCol = (hops) => { for (const h of hops) if (!next.some((s) => near(s.top, h.span.top))) next.push(h.span) }
          if (Math.round(qx) === Math.round(px) || Math.round(qz) === Math.round(pz)) tryCol(hopsTo(fn, from, qx, qz, ctx))
          else {
            for (const [mx, mz] of [[qx, pz], [px, qz]]) for (const m of hopsTo(fn, from, mx, mz, ctx)) tryCol(hopsTo(fn, m.span, qx, qz, ctx))
          }
        }
        reach = next; px = qx; pz = qz
      }
      if (!reach.some((s) => near(s.top, p.pathY))) fail(`${move}: pathClear allowed a line the rule refuses (${x0.toFixed(1)},${z0.toFixed(1)} to ${x1.toFixed(1)},${z1.toFixed(1)}, landing ${p.pathY})`)
      p.rig.position.x = x0; p.rig.position.z = z0
      p.teleportTo(x1, z1, p.pathY)
      for (let f = 0; f < 100; f++) frame(p, STOP)
      continue
    }
    stats.walks++
    p.camera.rotation.y = rnd() * Math.PI * 2
    p.rig.updateMatrixWorld(true)
    const dt = [1 / 72, 1 / 30, 1 / 12][Math.floor(rnd() * 3)]
    const frames = Math.round((1 + rnd() * 11) / (LOCOMOTION.maxSpeed * dt))
    let expectHurt = 0, gotHurt = 0, swimmingSeen = false
    for (let f = 0; f < frames; f++) {
      const x0 = p.rig.position.x, z0 = p.rig.position.z, y0 = p.standY, swam0 = p.swimming
      frame(p, GO, dt)
      stats.frames++
      gotHurt += p.hurt
      const x = p.rig.position.x, z = p.rig.position.z
      if (x < bounds.x0 - 1e-9 || x > bounds.x1 + 1e-9 || z < bounds.z0 - 1e-9 || z > bounds.z1 + 1e-9) fail(`${move}: left the bounds at ${x}, ${z}`)
      if (p.swimming || swam0) { swimmingSeen = true; continue }
      if (!(Math.hypot(x - x0, z - z0) > 0) && p.standY === y0) continue
      const from = srcSpans(fn, x0, z0).find((s) => near(s.top, y0))
      if (from === undefined) { fail(`${move}: stood at ${y0} where column ${Math.round(x0)}, ${Math.round(z0)} has no such span`); continue }
      const hurts = reaches(fn, from, x0, z0, x, z, p.standY, ctx)
      if (hurts.length === 0) fail(`${move}: stepped ${x0.toFixed(2)},${z0.toFixed(2)} (feet ${y0}) to ${x.toFixed(2)},${z.toFixed(2)} (feet ${p.standY}) and no hop allows it`)
      else expectHurt = hurts.length === 1 || !(Math.round(x) !== Math.round(x0) || Math.round(z) !== Math.round(z0)) ? expectHurt + hurts[0] : expectHurt + Math.min(...hurts)
      const col = srcSpans(fn, x, z).find((s) => near(s.top, p.standY))
      if (col !== undefined && col.water !== null && col.water - col.top > MOVE.wade + 1e-6 && !ctx.swim) fail(`${move}: stands in ${col.water - col.top} m of water without swim`)
    }
    // settle: the eased eye arrives and any fall lands
    for (let f = 0; f < 400 && Math.abs(p.rig.position.y - p.standY) > 0.02 && !p.swimming; f++) { frame(p, STOP); gotHurt += p.hurt }
    for (let f = 0; f < 30; f++) { frame(p, STOP); gotHurt += p.hurt }
    if (p.blocked) stats.blocked++
    if (p.swimming) {
      stats.swum++
      if (!ctx.swim) fail(`${move}: swimming without swim`)
      // afloat: out of the water on the next walk, or still in the water's column
      const w = srcSpans(fn, p.rig.position.x, p.rig.position.z)[0]
      if (w === undefined || w.water === null) fail(`${move}: swimming over ground with no water`)
      continue
    }
    if (swimmingSeen) { stats.swimSeen++; continue }
    if (expectHurt > 0) stats.hurtExpected++
    const x = p.rig.position.x, z = p.rig.position.z
    const stand = srcSpans(fn, x, z).find((s) => near(s.top, p.standY))
    if (stand === undefined) fail(`${move}: ends at ${x.toFixed(2)}, ${z.toFixed(2)} feet ${p.standY}: no span there`)
    else if (stand.slide) fail(`${move}: ends standing on a slide span`)
    else if (!ground.fits(x, z, p.standY, null, 0)) fail(`${move}: ends with her head in rock at ${x.toFixed(2)}, ${z.toFixed(2)}, feet ${p.standY}, column ${JSON.stringify(srcSpans(fn, x, z))}`)
    if (Math.abs(p.rig.position.y - p.standY) > 0.02) fail(`${move}: eye never reached the floor, y ${p.rig.position.y} vs ${p.standY}`)
    if (gotHurt !== expectHurt) fail(`${move}: landings cost ${gotHurt} hp, the hops cost ${expectHurt}`)
    else if (gotHurt > 0) stats.hurtMoves++
  }
  return { bad, stats }
}
const EPS_FIT = 1e-3

console.log('\nfuzz: seeded random worlds, 10^4 moves')
{
  const runs = [['base', BASE, 11], ['swim', SWIM, 22], ['swim+parasail', { parasail: true, swim: true }, 33]]
  let total = 0
  for (const [label, ctx, seed] of runs) {
    const { bad, stats } = fuzzRun(label, ctx, seed, 3334)
    total += stats.walks + stats.teleports
    check(bad.length === 0, `${label}: every frame obeys the rule, she never ends in rock, off a floor or on a slide span`, bad[0] ?? '')
    for (const b of bad.slice(1)) console.log(`        ${b}`)
    console.log(`        ${stats.walks} walks, ${stats.teleports} teleports (${stats.tpRefused} refused), ${stats.frames} frames, ${stats.swimSeen} swam, ${stats.hurtMoves} of ${stats.hurtExpected} priced landings matched, ${stats.blocked} ended blocked`)
  }
  check(total >= 10000 - 3 * 700 && total > 0, 'the fuzz made its moves', `${total} walks and teleports`)
}

// ---- report: where the machinery around the rule pulls against it
console.log('\nreport (informational)')
{
  const p = at(0, BASE)
  const r = walk(p, 40)
  console.log(`  head-on at a 4.5 m lip: contour slide drifted her ${(r.zMax - r.zMin).toFixed(2)} m along the edge (z ${r.zMin.toFixed(2)} to ${r.zMax.toFixed(2)}), ${r.blockedFrames} blocked frames, feet ${p.standY}`)
}
{
  const p = at(11, BASE, -5)
  const s = {}
  p.spawnAt(-5, zc(11), G)
  const onSlide = world.spanAt(-5, zc(11), p.standY, s).slide
  warnings.length = 0
  frame(p, { ...STOP, unstick: true })
  const after = world.spanAt(p.rig.position.x, p.rig.position.z, p.standY, {})
  check(onSlide && after !== null && !after.slide && warnings.length === 0, '_unstick moves her off a slide span onto ground she can walk to for free', `now at ${p.rig.position.x.toFixed(1)}, ${p.rig.position.z.toFixed(1)}, ${warnings.length} warnings`)
  const q = at(5, BASE, -50)
  const x = q.rig.position.x
  frame(q, { ...STOP, unstick: true })
  check(q.rig.position.x === x, '_unstick leaves her where she is when she is not stuck')
}

console.log(failures === 0 ? '\nall game walk checks passed' : `\n${failures} game walk checks FAILED`)
process.exit(failures === 0 ? 0 : 1)
