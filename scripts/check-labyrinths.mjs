// Gates for the palisade labyrinths (src/v2/layers/labyrinths.js, render/palisades.js; DESIGN.md §41), on the shipped world.
//
//   node scripts/check-labyrinths.mjs [every=1]
//
// Pure, every labyrinth: the cells are one maze -- every cell reached from the one entrance, one door to the middle --
// and every point of wall line stands under a post's face or in a crack no wider than CRACK.width. Walked, every `every`th labyrinth: flooded on a
// quarter-metre grid by WalkSurface's own heightAt and fits against Palisades' columnAt, every cell is reached from
// outside, and with the gate plugged none is. Climbed, on the first labyrinth's towers: the desktop's walk up a ladder onto its deck
// and back down unhurt, a hold that keeps her height until she walks, and a walk off the held ladder priced as a fall.

import * as THREE from 'three'
import { readFileSync } from 'node:fs'

import { WaterSurfaces } from '../src/v2/render/water-surfaces.js'
import { Heightmap } from '../src/v2/height/heightmap.js'
import { V2Height } from '../src/v2/height/field.js'
import { RELIEF_SHIPPED } from '../src/v2/height/relief.js'
import { Layers } from '../src/v2/layers/layers.js'
import { BiomeField } from '../src/v2/layers/biome.js'
import { CARROTS, CRACK, DEAD_ENDS_MAX, POST_FACE, POST_GIRTH, POST_HEIGHT, POST_R, POST_STRIDE, TOWER } from '../src/v2/layers/labyrinths.js'
import { Palisades } from '../src/v2/render/palisades.js'
import { WalkSurface } from '../src/v2/walk.js'
import { LOCOMOTION, Player } from '../src/player.js'
import { CLIMB, Climb } from '../src/v2/climb.js'
import { PLANK, PLANK_NODE, SCAFFOLD, frameOf, graphOf, inHatch, levelY, nodeOf, reachFrom } from '../src/v2/layers/scaffold.js'
import { scaffoldLadders, scaffoldRope } from '../src/v2/render/scaffold-parts.js'
import { SEED, WORLD_HALF } from '../src/v2/config.js'

const EVERY = Number(process.argv[2] ?? 1)
const MIN_LABYRINTHS = 40
// A corridor leaves the walker's centre a band about 0.75 m across; a 0.5 m grid cannot step diagonally through it.
const GRID = 0.25

let failures = 0
const check = (ok, label, detail = '') => {
  if (!ok) failures++
  console.log(`${ok ? '  ok  ' : '  FAIL'} ${label}${detail ? `   ${detail}` : ''}`)
}

const hm = await Heightmap.read({ path: new URL('../public/world/height.png', import.meta.url), metaPath: new URL('../public/world/height.json', import.meta.url) })
const field = new V2Height({ heightmap: hm, layers: new Layers(), seed: SEED, relief: RELIEF_SHIPPED })
const layers = Layers.deserialize(JSON.parse(readFileSync(new URL('../public/world/layers.json', import.meta.url), 'utf8')))
field.setLayers(layers)
new WaterSurfaces({ water: { material: new THREE.ShaderMaterial(), group: new THREE.Group() }, layers, field }).rebuild()
const labyrinths = new BiomeField({ seed: SEED, ground: field }).labyrinths

const sites = labyrinths.sitesIn(-WORLD_HALF, -WORLD_HALF, WORLD_HALF, WORLD_HALF).slice()
check(sites.length >= MIN_LABYRINTHS, `the world holds at least ${MIN_LABYRINTHS} labyrinths`, `${sites.length}`)

console.log('\nthe maze and its posts')
let worstGap = 0
const girths = [Infinity, -Infinity]
let towerCount = 0, carrotCount = 0, deadMost = 0
// Half the widest crack, and 2 mm for the line bending between two posts.
const HALF_CRACK = CRACK.width[1] / 2 + 0.002
for (const s of sites) {
  const m = labyrinths.mazeOf(s)
  const { sectors, offs, wallCw, wallIn, wallOut } = m
  const rings = sectors.length
  const label = `labyrinth at (${s.cx.toFixed(0)}, ${s.cz.toFixed(0)})`
  // Through open walls only, from the entrance cell.
  const seen = new Uint8Array(offs[rings])
  const queue = [offs[rings - 1] + m.entrance]
  seen[queue[0]] = 1
  const go = (k, j) => { const id = offs[k] + j; if (!seen[id]) { seen[id] = 1; queue.push(id) } }
  for (let q = 0; q < queue.length; q++) {
    let k = 0
    while (queue[q] >= offs[k + 1]) k++
    const j = queue[q] - offs[k], n = sectors[k]
    if (!wallCw[k][j]) go(k, (j + 1) % n)
    if (!wallCw[k][(j - 1 + n) % n]) go(k, (j - 1 + n) % n)
    if (k > 0 && !wallIn[k][j]) go(k - 1, Math.floor((j * sectors[k - 1]) / n))
    if (k + 1 < rings) {
      const f = sectors[k + 1] / n
      for (let i = 0; i < f; i++) if (!wallIn[k + 1][j * f + i]) go(k + 1, j * f + i)
    }
  }
  const reached = seen.reduce((a, b) => a + b, 0)
  const ways = wallOut.length - wallOut.reduce((a, b) => a + b, 0)
  const doors = wallIn[0].length - wallIn[0].reduce((a, b) => a + b, 0)
  check(reached === offs[rings] && ways === 1 && doors === 1 && m.torches.length === 2,
    `${label}: every cell reached from the one entrance, one door to the middle, two torches`,
    `${reached}/${offs[rings]} reached, ${ways} ways in, ${doors} doors, ${m.torches.length} torches`)

  // The towers: at least TOWER.least, each post clear of every wall (a centimetre's kiss allowed).
  let clash = 0
  for (const t of m.towers) for (const [x, z] of t.corners) if (labyrinths.wallAt(x, z, POST_R * TOWER.girth - 0.01)) clash++
  towerCount += m.towers.length
  if (m.towers.length < TOWER.least || clash > 0) check(false, `${label}: at least ${TOWER.least} towers, their posts clear of the walls`, `${m.towers.length} towers, ${clash} posts in a wall`)

  // The dead ends' carrots: 1 to CARROTS.most in each, on its node, clear of walls and tower posts.
  const dead = m.cells.map((_, id) => id).filter((id) => m.ways[id].length === 1)
  const per = new Map(dead.map((id) => [id, 0]))
  let astray = 0
  for (const [x, z] of labyrinths.carrotsOf(s)) {
    const id = labyrinths.nodeAt(s, x, z)
    if (per.has(id)) per.set(id, per.get(id) + 1)
    if (!per.has(id) || labyrinths.wallAt(x, z, 0.05) || m.towers.some((t) => t.corners.some(([cx, cz]) => Math.hypot(x - cx, z - cz) < POST_R * TOWER.girth + 0.05))) astray++
  }
  const counts = [...per.values()]
  carrotCount += counts.reduce((a, b) => a + b, 0)
  deadMost = Math.max(deadMost, dead.length)
  if (dead.length === 0 || dead.length > DEAD_ENDS_MAX || astray > 0 || counts.some((n) => n < 1 || n > CARROTS.most)) check(false, `${label}: 1 to ${CARROTS.most} carrots at every dead end, clear of walls and posts`, `${dead.length} dead ends, ${astray} astray, ${Math.min(...counts)}-${Math.max(...counts)} each`)

  // Every point of every wall line under a post's face (its mean radius at its girth) or in a crack at most CRACK.width wide, and no line's girths scaled far past POST_GIRTH to land it.
  const posts = labyrinths.postsOf(s)
  const H = 1, grid = new Map()
  for (let i = 0; i < posts.length; i += POST_STRIDE) {
    const key = Math.floor(posts[i] / H) * 65536 + Math.floor(posts[i + 1] / H)
    if (!grid.has(key)) grid.set(key, [])
    const girth = posts[i + 6]
    grid.get(key).push(posts[i], posts[i + 1], POST_R * POST_FACE * girth)
    girths[0] = Math.min(girths[0], girth)
    girths[1] = Math.max(girths[1], girth)
  }
  const nearest = (x, z) => {
    let best = Infinity
    const gx = Math.floor(x / H), gz = Math.floor(z / H)
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const list = grid.get((gx + dx) * 65536 + gz + dz)
      if (list) for (let q = 0; q < list.length; q += 3) best = Math.min(best, Math.hypot(list[q] - x, list[q + 1] - z) - list[q + 2])
    }
    return best
  }
  let gap = 0
  const seg = m.segments
  for (let k = 0; k < seg.length; k += 4) {
    const L = Math.hypot(seg[k + 2] - seg[k], seg[k + 3] - seg[k + 1])
    for (let t = 0; t <= L; t += 0.05) gap = Math.max(gap, nearest(seg[k] + ((seg[k + 2] - seg[k]) * t) / L, seg[k + 1] + ((seg[k + 3] - seg[k + 1]) * t) / L))
  }
  worstGap = Math.max(worstGap, gap)
  if (gap > HALF_CRACK) check(false, `${label}: every point of wall under a post or a crack`, `${(gap * 2).toFixed(3)} m crack`)
}
check(worstGap <= HALF_CRACK, `every labyrinth: every point of wall under a post or a crack at most ${CRACK.width[1]} m`, `widest ${(worstGap * 2).toFixed(3)} m`)
check(true, 'every labyrinth: its towers', `${towerCount} in all`)
check(true, `every labyrinth: 1 to ${CARROTS.most} carrots at every dead end, at most ${DEAD_ENDS_MAX} dead ends`, `${carrotCount} carrots, most dead ends ${deadMost}`)
check(girths[0] > POST_GIRTH[0] * 0.7 && girths[1] < POST_GIRTH[1] * 1.3, 'every labyrinth: girths within 30% of POST_GIRTH (a metre-long line scales by up to a quarter)', `${girths[0].toFixed(2)}-${girths[1].toFixed(2)}`)

// The drums' reach (ambience.js RULES.drums): along every eighth of a turn, heard just inside the reach and not just past it, rising toward the middle, and the middle only within it.
{
  const R = 20, out = {}
  let bad = 0
  for (const s of sites) {
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4, ux = Math.cos(a), uz = Math.sin(a)
      let edge = 1
      while (labyrinths.insideAt(s.cx + ux * edge, s.cz + uz * edge)) edge += 0.05
      const at = (d) => labyrinths.nearness(s.cx + ux * d, s.cz + uz * d, R, out) ? { ...out } : null
      const inReach = at(edge + R - 0.2), past = at(edge + R + 0.2), wall = at(edge - 0.2), mid = at(0.5), ring0 = at(s.centre + 1)
      if (!inReach || past || inReach.near > 0.02 || inReach.middle || !wall || wall.near <= inReach.near || wall.middle || !mid || !mid.middle || mid.near !== 1 || ring0.middle || inReach.s !== s) bad++
    }
  }
  check(bad === 0, 'every labyrinth: its drums heard to 20 m past its outline, rising toward the middle, which is only its middle', `${bad} bearings wrong`)
}

// The patrols' graph (mazeOf `ways`): one piece from the middle, every node found where it is by nodeAt, and every leg -- a node, the opening, the next node -- WAY_PAD clear of the walls.
{
  const WAY_PAD = 0.25
  let split = 0, lost = 0, legs = 0, grazed = 0
  for (const s of sites) {
    const m = labyrinths.mazeOf(s), total = m.cells.length
    const at = (id) => (id === total ? m.middle : m.cells[id])
    const seen = new Uint8Array(total + 1), queue = [total]
    seen[total] = 1
    for (let q = 0; q < queue.length; q++) for (const w of m.ways[queue[q]]) if (!seen[w.to]) { seen[w.to] = 1; queue.push(w.to) }
    if (queue.length !== total + 1) split++
    for (let id = 0; id <= total; id++) {
      if (labyrinths.nodeAt(s, ...at(id)) !== id) lost++
      for (const w of m.ways[id]) {
        legs++
        const pts = [at(id), [w.x, w.z], at(w.to)]
        let hit = false
        for (let p = 0; p < 2 && !hit; p++) {
          const [ax, az] = pts[p], [bx, bz] = pts[p + 1], n = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.1)
          for (let i = 0; i <= n && !hit; i++) hit = labyrinths.wallAt(ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n, WAY_PAD)
        }
        if (hit) grazed++
      }
    }
  }
  check(split === 0, 'every labyrinth: the patrols\' graph is one piece, the middle to every cell', `${split} split`)
  check(lost === 0, 'every labyrinth: nodeAt finds every cell\'s and the middle\'s node where it is', `${lost} lost`)
  check(grazed === 0, `every labyrinth: every leg of the graph ${WAY_PAD} m clear of the walls`, `${grazed}/${legs} grazed`)
}

console.log('\nthe walker in the walls')
// Palisades' stone answers off the labyrinths and the field alone, so the gate walks the shipped columnAt without the meshes.
const palisades = Object.assign(Object.create(Palisades.prototype), { labyrinths, field })
let plug = null
const plugStone = {
  columnAt: (x, z, _min, out) => {
    if (plug === null) return 0
    const [ax, az, bx, bz] = plug, dx = bx - ax, dz = bz - az
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)))
    if ((x - ax - t * dx) ** 2 + (z - az - t * dz) ** 2 >= POST_R * POST_R) return 0
    out[0] = -Infinity
    out[1] = Infinity
    return 1
  },
  blockTopAt: () => -Infinity,
}
const walk = new WalkSurface(field, { columnAt: () => 0, blockTopAt: () => -Infinity }, { trunkAt: () => false })
walk.addStone(palisades)
walk.addStone(plugStone)

const STEPS = [[1, 0], [-1, 0], [0, 1], [0, -1]]
// A flood over [x0, x1] x [z0, z1] from `starts` on the grid, by the walker's step: her foot height carried, the next
// tread whatever heightAt finds within her reach, climbed only as Player._walkable allows, and only where she fits.
const MAX_TAN = Math.tan((LOCOMOTION.maxSlopeDeg * Math.PI) / 180)
const climbs = (x, z, h0, dx, dz, h1) => (h1 - h0) / GRID <= MAX_TAN ||
  (walk.heightAt(x + dx * LOCOMOTION.stride, z + dz * LOCOMOTION.stride, h0) - h0) / LOCOMOTION.stride <= MAX_TAN
function flood(x0, z0, x1, z1, starts) {
  const w = Math.round((x1 - x0) / GRID) + 1, h = Math.round((z1 - z0) / GRID) + 1
  const y = new Float64Array(w * h).fill(NaN)
  const queue = []
  for (const [sx, sz] of starts) {
    const i = Math.round((sx - x0) / GRID), j = Math.round((sz - z0) / GRID)
    const x = x0 + i * GRID, z = z0 + j * GRID
    const foot = walk.heightAt(x, z)
    if (!Number.isNaN(y[j * w + i]) || !walk.fits(x, z, foot)) continue
    y[j * w + i] = foot
    queue.push(j * w + i)
  }
  for (let q = 0; q < queue.length; q++) {
    const k = queue[q], i = k % w, j = (k / w) | 0
    for (const [di, dj] of STEPS) {
      const a = i + di, b = j + dj
      if (a < 0 || b < 0 || a >= w || b >= h || !Number.isNaN(y[b * w + a])) continue
      const x = x0 + a * GRID, z = z0 + b * GRID
      const foot = walk.heightAt(x, z, y[k])
      if (!climbs(x0 + i * GRID, z0 + j * GRID, y[k], di, dj, foot) || !walk.fits(x, z, foot)) continue
      y[b * w + a] = foot
      queue.push(b * w + a)
    }
  }
  // A cell centre counts as reached when the grid node nearest it, or one beside it, is: a centre can fall within a capsule of a wall's end.
  return {
    at: (x, z) => {
      const i = Math.round((x - x0) / GRID), j = Math.round((z - z0) / GRID)
      for (const [di, dj] of [[0, 0], ...STEPS]) if (!Number.isNaN(y[(j + dj) * w + i + di])) return true
      return false
    },
  }
}

for (let si = 0; si < sites.length; si += EVERY) {
  const s = sites[si]
  const m = labyrinths.mazeOf(s)
  const label = `labyrinth at (${s.cx.toFixed(0)}, ${s.cz.toFixed(0)})`
  const pad = s.reach + 2
  const bx0 = s.cx - pad, bz0 = s.cz - pad, bx1 = s.cx + pad, bz1 = s.cz + pad
  const ring = []
  for (let t = 0; t <= 2 * pad; t += GRID) ring.push([bx0 + t, bz0], [bx0 + t, bz1], [bx0, bz0 + t], [bx1, bz0 + t])
  // A tower's cell counts at its ladder's foot, the middle at the altar's front (a scaffold's altar is on its plank, so its middle's node): the tower and the plinth stand on their centres.
  const towerAt = new Map(m.towers.map((t) => [t.cell, [t.x + t.ux * TOWER.foot, t.z + t.uz * TOWER.foot]]))
  const marks = m.cells.map((c, id) => towerAt.get(id) ?? c)
  marks.push(m.scaffold === null ? [m.altar.x + m.altar.ux * 0.9, m.altar.z + m.altar.uz * 0.9] : m.middle)
  const missedFrom = () => {
    const f = flood(bx0, bz0, bx1, bz1, ring)
    return marks.map((p, id) => id).filter((id) => !f.at(...marks[id]))
  }
  const nameOf = (id) => id === m.cells.length ? 'the altar' : towerAt.has(id) ? `tower ${id}'s ladder` : `cell ${id}`
  plug = null
  const missed = missedFrom()
  check(missed.length === 0, `${label}: the walker reaches every cell, every ladder's foot and the altar from outside`, missed.length ? `missed ${missed.map(nameOf).join(', ')}` : `${marks.length} marks`)
  // The outer wall is lines[0], one arc from the gate's far post round to its near one: plug the chord between its ends.
  const outer = m.lines[0].xz
  plug = [outer[0], outer[1], outer[outer.length - 2], outer[outer.length - 1]]
  const shut = marks.length - missedFrom().length
  plug = null
  check(shut === 0, `${label}: and with the gate plugged, none`, `${shut} reached`)
}

// A headset hand's trigger held on a rung at (hx, hz), drawn `sign` (1 up, -1 down) 2 cm a frame, with the step off the top settled after, until `done()`; the worst fall and the longest stride of a frame.
const ride = (climb, player, rig, hx, hz, sign, done) => {
  const DT = 1 / 60, hand = new THREE.Vector3(hx, 0, hz), idle = () => ({ move: 0, strafe: 0, lift: 0, turn: 0, unstick: false, instant: true })
  const y0 = rig.position.y
  let fell = 0, stride = 0, i = 0
  for (; i < 3000 && !done(); i++) {
    hand.y = rig.position.y + 1 - sign * 0.02 * i
    climb.grip('right', true, i === 0, true, hand)
    const input = idle(), x = rig.position.x, z = rig.position.z
    climb.settle(DT, input)
    player.update(DT, input)
    rig.updateMatrixWorld(true)
    fell = Math.max(fell, player.fell)
    stride = Math.max(stride, Math.hypot(rig.position.x - x, rig.position.z - z))
  }
  climb.grip('right', false, false, true, hand)
  return { fell, stride, frames: i, y0 }
}
// Mounts ladder `l` from its deck with a gaze from the head toward its top lip; the head's forward as a cosine against facing the ladder.
const mountFromDeck = (climb, player, rig, camera, l, away = false) => {
  const eye = camera.getWorldPosition(new THREE.Vector3()), dir = new THREE.Vector3(l.x - eye.x, l.top - eye.y, l.z - eye.z).normalize()
  if (away) dir.negate()
  const mounted = climb.mountTop(eye, dir)
  const fwd = camera.getWorldDirection(new THREE.Vector3())
  return { mounted, facing: -(fwd.x * l.ux + fwd.z * l.uz) / Math.hypot(fwd.x, fwd.z) }
}

console.log('\nthe climber on the towers')
{
  const DT = 1 / 60
  const rig = new THREE.Group(), camera = new THREE.PerspectiveCamera()
  rig.add(camera)
  camera.position.y = 1.6
  const player = new Player(rig, camera, walk)
  const climb = new Climb(player, palisades)
  const still = () => ({ move: 0, strafe: 0, lift: 0, turn: 0, unstick: false, instant: true })
  // Faces her along (fx, fz) and walks `move` for up to `secs`, the climb first as main.js runs it; the worst fall on the way.
  const walkFor = (fx, fz, move, secs, until = () => false) => {
    rig.rotation.set(0, Math.atan2(-fx, -fz), 0)
    rig.updateMatrixWorld(true)
    let fell = 0
    for (let t = 0; t < secs && !until(); t += DT) {
      const input = { ...still(), move }
      climb.settle(DT, input)
      climb.desk(DT, input, fx, fz)
      player.update(DT, input)
      rig.updateMatrixWorld(true)
      fell = Math.max(fell, player.fell)
    }
    return fell
  }
  const m = labyrinths.mazeOf(sites[0])
  let ups = 0, downs = 0, holds = 0, drops = 0, pulls = 0
  for (const t of m.towers) {
    const deck = field.heightAt(t.x, t.z) + TOWER.deck
    const fx = t.x + t.ux * TOWER.foot, fz = t.z + t.uz * TOWER.foot
    player.teleportTo(fx + t.ux * 0.3, fz + t.uz * 0.3)
    const upFell = walkFor(-t.ux, -t.uz, 1, 15, () => !player.held && Math.abs(player.standY - deck) < 0.05)
    if (upFell === 0 && Math.abs(player.standY - deck) < 0.05 && Math.hypot(rig.position.x - t.x, rig.position.z - t.z) < 0.3) ups++
    const downFell = walkFor(t.ux, t.uz, 1, 15, () => !player.held && player.standY < deck - 1)
    if (downFell === 0 && Math.abs(player.standY - field.heightAt(fx, fz)) < 0.1) downs++
    // Held halfway up, a still second keeps her there; walking back off the ladder is a fall from there.
    player.teleportTo(fx, fz)
    player.hold(field.heightAt(fx, fz) + 4)
    const heldY = rig.position.y
    for (let t2 = 0; t2 < 1; t2 += DT) player.update(DT, still())
    if (rig.position.y === heldY && player.held) holds++
    if (walkFor(-t.ux, -t.uz, -1, 4) > 3.5) drops++
    // A headset hand grips a rung at chest height and draws down 0.8 m: she rises 0.8 m and stays when it lets go.
    player.teleportTo(fx, fz)
    const y0 = rig.position.y, hand = new THREE.Vector3(t.x + t.ux * TOWER.ladderOut, 0, t.z + t.uz * TOWER.ladderOut)
    for (let i = 0; i <= 40; i++) {
      hand.y = rig.position.y + 1.2 - (0.8 * i) / 40
      climb.grip('right', true, i === 0, true, hand)
    }
    climb.grip('right', false, false, true, hand)
    for (let t2 = 0; t2 < 1; t2 += DT) player.update(DT, still())
    if (Math.abs(rig.position.y - y0 - 0.8) < 0.02 && player.held) pulls++
  }
  // The trigger and the deck, per tower: aimed away it mounts nothing; aimed at the ladder it puts her 1 m down at the foot line facing it; the trigger draws her down to the ground unhurt, then up onto the deck by a stride-limited step off.
  let aimedOff = 0, mounts = 0, trigDown = 0, trigUp = 0, steps = 0
  for (const t of m.towers) {
    const deck = field.heightAt(t.x, t.z) + TOWER.deck
    const fx = t.x + t.ux * TOWER.foot, fz = t.z + t.uz * TOWER.foot, ground = field.heightAt(fx, fz)
    const l = { x: fx, z: fz, ux: t.ux, uz: t.uz, top: deck }
    const hx = t.x + t.ux * TOWER.ladderOut, hz = t.z + t.uz * TOWER.ladderOut
    player.teleportTo(t.x, t.z, deck)
    rig.rotation.set(0, 2, 0)
    if (!mountFromDeck(climb, player, rig, camera, l, true).mounted && !player.held) aimedOff++
    const mt = mountFromDeck(climb, player, rig, camera, l)
    if (mt.mounted && player.held && Math.abs(player.standY - (deck - 1)) < 1e-6 && Math.hypot(rig.position.x - fx, rig.position.z - fz) < 1e-6 && mt.facing > 0.999) mounts++
    const down = ride(climb, player, rig, hx, hz, -1, () => !player.held)
    if (down.fell === 0 && Math.abs(player.standY - ground) < 0.1 && Math.hypot(rig.position.x - fx, rig.position.z - fz) < 1e-6) trigDown++
    const up = ride(climb, player, rig, hx, hz, 1, () => !player.held && Math.abs(player.standY - deck) < 0.05)
    if (up.fell === 0 && Math.abs(player.standY - deck) < 0.05 && Math.hypot(rig.position.x - t.x, rig.position.z - t.z) < 1e-6) trigUp++
    if (up.stride < (2 * TOWER.foot) / (CLIMB.step * 60)) steps++
  }
  const n = m.towers.length
  const across = { x: 0, z: 0 }, [wx, wz] = m.lines[0].xz, wy = field.heightAt(wx, wz) + POST_HEIGHT
  check(palisades.onWallTop(wx, wz, wy, across) && Math.abs(Math.hypot(across.x, across.z) - 1) < 1e-6 && !palisades.onWallTop(wx, wz, wy - 1, across) && !palisades.onWallTop(wx + 1, wz, wy, across),
    'feet at a wall\'s top are on its points, with the unit across it; a metre lower or a metre off, not')
  check(ups === n, 'every tower: walked up its ladder onto its deck, unhurt', `${ups}/${n}`)
  check(downs === n, 'and walked off its deck down the ladder to its foot, unhurt', `${downs}/${n}`)
  check(aimedOff === n, 'a gaze aimed away from a ladder\'s top mounts nothing, from the deck', `${aimedOff}/${n}`)
  check(mounts === n, 'from the deck, a gaze at the ladder\'s top puts her 1 m down at its foot line, held and facing it', `${mounts}/${n}`)
  check(trigDown === n, 'the trigger held on a rung draws her down from the mount to the ground at the foot, unhurt', `${trigDown}/${n}`)
  check(trigUp === n && steps === n, 'and the trigger draws her up onto the deck, the step off a slide no faster than twice its mean pace, unhurt', `${trigUp}/${n} up, ${steps}/${n} smooth`)
  check(pulls === n, 'a gripped rung drawn down 0.8 m lifts her 0.8 m, held when the hand lets go', `${pulls}/${n}`)
  check(holds === n && drops === n, 'held 4 m up, she stays; walking back off the ladder is a fall from there', `${holds}/${n} held, ${drops}/${n} fell`)
}

console.log('\nthe scaffold towers')
{
  const towers = sites.filter((s) => s.tower)
  check(towers.length >= 10 && towers.length < sites.length, 'the scaffold kind is every other labyrinth: some, not all', `${towers.length} of ${sites.length}`)
  const N = SCAFFOLD.bays
  const bad = { top: [], cells: [], drop: [], descent: [], spans: [] }
  let drops = 0
  const buf = new Float64Array(16)
  for (const s of towers) {
    const sc = labyrinths.mazeOf(s).scaffold
    const edges = graphOf(sc)
    const all = reachFrom(edges, () => true), noDown = reachFrom(edges, (k) => k === 'walk' || k === 'up')
    if (!all.has(PLANK_NODE)) bad.top.push(s)
    for (let l = 1; l <= SCAFFOLD.floors; l++) for (let c = 0; c < N * N; c++) if (sc.floor[l][c] && !all.has(nodeOf(l, Math.floor(c / N), c % N))) bad.cells.push(s)
    const oneWay = edges.filter((e) => e[2] === 'drop' && e[1] >= 0 && all.has(e[0]) && all.has(e[1]))
    if (oneWay.length === 0) bad.drop.push(s)
    drops += oneWay.length
    if (noDown.has(PLANK_NODE)) bad.descent.push(s)
    // The walker's stone: a floor's bay is a span at its level off the hatch and none in the hatch.
    for (let l = 1; l <= SCAFFOLD.floors; l++) {
      const y = levelY(sc, (x, z) => field.heightAt(x, z), l)
      for (let i = 0; i < N; i++) {
        for (let j = 0; j < N; j++) {
          for (const da of [-0.4, 0, 0.4]) {
            for (const db of [-0.4, 0, 0.4]) {
              const x = sc.cx + sc.ux * ((i - (N - 1) / 2) * SCAFFOLD.bay + da) + sc.vx * ((j - (N - 1) / 2) * SCAFFOLD.bay + db)
              const z = sc.cz + sc.uz * ((i - (N - 1) / 2) * SCAFFOLD.bay + da) + sc.vz * ((j - (N - 1) / 2) * SCAFFOLD.bay + db)
              const f = frameOf(sc, x, z, [0, 0, 0, 0])
              const n = palisades._spans(x, z, undefined, buf)
              let has = false
              for (let k = 0; k < n; k++) if (Math.abs(buf[k * 2 + 1] - y) < 1e-6) has = true
              const want = sc.floor[l][i * N + j] === 1 && !inHatch(sc, l, i, j, f[0], f[1])
              if (has !== want) bad.spans.push(s)
            }
          }
        }
      }
    }
  }
  const list = (a) => (a.length ? `${new Set(a).size} bad, first at (${a[0].cx.toFixed(0)}, ${a[0].cz.toFixed(0)})` : '')
  check(bad.top.length === 0, 'every scaffold: the plank is reached from the ground along the directed graph', list(bad.top))
  check(bad.cells.length === 0, 'every floor cell of every scaffold is reached from the ground', list(bad.cells))
  check(bad.descent.length === 0, 'and the way to the plank needs a descent or drop: climbing alone never reaches it', list(bad.descent))
  check(bad.drop.length === 0, 'every scaffold has a one-way drop to a floor she can reach', `${drops} drops over ${towers.length}${list(bad.drop)}`)
  check(bad.spans.length === 0, 'the walker finds every net floor at its level and none in a ladder\'s hatch', list(bad.spans))

  // Walked on the first scaffold: each ladder up to its upper floor and down again, the plank, and the rope.
  const s = towers[0], m = labyrinths.mazeOf(s), sc = m.scaffold
  const ground = (x, z) => field.heightAt(x, z)
  const DT = 1 / 60
  const rig = new THREE.Group(), camera = new THREE.PerspectiveCamera()
  rig.add(camera)
  camera.position.y = 1.6
  const player = new Player(rig, camera, walk)
  const loot = { has: () => true }
  const host = Object.assign(Object.create(Palisades.prototype), { labyrinths, field, loot, active: new Map([[0, { site: s }]]), _ropes: new Set(), _ropeVersion: 0 })
  const climb = new Climb(player, host)
  const still = () => ({ move: 0, strafe: 0, lift: 0, turn: 0, unstick: false, instant: true })
  const walkFor = (fx, fz, secs, until) => {
    rig.rotation.set(0, Math.atan2(-fx, -fz), 0)
    rig.updateMatrixWorld(true)
    let fell = 0
    for (let t = 0; t < secs && !until(); t += DT) {
      const input = { ...still(), move: 1 }
      climb.settle(DT, input)
      climb.desk(DT, input, fx, fz)
      player.update(DT, input)
      rig.updateMatrixWorld(true)
      fell = Math.max(fell, player.fell)
    }
    return fell
  }
  const ladders = scaffoldLadders(sc, ground)
  let ups = 0, downs = 0
  for (const l of ladders) {
    player.teleportTo(l.x + l.ux * 0.3, l.z + l.uz * 0.3, l.bottom)
    const upFell = walkFor(-l.ux, -l.uz, 15, () => !player.held && Math.abs(player.standY - l.top) < 0.05)
    if (upFell === 0 && Math.abs(player.standY - l.top) < 0.05 && Math.hypot(rig.position.x - l.exitX, rig.position.z - l.exitZ) < 0.3) ups++
    const dx = l.x - l.exitX, dz = l.z - l.exitZ, dl = Math.hypot(dx, dz)
    const downFell = walkFor(dx / dl, dz / dl, 15, () => !player.held && player.standY < l.top - 1)
    if (downFell === 0 && Math.abs(player.standY - l.bottom) < 0.1) downs++
  }
  let mounts = 0, trigDown = 0, trigUp = 0
  for (const l of ladders) {
    player.teleportTo(l.exitX, l.exitZ, l.top)
    rig.rotation.set(0, 1, 0)
    const mt = mountFromDeck(climb, player, rig, camera, l)
    if (mt.mounted && player.held && Math.abs(player.standY - (l.top - 1)) < 1e-6 && Math.hypot(rig.position.x - l.x, rig.position.z - l.z) < 1e-6 && mt.facing > 0.999) mounts++
    const down = ride(climb, player, rig, l.px, l.pz, -1, () => !player.held)
    if (down.fell === 0 && Math.abs(player.standY - l.bottom) < 0.1) trigDown++
    const up = ride(climb, player, rig, l.px, l.pz, 1, () => !player.held && Math.abs(player.standY - l.top) < 0.05)
    if (up.fell === 0 && Math.abs(player.standY - l.top) < 0.05 && Math.hypot(rig.position.x - l.exitX, rig.position.z - l.exitZ) < 1e-6) trigUp++
  }
  check(mounts === ladders.length, 'every ladder of a scaffold: a gaze at it from its floor puts her 1 m down at its foot line, held and facing it', `${mounts}/${ladders.length}`)
  check(trigDown === ladders.length && trigUp === ladders.length, 'and the trigger draws her down to its foot and back up onto the floor, unhurt', `${trigDown}/${ladders.length} down, ${trigUp}/${ladders.length} up`)
  check(ups === ladders.length, 'every ladder of a scaffold: walked up onto its upper floor, unhurt', `${ups}/${ladders.length}`)
  check(downs === ladders.length, 'and walked off that floor down the ladder to its foot, unhurt', `${downs}/${ladders.length}`)

  const rope = host.ropeAt(s), plank = levelY(sc, ground, PLANK)
  check(host.onPlank(sc.cx, plank, sc.cz) && !host.onPlank(sc.cx, plank - 2, sc.cz) && !host.onPlank(sc.cx + 20, plank, sc.cz), 'the plank is under her feet on the plank only: not 2 m below it, not off the scaffold')
  const hit = host.pickAt(rope.x, plank + 0.1, rope.z, 0.1)
  check(hit === null, 'the rope coil is on the plank, not out where the rope will hang')
  const coil = scaffoldRope(sc, ground).coil
  const first = host.pickAt(coil[0], plank + 0.1, coil[1], 0.3)
  check(first !== null && first.rope === true && host.take(first).absorbed === true && host._ropes.size === 1, 'the first grab of the coil drops the rope and holds nothing')
  check(host.pickAt(rope.x, plank + 0.1, rope.z, 0.3)?.rope === true && host.pickAt(coil[0], plank + 0.1, coil[1], 0.1) === null, 'and the rope then hangs out past the plank\'s edge, its coil gone')
  player.teleportTo(coil[0], coil[1], plank)
  host.take(host.pickAt(rope.x, plank + 0.1, rope.z, 0.3))
  let secs = 0, fell = 0
  for (; secs < 60 && (player.held || secs === 0); secs += DT) {
    const input = { ...still(), move: 1 }
    climb.rope(DT, input)
    player.update(DT, input)
    rig.updateMatrixWorld(true)
    fell = Math.max(fell, player.fell)
  }
  const want = (rope.top - rope.bottom) / SCAFFOLD.ropeSpeed
  check(fell === 0 && Math.abs(player.standY - rope.bottom) < 0.1 && Math.abs(secs - want) < 0.2, 'the second grab lets her down the rope at 2 m/s to the ground, unhurt', `${secs.toFixed(2)} s for ${want.toFixed(2)} s, standing ${player.standY.toFixed(2)} over ${rope.bottom.toFixed(2)}, fell ${fell.toFixed(2)}`)
}

console.log(failures === 0 ? '\nall labyrinth checks passed' : `\n${failures} labyrinth check(s) FAILED`)
process.exit(failures === 0 ? 0 : 1)
