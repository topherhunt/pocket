// The ledge post-pass (00-requirements.md, v16 reviewed): a ledge between standable floors in a forbidden band, as the walk gate measures it on the ground as built, is moved out of it by dents (plan.setDents) that raise or lower the floor of the room on each side, half each; the ground is read again where they fell, and the round that read best stands. The plan places its ledges in legal bands (plan.js, LEDGE), so only runs over LONG m of what the relief and the corners left are moved. A ledge goes to the nearer band, save that rooms the graph holds apart never come down to a climb and a planned drop stays in its band. Its last `traps` rounds also go round the traps, ground a walker drops into and cannot leave, as the walk gate classes it with everything built in place: any ledge out of one that is no planned drop goes down to a climb where the graph joins its rooms, and up to a wall where it holds them apart. Nothing moves within REACH of anything built, nor a swamp's floor under its water.
import { LAYERS, EXT } from './v16-ground.mjs'
import { SWAMP } from '../src/v16/world.js'

const STEEP = 0.5, GRAY = [[1, 1.8], [2.5, 4]], CELL = 2, BLOCK = 64, REACH = 4, MOST = 1.2, RELAX = 0.8, LONG = 3.5
const HEAL = 10 // m about a pinched floor within which heal() drops the dents
const TO = { climb: 0.7, drop: 2.15, wall: 4.4 }

/** The length in cells of the run each marked cell belongs to, cells within 2 of each other being one run, as the walk gate joins them. */
function runsOf(M, N) {
  for (const g0 of M.keys()) {
    if (M.get(g0)) continue
    const q = [g0]; M.set(g0, 1); let i0 = N, i1 = -1, j0 = N, j1 = -1
    for (let n = 0; n < q.length; n++) {
      const g = q[n], i = g % N, j = Math.floor(g / N); i0 = Math.min(i0, i); i1 = Math.max(i1, i); j0 = Math.min(j0, j); j1 = Math.max(j1, j)
      for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) { const o = g + b * N + a; if (M.get(o) === 0) { M.set(o, 1); q.push(o) } }
    }
    const len = Math.hypot(i1 - i0 + 1, j1 - j0 + 1)
    for (const g of q) M.set(g, len)
  }
  return M
}

const areasOf = (set) => [...set].map((t) => t.split(':').map(Number)).filter(([i, j]) => i >= 0 && j >= 0 && i < (2 * EXT) / BLOCK && j < (2 * EXT) / BLOCK).map(([i, j]) => [i * BLOCK - EXT, j * BLOCK - EXT, (i + 1) * BLOCK - EXT, (j + 1) * BLOCK - EXT])

/** Moves the plan's floors until the ground G shows no ledge in a forbidden band and no way into a trap, rescanning G as it goes. start: dents to begin from (plan.setDents); from: the round to begin at; save(next round, dents): called after each; links(): lays everything built on G again (a rescan clears it). Returns the dents as a Float32Array, a line per round and the line of the round kept. */
export function legalize(plan, G, { start = null, from = 0, rounds = 8, traps = 2, links, save = () => {} } = {}) {
  const { N, H, FLAG, RES } = G, R = plan.rooms, NR = R.n, top = (g) => H[g * LAYERS], ok = (g) => FLAG[g * LAYERS] === 1
  const xOf = (g) => (g % N) * RES - EXT, zOf = (g) => Math.floor(g / N) * RES - EXT
  const dropped = new Set(plan.drops.map((d) => Math.min(d.a, d.b) * NR + Math.max(d.a, d.b)))
  const uf = Int32Array.from({ length: NR }, (_, r) => r), find = (r) => { while (uf[r] !== r) r = uf[r] = uf[uf[r]]; return r }
  for (const p of plan.pairs) if (p.open) uf[find(p.a)] = find(p.b)
  for (const b of [...plan.bridges, ...plan.arches]) uf[find(b.ra)] = find(b.rb)
  for (const t of plan.tunnels) uf[find(t.a)] = find(t.b)
  // Floors by anything built stay put, by a ribbon only those at its ends, and so do those where the graph crosses a border.
  const gates = new Set(), gateKey = (x, z) => Math.round(x / 2) * 8192 + Math.round(z / 2)
  for (const p of plan.pairs) if (p.open && !p.tight) for (let b = -2; b <= 2; b += 2) for (let a = -2; a <= 2; a += 2) gates.add(gateKey(p.s[p.at * 2] + a, p.s[p.at * 2 + 1] + b))
  const strips = new Set(plan.ribbons.map((B) => B.box)), ends = plan.ribbons.flatMap(({ line: L }) => [[L[0], L[2]], [L[L.length - 3], L[L.length - 1]]])
  const near = (x, z) => gates.has(gateKey(x, z)) || plan.quiet.some(([a, b]) => Math.hypot(x - a, z - b) < REACH) || ends.some(([a, b]) => Math.hypot(x - a, z - b) < REACH) || plan.boxes.some((B) => { if (strips.has(B)) return false; const dx = x - B.cx, dz = z - B.cz; return Math.abs(dx * B.ux + dz * B.uz) < B.hl + REACH && Math.abs(dx * B.uz - dz * B.ux) < B.hw + REACH })
  const held = (r) => r < 0 || r >= NR - plan.ribbons.length || (R.biome[r] === SWAMP && R.water[r])
  const seeds = new Map(), side = new Map()
  // A seed is one room's move on one side of the ledges through a CELL square: keyed by room, square and the side it faces (of 8).
  const keyOf = (r, x, z, ux, uz) => `${r}:${Math.floor(x / CELL)}:${Math.floor(z / CELL)}:${Math.round((Math.atan2(uz, ux) / Math.PI) * 4) & 7}`
  if (start) for (let k = 0; k < start.length; k += 6) seeds.set(start[k + 2] < 0 ? `wide ${k}` : keyOf(start[k + 2], start[k], start[k + 1], start[k + 4], start[k + 5]), { x: start[k], z: start[k + 1], r: start[k + 2], v: start[k + 3], ux: start[k + 4], uz: start[k + 5] })
  const pack = () => { const a = new Float32Array(seeds.size * 6); let k = 0; for (const s of seeds.values()) { a.set([s.x, s.z, s.r, s.v, s.ux, s.uz], k); k += 6 } return a }
  const lines = []
  let best = { score: Infinity, dents: pack(), since: new Set() }
  for (let round = from; round <= rounds; round++) {
    const moves = new Map(), touched = new Set(), state = traps && round >= rounds - traps ? (links(), G.classify().state) : null
    let gray = 0, long = 0, trapped = 0
    const found = [], mark = GRAY.map(() => new Map())
    for (const [di] of [[1], [0]]) for (let a = 0; a < N; a++) {
      let run = -1, sign = 0
      for (let b = 0; b < N - 1; b++) {
        const g = di ? a * N + b : b * N + a, h = di ? g + 1 : g + N, d = top(h) - top(g), sg = !Number.isFinite(d) || Math.abs(d) <= STEEP ? 0 : Math.sign(d)
        if (sg !== 0 && sg === sign) continue
        if (sign !== 0 && run >= 0 && ok(run) && ok(g) && top(g) > G.waterOf(g) && top(run) > G.waterOf(run)) {
          const s = Math.abs(top(g) - top(run)), band = GRAY.findIndex(([lo, hi]) => s >= lo && s < hi), [hi, lo] = top(g) > top(run) ? [g, run] : [run, g]
          const trap = state && s > 1 && s < TO.wall && state[lo * LAYERS] === 3 && state[hi * LAYERS] !== 3
          if (band >= 0) { gray++; mark[band].set(g, 0) }
          if (band >= 0 || trap) found.push([hi, lo, s, band, trap, g])
        }
        sign = sg; run = sg ? g : -1
      }
    }
    const runs = mark.map((M) => runsOf(M, N))
    for (const [hi, lo, s, band, trapHere, g] of found) {
      const rh = plan.owner(xOf(hi), zOf(hi)), rl = plan.owner(xOf(lo), zOf(lo)), pk = Math.min(rh, rl) * NR + Math.max(rh, rl)
      const trap = trapHere && !dropped.has(pk)
      if (!trap && (band < 0 || runs[band].get(g) * RES <= LONG)) continue
      const same = rh === rl, apart = !same && rh >= 0 && rl >= 0 && find(rh) !== find(rl)
      let want
      if (trap) {
        trapped++; want = apart ? TO.wall : TO.climb
      } else {
        long++
        let up = side.get(hi)
        if (up === undefined) side.set(hi, (up = band === 0 ? apart || s >= 1.4 : dropped.has(pk) ? false : s >= 3.2))
        want = band === 0 ? (up ? TO.drop : TO.climb) : up ? TO.wall : TO.drop
      }
      const dv = want - s
      const sides = [[hi, lo, rh, dv / 2], [lo, hi, rl, -dv / 2]].filter(([c, , r]) => !held(r) && !near(xOf(c), zOf(c)))
      for (const [c, o, r, m] of sides) {
        // u: away from the ledge.
        const x = xOf(c), z = zOf(c), ex = x - xOf(o), ez = z - zOf(o), l = Math.hypot(ex, ez), k = keyOf(r, x, z, ex, ez), v = sides.length === 1 ? 2 * m : m
        const M = moves.get(k) ?? moves.set(k, { x: 0, z: 0, ux: 0, uz: 0, r, n: 0, v: 0 }).get(k)
        M.x += x; M.z += z; M.ux += ex / l; M.uz += ez / l; M.n++; M.v += v
      }
    }
    lines.push(`round ${round}: ${gray} crossings in a forbidden band (~${(gray * RES / 1270).toFixed(1)} km), ${long} in long runs${state ? `, ${trapped} ledges out of traps` : ''}${round < rounds ? `, ${moves.size} dents moved` : ''}`)
    if ((state || !traps) && long + trapped <= best.score) best = { score: long + trapped, dents: pack(), since: new Set(), line: lines[lines.length - 1] }
    if (round === rounds || (!moves.size && (state || !traps))) break
    if (!moves.size) { round = rounds - traps - 1; continue }
    for (const [k, o] of moves) {
      const s = seeds.get(k) ?? seeds.set(k, { x: o.x / o.n, z: o.z / o.n, r: o.r, v: 0, ux: o.ux / o.n, uz: o.uz / o.n }).get(k)
      s.v = Math.max(-MOST * (round + 1), Math.min(MOST * (round + 1), s.v + RELAX * o.v / o.n))
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) touched.add(`${Math.floor((s.x + EXT) / BLOCK) + dx}:${Math.floor((s.z + EXT) / BLOCK) + dz}`)
    }
    const dents = pack()
    plan.setDents(dents); save(round + 1, dents)
    for (const t of touched) best.since.add(t)
    const areas = areasOf(touched)
    G.rescan(areas)
    lines[lines.length - 1] += `, ${areas.length} blocks read again`
    console.log(lines[lines.length - 1])
  }
  plan.setDents(best.dents)
  if (best.since.size) G.rescan(areasOf(best.since))
  return { dents: best.dents, lines, kept: best.line }
}

/** Widens the ground, and undoes the dents and the relief on it, wherever it pinches a way of the graph under its 2 m (report.pinches, v16-graph.mjs), until the graph gains no more. graph(): the graph's report on G as it stands; links(): lays everything built on G again. Returns the dents that read best, and a line per round. */
export function heal(plan, G, dents, { graph, links, rounds = 4 }) {
  const score = (R) => R.main - R.shut.length - R.ends.length, lines = [], say = (s) => { lines.push(s); console.log(s) }
  let report = graph(), best = { dents, score: score(report) }, rows = []
  for (let k = 0; k < dents.length; k += 6) rows.push(dents.slice(k, k + 6))
  const since = new Set()
  for (let round = 0; ; round++) {
    say(`heal ${round}: ${report.main} rooms on the graph, ${report.shut.length} borders shut, ${report.ends.length} blocked ends, ${report.pinches.length} floors pinched`)
    if (round === rounds) break
    const spots = []
    for (const p of report.pinches) if (![...spots, ...plan.quiet].some(([x, z]) => Math.hypot(x - p[0], z - p[1]) < 2)) spots.push(p)
    if (!spots.length) break
    rows = [...rows.filter((d) => d[2] < 0 || !spots.some(([x, z]) => Math.hypot(x - d[0], z - d[1]) < HEAL)), ...spots.map(([x, z, y]) => Float32Array.of(x, z, -1, y, 0, 0))]
    const next = new Float32Array(rows.length * 6); rows.forEach((d, k) => next.set(d, k * 6))
    const areas = new Set()
    for (const [x, z] of spots) for (const a of [-1, 1]) for (const b of [-1, 1]) areas.add(`${Math.floor((x + a * 2 * HEAL + EXT) / BLOCK)}:${Math.floor((z + b * 2 * HEAL + EXT) / BLOCK)}`)
    for (const a of areas) since.add(a)
    plan.setDents(next); G.rescan(areasOf(areas)); links(); report = graph()
    if (score(report) > best.score) { best = { dents: next, score: score(report) }; since.clear() }
  }
  if (since.size) { plan.setDents(best.dents); G.rescan(areasOf(since)); links() }
  return { dents: best.dents, lines }
}
