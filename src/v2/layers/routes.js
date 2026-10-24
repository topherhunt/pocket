// Routes over the road graph (design/pocket/systems/town-names.md, Signposts and directions): where each town's streets lead, which hermitage and labyrinth trails leave which road, and the route from a town to one of them as exit direction, forks and the side the trail leaves on. The exit signposts and the townsfolk's directions are both read off it. Three-free and a pure function of the plan.
import { hash32 } from '../../sim/score.js'
import { compass } from '../talk/world.js'

export const ROUTES = {
  // A trail's mouth farther than this (m of travel from the town) is not worth giving directions to or a signboard.
  near: 1500,
  // Metres a trail's end may lie from the road's centreline.
  attach: 12,
  // Arms on one exit signpost, and the most towns among them.
  arms: 4,
  towns: 3,
  // Metres off the street's last point the exit signpost stands, and the stretch of street its bearing is read over.
  offset: 3.4,
  span: 12,
  // Metres ahead of a fork along a way that its bearing is read at, and the step directions round distances to.
  look: 15,
  step: 50,
  // Metres between the trace's samples, and how far past the turn-off the road ahead is traced for a landmark.
  sample: 10,
  ahead: 800,
}

const KIND_LABEL = { labyrinth: 'Labyrinth', hermit: 'Hermitage' }

const dist2 = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz)

/** Distance from (x, z) to segment a-b and the fraction along it. */
function toSegment(x, z, a, b) {
  const dx = b[0] - a[0], dz = b[2] - a[2]
  const l2 = dx * dx + dz * dz
  const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[2]) * dz) / l2))
  return { d: dist2(x, z, a[0] + dx * t, a[2] + dz * t), t }
}

export class RoadRoutes {
  /**
   * `towns` and `roadPlan` as planTownsAndRoads returns them, `trails` every trail entry and `records` every trail record (trails.js; a trail's `onto` is 'road' or another trail's record id), `labyrinths` and `hermitages` their plans' `sites` (labyrinths carry `rx, rz, cx, cz`, huts `id`). A labyrinth or hut no trail reaches is left out.
   */
  constructor({ towns, roadPlan, trails, records, labyrinths, hermitages }) {
    this.towns = towns
    this.nodes = roadPlan.nodes
    this.ways = roadPlan.ways
    this.crossings = roadPlan.crossings
    this.ports = towns.map((_, i) => this.nodes.filter((n) => n.town === i))
    this._toward = new Map()
    const rec = new Map(records.map((r) => [r.id, r]))
    const byRecord = new Map(trails.map((t) => [t.record, t]))
    const trailOf = (mouth) => trails.find((t) => t.mouth === mouth)
    const dests = []
    for (const s of labyrinths) {
      const t = trailOf(`${s.rx},${s.rz}`)
      if (t !== undefined) dests.push({ id: `labyrinth:${s.rx},${s.rz}`, kind: 'labyrinth', site: s, x: s.cx, z: s.cz, trail: t })
    }
    for (const s of hermitages) {
      const t = trailOf(s.id)
      if (t !== undefined) dests.push({ id: s.id, kind: 'hermit', site: s, x: s.x, z: s.z, trail: t })
    }
    this._rec = rec
    this._byRecord = byRecord
    this.dests = dests.map((d) => ({ ...d, join: this._join(d, rec, byRecord) }))
    this._from = new Map()
  }

  /** The routes of a world plan (world-plan.js `planWorld` or `unpackWorldPlan`'s fields). */
  static fromPlan({ townPlan, roadPlan, trailPlan, labyrinthPlan, hermitages }) {
    return new RoadRoutes({
      towns: townPlan.towns,
      roadPlan,
      trails: [...trailPlan.trails, ...labyrinthPlan.trails, ...hermitages.trails],
      records: [...trailPlan.records, ...labyrinthPlan.records, ...hermitages.records],
      labyrinths: labyrinthPlan.sites,
      hermitages: hermitages.sites,
    })
  }

  /** Where destination `d`'s trail chain meets a road: `{ way, s, side, extra }` with `s` metres along the way's points, `side` the trail's side when travelling the way from its `a` end, `extra` the chain's length. */
  _join(d, rec, byRecord) {
    let t = d.trail
    let extra = t.length
    while (t.onto !== 'road') {
      t = byRecord.get(t.onto)
      if (t === undefined) throw new Error(`RoadRoutes: trail of ${d.id} ends on a missing trail`)
      extra += t.length
    }
    const pts = rec.get(t.record).pts
    const end = pts.at(-1)
    const from = pts[Math.max(0, pts.length - 3)]
    let best = null
    for (const w of this.ways) {
      if (w.pts === undefined) continue
      let arc = 0
      for (let i = 1; i < w.pts.length; i++) {
        const a = w.pts[i - 1], b = w.pts[i]
        const len = dist2(a[0], a[2], b[0], b[2])
        const q = toSegment(end[0], end[2], a, b)
        if (best === null || q.d < best.d) {
          const tx = b[0] - a[0], tz = b[2] - a[2]
          best = { d: q.d, way: w.id, s: arc + len * q.t, tx, tz }
        }
        arc += len
      }
    }
    if (best === null || best.d > ROUTES.attach) throw new Error(`RoadRoutes: the trail of ${d.id} ends ${best === null ? 'with no road' : best.d.toFixed(1)} m from a road`)
    // Left of the travel direction: with north -z, a point is left when tx * vz - tz * vx < 0.
    const cross = best.tx * (from[2] - end[2]) - best.tz * (from[0] - end[0])
    return { way: best.way, s: best.s, side: cross < 0 ? 'left' : 'right', extra }
  }

  degree(node) {
    return node.ways.length + (node.port ? 1 : 0)
  }

  other(way, node) {
    return this.nodes[way.a === node.id ? way.b : way.a]
  }

  /** The compass bearing (radians, atan2(dz, dx)) of `way` leaving `node`, read `ROUTES.look` m along it. */
  leaveAngle(node, way) {
    const forward = way.a === node.id
    const pts = way.pts
    if (pts === undefined) {
      const o = this.other(way, node)
      return Math.atan2(o.z - node.z, o.x - node.x)
    }
    const seq = forward ? pts : [...pts].reverse()
    let run = 0
    for (let i = 1; i < seq.length; i++) {
      run += dist2(seq[i - 1][0], seq[i - 1][2], seq[i][0], seq[i][2])
      if (run >= ROUTES.look || i === seq.length - 1) return Math.atan2(seq[i][2] - seq[0][2], seq[i][0] - seq[0][0])
    }
    throw new Error(`RoadRoutes: way ${way.id} has no points`)
  }

  /** The bearing of `way` leaving `node`, read `ROUTES.look` m along it from its point nearest `at` (`[x, z]`): where a street ends on the road, not where the road begins in the town. */
  bearingAt(node, way, at) {
    if (way.pts === undefined) throw new Error(`RoadRoutes: bridge way ${way.id} leaves a street`)
    const seq = way.a === node.id ? way.pts : [...way.pts].reverse()
    let from = 0
    seq.forEach((p, i) => { if (dist2(p[0], p[2], at[0], at[2]) < dist2(seq[from][0], seq[from][2], at[0], at[2])) from = i })
    let run = 0
    let i = from
    while (i < seq.length - 1 && run < ROUTES.look) { run += dist2(seq[i][0], seq[i][2], seq[i + 1][0], seq[i + 1][2]); i++ }
    if (i > from) return Math.atan2(seq[i][2] - seq[from][2], seq[i][0] - seq[from][0])
    // The way ends at the street's end: read the stretch arriving there.
    let j = from
    run = 0
    while (j > 0 && run < ROUTES.look) { run += dist2(seq[j][0], seq[j][2], seq[j - 1][0], seq[j - 1][2]); j-- }
    if (j === from) throw new Error(`RoadRoutes: way ${way.id} has no length`)
    return Math.atan2(seq[from][2] - seq[j][2], seq[from][0] - seq[j][0])
  }

  /** Shortest road distances over the nodes from `sources` (`[node, d0]`) without entering the `closed` node ids, never passing through a town: a port node other than a source is reached, not left. `{ dist, prev }`, `prev` node id -> `{ node, way }`. */
  _search(sources, closed = new Set()) {
    const dist = new Map(), prev = new Map(), done = new Set(closed)
    const start = new Set(sources.map(([n]) => n.id))
    for (const [n, d0] of sources) dist.set(n.id, d0)
    for (;;) {
      let cur = null
      for (const [id, d] of dist) if (!done.has(id) && (cur === null || d < dist.get(cur))) cur = id
      if (cur === null) return { dist, prev }
      done.add(cur)
      const node = this.nodes[cur]
      if (node.port && !start.has(cur)) continue
      for (const wid of node.ways) {
        const w = this.ways[wid]
        const o = this.other(w, node)
        const d = dist.get(cur) + w.length
        if (!dist.has(o.id) || d < dist.get(o.id)) {
          dist.set(o.id, d)
          prev.set(o.id, { node, way: w })
        }
      }
    }
  }

  /** The town other than `origin` first reached leaving `node` along `way`, or null when the way ends in no town. */
  townToward(node, way, origin) {
    const key = `${node.id}:${way.id}:${origin}`
    if (!this._toward.has(key)) {
      const first = this.other(way, node)
      const { dist } = this._search([[first, way.length]], new Set([node.id]))
      let best = null
      for (const [id, d] of dist) {
        const n = this.nodes[id]
        if (n.town >= 0 && n.town !== origin && (best === null || d < best.d)) best = { town: n.town, d }
      }
      this._toward.set(key, best === null ? null : best.town)
    }
    return this._toward.get(key)
  }

  /** The routes from town `index` to every destination within `ROUTES.near`, nearest first: `{ dest, length, port, nodes, turns, side, after }`. */
  routesFrom(index) {
    if (this._from.has(index)) return this._from.get(index)
    const ports = this.ports[index]
    const { dist, prev } = this._search(ports.map((n) => [n, 0]))
    const usable = (n) => n.town < 0 ||n.town === index
    const out = []
    for (const d of this.dests) {
      const w = this.ways[d.join.way]
      const len = w.pts.reduce((a, p, i) => (i === 0 ? 0 : a + dist2(w.pts[i - 1][0], w.pts[i - 1][2], p[0], p[2])), 0)
      const via = [[this.nodes[w.a], d.join.s], [this.nodes[w.b], len - d.join.s]]
        .filter(([n]) => dist.has(n.id) && usable(n))
        .map(([n, along]) => ({ n, along, total: dist.get(n.id) + along }))
        .sort((a, b) => a.total - b.total)[0]
      if (via === undefined) continue
      const length = via.total + d.join.extra
      if (length > ROUTES.near) continue
      out.push({ dest: d, length, ...this._steps(index, d, w, via, dist, prev) })
    }
    out.sort((a, b) => a.length - b.length)
    this._from.set(index, out)
    return out
  }

  // The forks along the path to `via.n` and then along `way`: each `{ node, way, dir, town }` is a node of degree 3 or more and the way taken there.
  _steps(index, dest, way, via, dist, prev) {
    const nodes = [via.n]
    while (prev.has(nodes[0].id)) nodes.unshift(prev.get(nodes[0].id).node)
    const port = nodes[0]
    const outs = nodes.map((n, i) => (i + 1 < nodes.length ? prev.get(nodes[i + 1].id).way : way))
    const turns = []
    let last = port
    nodes.forEach((n, i) => {
      if (this.degree(n) < 3) return
      turns.push({ node: n, way: outs[i], dir: compass(...this._vec(this.leaveAngle(n, outs[i]))), town: this.townToward(n, outs[i], index) })
      last = n
    })
    const side = via.n.id === way.a ? dest.join.side : dest.join.side === 'left' ? 'right' : 'left'
    return { port, nodes, ways: outs, along: via.along, turns, side, after: dist.get(via.n.id) + via.along - dist.get(last.id) }
  }

  // What a bridge way crosses, 'river' or 'lake'.
  _water(way) {
    return this.crossings[way.crossing].river === null ? 'lake' : 'river'
  }

  // The points of `way` walked from node `from` between `start` and `limit` metres along, as `[x, z, bridge]` (`bridge` is false or what a bridge way crosses, which is its two nodes).
  _walk(way, from, limit = Infinity, start = 0) {
    if (way.pts === undefined) {
      const o = this.other(way, from)
      const kind = this._water(way)
      return [[from.x, from.z, kind], [o.x, o.z, kind]]
    }
    const seq = way.a === from.id ? way.pts : [...way.pts].reverse()
    const out = []
    let run = 0
    for (let i = 1; i < seq.length && run < limit; i++) {
      const a = seq[i - 1], b = seq[i], len = dist2(a[0], a[2], b[0], b[2])
      if (len === 0) continue
      const t0 = Math.min(1, Math.max(0, (start - run) / len)), t1 = Math.min(1, (limit - run) / len)
      const at = (t) => [a[0] + (b[0] - a[0]) * t, a[2] + (b[2] - a[2]) * t, false]
      if (t1 > t0) {
        if (out.length === 0) out.push(at(t0))
        out.push(at(t1))
      }
      run += len
    }
    return out
  }

  // Resamples `[x, z, bridge]` points every ROUTES.sample metres, and at the last point: `[{ x, z, s, bridge }]` with `s` counted from `s0`.
  _resample(points, s0 = 0) {
    if (points.length === 0) return []
    const out = [{ x: points[0][0], z: points[0][1], s: s0, bridge: points[0][2] }]
    let acc = 0, next = ROUTES.sample
    for (let i = 1; i < points.length; i++) {
      const [ax, az] = points[i - 1], [bx, bz, bridge] = points[i]
      const len = dist2(ax, az, bx, bz)
      for (; next <= acc + len; next += ROUTES.sample) {
        const t = (next - acc) / len
        out.push({ x: ax + (bx - ax) * t, z: az + (bz - az) * t, s: s0 + next, bridge })
      }
      acc += len
    }
    if (out.at(-1).s < s0 + acc) out.push({ x: points.at(-1)[0], z: points.at(-1)[1], s: s0 + acc, bridge: points.at(-1)[2] })
    return out
  }

  /** The walk of `route` (from routesFrom(index)) as samples `ROUTES.sample` m apart from the town to the destination: `{ samples: [{ x, z, s, bridge }], joinS, ahead, end }`, `joinS` the metres at which the trail leaves the road, `ahead` the samples of the road beyond the turn-off for `ROUTES.ahead` m (counted from `joinS`) and `end` the node it ends at, as `{ town, bridge, s }` (`s` is where the way ends) or null when that is farther. */
  trace(index, route) {
    const points = []
    const add = (list) => { for (const p of list) if (points.length === 0 || p[0] !== points.at(-1)[0] || p[1] !== points.at(-1)[1]) points.push(p) }
    route.nodes.slice(0, -1).forEach((n, i) => add(this._walk(route.ways[i], n)))
    const way = route.ways.at(-1)
    const entry = route.nodes.at(-1)
    add(this._walk(way, entry, route.along))
    const joinAt = points.length - 1
    const chain = []
    for (let t = route.dest.trail; ; t = this._byRecord.get(t.onto)) {
      chain.unshift(t)
      if (t.onto === 'road') break
    }
    for (const t of chain) add([...this._rec.get(t.record).pts].reverse().map((p) => [p[0], p[2], false]))
    const samples = this._resample(points)
    const joinS = this._resample(points.slice(0, joinAt + 1)).at(-1).s
    const wayLen = this._resample(this._walk(way, entry)).at(-1).s
    const exit = this.other(way, entry)
    const ahead = this._resample(this._walk(way, entry, route.along + ROUTES.ahead, route.along), joinS)
    const left = wayLen - route.along
    const onward = exit.ways.filter((w) => w !== way.id)
    const bridge = onward.length === 1 && this.ways[onward[0]].crossing >= 0 && !exit.port ? this._water(this.ways[onward[0]]) : false
    const end = left <= ROUTES.ahead && ((exit.town >= 0 && exit.town !== index) || bridge) ? { town: exit.town, bridge, s: joinS + left } : null
    return { samples, joinS, ahead, end }
  }

  _vec(angle) {
    return [Math.cos(angle), Math.sin(angle)]
  }

  /** The route's side and distances, with its exit direction: `{ dest, exit: { dir, x, z }, turns, side, metres, total }`, `metres` since the last fork (rounded) and `total` the whole walk. */
  plan(index, route) {
    const t = this.towns[index]
    const street = t.roads[route.port.port.stub]
    const end = street.at(-1)
    const d = route.dest
    return {
      dest: d,
      exit: { dir: compass(end[0] - t.x, end[2] - t.z), x: end[0], z: end[2] },
      turns: route.turns.map((s) => ({ dir: s.dir, town: s.town })),
      side: route.side,
      metres: Math.max(ROUTES.step, Math.round(route.after / ROUTES.step) * ROUTES.step),
      total: route.length,
    }
  }

  /** The exit signposts, one per street of every town, as `{ node, x, z, seed, boards: [{ label, angle }] }` in sign order. */
  exits() {
    const signs = []
    this.towns.forEach((t, index) => {
      const routes = this.routesFrom(index)
      this.ports[index].forEach((port) => {
        const street = t.roads[port.port.stub]
        const end = street.at(-1)
        let back = street.length - 1
        let run = 0
        while (back > 0 && run < ROUTES.span) {
          back--
          run += dist2(street[back][0], street[back][2], street[back + 1][0], street[back + 1][2])
        }
        const angle = Math.atan2(end[2] - street[back][2], end[0] - street[back][0])
        const arms = []
        const { dist, prev } = this._search([[port, 0]])
        // The arm points down the road leaving the port toward `id`.
        const roadAngle = (id) => {
          let way = null
          for (let n = id; n !== port.id; n = prev.get(n).node.id) way = prev.get(n).way
          return this.bearingAt(port, way, end)
        }
        const reached = []
        for (const [id, d] of dist) {
          const n = this.nodes[id]
          if (n.town >= 0 && n.town !== index) reached.push({ label: this.towns[n.town].name, d, town: n.town, angle: roadAngle(id) })
        }
        reached.sort((a, b) => a.d - b.d)
        const seen = new Set()
        for (const r of reached) if (!seen.has(r.town) && seen.size < ROUTES.towns) { seen.add(r.town); arms.push({ label: r.label, d: r.d, angle: r.angle }) }
        const kinds = new Set()
        for (const r of routes) {
          if (r.port !== port || kinds.has(r.dest.kind)) continue
          kinds.add(r.dest.kind)
          arms.push({ label: KIND_LABEL[r.dest.kind], d: r.length, angle: r.nodes.length > 1 ? roadAngle(r.nodes[1].id) : this.bearingAt(port, this.ways[r.dest.join.way], end) })
        }
        arms.sort((a, b) => a.d - b.d)
        if (arms.length === 0) throw new Error(`RoadRoutes: ${t.id} street ${port.port.stub} leads nowhere`)
        signs.push({
          node: `exit:${t.id}:${port.port.stub}`,
          x: end[0] - Math.sin(angle) * ROUTES.offset,
          z: end[2] + Math.cos(angle) * ROUTES.offset,
          seed: hash32(index, port.port.stub, 8821),
          town: index,
          boards: arms.slice(0, ROUTES.arms).map((a) => ({ label: a.label, angle: a.angle })),
        })
      })
    })
    return signs
  }
}
