// The wild creatures that walk each labyrinth's maze (design/41-palisade-labyrinths.md, "Patrols"). Three-free.
//
// Each labyrinth near her holds 1-3 patrollers, a pure function of the world seed and the region's biome and danger: species of the habitats that fit the biome (pocket/habitat.js), one tier over what the region's danger mostly rolls (pocket/danger.js). Each walks the maze's graph on a closed-form clock, so every client sees it in the same place with no traffic. It notices her in the half circle it faces when no wall is between, walks the maze's graph to her, and engages when she is close and in sight.
//
// `list()` is the provider the wild-creature renderer draws from; `onEncounter(patroller)` is where an engagement starts a fight.

import { lerp, mulberry32 } from '../sim/mathx.js'
import { hash32 } from '../sim/score.js'
import { dangerAt, levelAt, LEVELS, mixAt } from '../pocket/danger.js'
import { HABITATS, TIER_ORDER, UNSEEN } from '../pocket/habitat.js'

export const PATROL = {
  // Patrollers per labyrinth, inclusive.
  count: [1, 3],
  // Ground speed on the round, metres per second: under her walk.
  speed: [0.35, 0.55],
  // Noticed within `noticeM` inside the half circle it faces and with no wall between; it then walks the maze's graph to her at `chaseSpeed` m/s (under her walk), engaging within `engageM` with no wall between; let go past `forgetM`.
  chaseSpeed: 1,
  noticeM: 6,
  engageM: 3,
  forgetM: 10,
  // She is not noticed from more than this over the ground it stands on (a tower's deck).
  aboveM: 4,
  // Patrols are laid for the labyrinths within this of her, and kept to twice it.
  layM: 160,
  // Seconds it stands in each dead end of its round, and in the middle at the round's turn.
  pause: [2, 5],
  middleS: 8,
}

// Grounds a patroller can walk the maze on: not the water's, not underground.
const LAND = ['open', 'edge', 'wood', 'bank', 'steep', 'high', 'far']

const FORMS = []
for (const [family, H] of Object.entries(HABITATS)) {
  if (!H.ground.some((g) => LAND.includes(g))) continue
  for (const [form, tier] of Object.entries(H.forms)) if (!UNSEEN.includes(form)) FORMS.push({ family, form, tier, biomes: H.biomes })
}

/** The tier at the median of what `danger` rolls: the region's own. */
export function regionTier(danger) {
  const mix = mixAt(danger)
  let sum = 0
  for (const t of TIER_ORDER) if ((sum += mix[t]) >= 0.5) return t
  throw new Error(`regionTier: the mix at ${danger} sums to ${sum}`)
}

/** The patrollers of labyrinth `s` in a region of `biome` and `danger`: [{ id, species, family, tier, level, round }], fixed by `seed`. */
export function patrolOf(seed, s, m, { biome, danger }) {
  const pool = FORMS.filter((f) => f.biomes.includes(biome))
  if (pool.length === 0) throw new Error(`patrolOf: no walking species live in ${biome}`)
  const want = Math.min(TIER_ORDER.length - 1, TIER_ORDER.indexOf(regionTier(danger)) + 1)
  // The wanted tier, else the nearest one below, else above, that the biome has: groupAt's order.
  const steps = [...TIER_ORDER.slice(0, want + 1).reverse(), ...TIER_ORDER.slice(want + 1)]
  const tier = steps.find((t) => pool.some((f) => f.tier === t))
  const here = pool.filter((f) => f.tier === tier)
  const rand = mulberry32(hash32(seed, s.rx, s.rz, 0x7a7201))
  const n = PATROL.count[0] + Math.floor(rand() * (PATROL.count[1] - PATROL.count[0] + 1))
  const out = []
  for (let i = 0; i < n; i++) {
    const f = here[Math.floor(rand() * here.length)]
    const at = Math.min(1, Math.max(0, danger + LEVELS.spread * (rand() + rand() - 1)))
    const hash = hash32(seed, s.rx, s.rz, i, 0x7a7202)
    out.push({ id: `lp:${s.rx},${s.rz}:${i}`, species: f.form, family: f.family, tier, level: Math.round(levelAt(tier, at)), round: roundOf(m, hash, lerp(PATROL.speed[0], PATROL.speed[1], rand())) })
  }
  return out
}

/** `regionAt(x, z)` over the island's queries: `biome(x, z)` an id, `tier` a TierField, `coast` a CoastDistance, `threads` safeThreads. */
export function regionQuery({ biome, tier, coast, threads }) {
  return (x, z) => ({ biome: biome(x, z), danger: dangerAt({ tier: tier.at(x, z), coastM: coast.at(x, z), roadM: threads.roadM(x, z), townM: threads.townM(x, z) }) })
}

function shuffled(list, rand) {
  const out = list.slice()
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

/** Maze `m`'s round for the patroller hashed `hash`: an Euler walk of its graph from the middle and back, at `speed` m/s. Points `xs`, `zs`, the seconds `ts` each is reached, and the round's `length`. */
export function roundOf(m, hash, speed) {
  const total = m.cells.length, rand = mulberry32(hash32(hash, 0, 5))
  const at = (id) => (id === total ? m.middle : m.cells[id])
  const xs = [], zs = [], ts = []
  let t = 0
  const put = (x, z, pause) => {
    if (xs.length > 0) t += Math.hypot(x - xs[xs.length - 1], z - zs[zs.length - 1]) / speed
    xs.push(x); zs.push(z); ts.push(t)
    if (pause > 0) { t += pause; xs.push(x); zs.push(z); ts.push(t) }
  }
  const seen = new Uint8Array(total + 1)
  seen[total] = 1
  put(m.middle[0], m.middle[1], 0)
  const stack = [{ id: total, ways: shuffled(m.ways[total], rand), i: 0, via: null }]
  while (stack.length > 0) {
    const f = stack[stack.length - 1]
    if (f.i < f.ways.length) {
      const w = f.ways[f.i++]
      if (seen[w.to]) continue
      seen[w.to] = 1
      put(w.x, w.z, 0)
      put(...at(w.to), m.ways[w.to].length === 1 ? PATROL.pause[0] + rand() * (PATROL.pause[1] - PATROL.pause[0]) : 0)
      stack.push({ id: w.to, ways: shuffled(m.ways[w.to], rand), i: 0, via: w })
    } else {
      stack.pop()
      if (f.via === null) continue
      const back = stack[stack.length - 1].id
      put(f.via.x, f.via.z, 0)
      put(...at(back), back === total ? PATROL.middleS : 0)
    }
  }
  return { xs, zs, ts, length: t, offset: ((hash % 100003) / 100003) * t }
}

/** Where `round` has its walker at world time `seconds`, into `out` { x, z, moving, heading }: heading is the yaw (forward is sin, cos) of the leg it is on, or last was on while it stands. */
export function roundAt(round, seconds, out) {
  const { xs, zs, ts, length } = round
  const tau = (((seconds + round.offset) % length) + length) % length
  let lo = 0, hi = ts.length - 1
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (ts[mid] <= tau) lo = mid
    else hi = mid
  }
  const f = ts[hi] > ts[lo] ? (tau - ts[lo]) / (ts[hi] - ts[lo]) : 0
  out.x = lerp(xs[lo], xs[hi], f)
  out.z = lerp(zs[lo], zs[hi], f)
  out.moving = xs[lo] !== xs[hi] || zs[lo] !== zs[hi]
  // A standing walker faces the way it came: back up to the last leg that moved.
  let a = lo, b = hi
  while (xs[a] === xs[b] && zs[a] === zs[b] && a > 0) { b = a; a-- }
  out.heading = xs[a] === xs[b] && zs[a] === zs[b] ? 0 : Math.atan2(xs[b] - xs[a], zs[b] - zs[a])
  return out
}

const _at = { x: 0, z: 0, moving: false, heading: 0 }

export class LabyrinthPatrol {
  /**
   * @param labyrinths  layers/labyrinths.js Labyrinths: sitesIn, mazeOf
   * @param seed        the world seed
   * @param regionAt    (x, z) => { biome, danger }, asked once per labyrinth (regionQuery)
   * @param ground      a function (x, z) => metres, the bare ground, for the height she is noticed from
   */
  constructor({ labyrinths, seed, regionAt, ground }) {
    if (typeof ground !== 'function') throw new Error(`LabyrinthPatrol: ground must be a function (x, z) => metres, got ${typeof ground}`)
    this.labyrinths = labyrinths
    this.seed = seed
    this.regionAt = regionAt
    this.ground = ground
    // 'rx,rz' -> { site, walkers: [{ id, species, family, tier, level, round, x, z, heading, state, clock, node, next }] }
    this.laid = new Map()
    // Called with a patroller's list entry when it engages her.
    this.onEncounter = null
    this._sites = []
  }

  /** Once a frame, with her head and the room's clock: lay the labyrinths near, move every patroller and run its noticing. */
  update(head, seconds) {
    const R = PATROL.layM
    const near = this.labyrinths.sitesIn(head.x - R, head.z - R, head.x + R, head.z + R, this._sites).filter((s) => Math.hypot(s.cx - head.x, s.cz - head.z) < R)
    for (const s of near) {
      const key = `${s.rx},${s.rz}`
      if (this.laid.has(key)) continue
      const walkers = patrolOf(this.seed, s, this.labyrinths.mazeOf(s), this.regionAt(s.cx, s.cz))
      for (const w of walkers) Object.assign(w, { x: 0, z: 0, heading: 0, state: 'patrol', clock: null, node: -1, next: [] })
      this.laid.set(key, { site: s, walkers })
    }
    for (const [key, l] of this.laid) {
      if (Math.hypot(l.site.cx - head.x, l.site.cz - head.z) > 2 * R) this.laid.delete(key)
      else for (const w of l.walkers) this._step(w, head, seconds, l.site)
    }
  }

  _step(w, head, seconds, s) {
    const dt = w.clock === null ? 0 : Math.min(0.25, Math.max(0, seconds - w.clock))
    w.clock = seconds
    if (w.state === 'patrol') {
      this._onRound(w, seconds)
      if (!this._sees(w, head, s)) return
      w.state = 'chasing'
      // It first goes to the centre of the cell it stands in: its round's leg runs straight to or from there.
      w.node = this.labyrinths.nodeAt(s, w.x, w.z)
      w.next = [{ ...this._centre(this.labyrinths.mazeOf(s), w.node), node: w.node }]
    }
    const dx = head.x - w.x, dz = head.z - w.z, d = Math.hypot(dx, dz)
    if (d > PATROL.forgetM || head.y - this.ground(w.x, w.z) >= PATROL.aboveM) {
      w.state = 'patrol'
      this._onRound(w, seconds)
      return
    }
    if (w.state === 'engaged') return
    if (d < PATROL.engageM && this.labyrinths.sightClear(w.x, w.z, head.x, head.z)) {
      w.state = 'engaged'
      w.heading = Math.atan2(dx, dz)
      if (this.onEncounter) this.onEncounter(this._entry(w))
      return
    }
    this._chase(w, head, s, dt, dx, dz)
  }

  _onRound(w, seconds) {
    roundAt(w.round, seconds, _at)
    w.x = _at.x
    w.z = _at.z
    w.heading = _at.heading
    w.next = []
  }

  /** Whether it notices her: within noticeM in the half circle it faces, not from more than aboveM over its ground, and with no wall between. */
  _sees(w, head, s) {
    const dx = head.x - w.x, dz = head.z - w.z
    return Math.hypot(dx, dz) < PATROL.noticeM && Math.sin(w.heading) * dx + Math.cos(w.heading) * dz > 0 && head.y - this.ground(w.x, w.z) < PATROL.aboveM && this.labyrinths.sightClear(w.x, w.z, head.x, head.z)
  }

  _centre(m, node) {
    const [x, z] = node === m.cells.length ? m.middle : m.cells[node]
    return { x, z }
  }

  /** Walks it a step toward her along the maze's graph: node centre to opening to node centre, so never through a wall. The path is planned at each node centre; in her own cell it closes on her in a straight line while it sees her. */
  _chase(w, head, s, dt, dx, dz) {
    const m = this.labyrinths.mazeOf(s)
    const target = this.labyrinths.nodeAt(s, head.x, head.z)
    if (w.next.length === 0 && target !== -1) {
      const here = w.node, c = this._centre(m, here)
      // Off its node's centre (closing on her in her cell) it returns there before taking an opening.
      if (Math.hypot(w.x - c.x, w.z - c.z) > 1e-6) w.next = [{ ...c, node: here }]
      else if (here !== target) w.next = this._hops(m, here, target)
    }
    let goal = w.next[0]
    if (goal === undefined) {
      if (target === -1 || !this.labyrinths.sightClear(w.x, w.z, head.x, head.z)) return
      goal = head
    }
    const gx = goal.x - w.x, gz = goal.z - w.z, g = Math.hypot(gx, gz), step = PATROL.chaseSpeed * dt
    if (g > 1e-9) w.heading = Math.atan2(gx, gz)
    if (g <= step) {
      w.x = goal.x
      w.z = goal.z
      if (goal !== head) {
        w.next.shift()
        if (goal.node >= 0) w.node = goal.node
      }
    } else {
      w.x += (gx / g) * step
      w.z += (gz / g) * step
    }
  }

  /** The points from node `from`'s centre to node `to`'s, nearest by hops: each opening's point, then the next centre (tagged `node`; openings are -1). */
  _hops(m, from, to) {
    const parent = new Map([[from, -1]])
    const queue = [from]
    for (let q = 0; q < queue.length && !parent.has(to); q++) {
      for (const way of m.ways[queue[q]]) {
        if (parent.has(way.to)) continue
        parent.set(way.to, queue[q])
        queue.push(way.to)
      }
    }
    if (!parent.has(to)) throw new Error(`LabyrinthPatrol: node ${to} is not reached from ${from}`)
    const nodes = [to]
    while (nodes[0] !== from) nodes.unshift(parent.get(nodes[0]))
    const out = []
    for (let i = 1; i < nodes.length; i++) {
      const way = m.ways[nodes[i - 1]].find((o) => o.to === nodes[i])
      out.push({ x: way.x, z: way.z, node: -1 }, { ...this._centre(m, nodes[i]), node: nodes[i] })
    }
    return out
  }

  _entry(w) {
    return { id: w.id, species: w.species, tier: w.tier, level: w.level, x: w.x, z: w.z, heading: w.heading, state: w.state }
  }

  /** Every laid patroller as `{ id, species, tier, level, x, z, heading, state }`, `state` one of patrol, chasing, engaged. The wild-creature renderer's provider. */
  list(out = []) {
    out.length = 0
    for (const l of this.laid.values()) for (const w of l.walkers) out.push(this._entry(w))
    return out
  }
}
