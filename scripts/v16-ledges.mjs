// The ledge post-pass (00-requirements.md, v16 reviewed): a ledge between standable floors in a forbidden band, as the walk gate measures it on the ground as built, is moved out of it by dents (plan.setDents) that raise or lower the floor of the room on each side, half each; the ground is read again where they fell and the pass goes round until nothing is left to move. Which way a ledge goes is the graph's: within a room or across an open border down to a climb, between rooms the graph holds apart up to a drop, a planned drop's ledge into its band, and otherwise the nearer side. Its last `traps` rounds also go round the traps, ground a walker drops into and cannot leave, as the walk gate classes it with everything built in place: any ledge out of one that is no planned drop goes down to a climb where the graph joins its rooms, and up to a wall where it holds them apart. Nothing moves within REACH of anything built, nor a swamp's floor under its water.
import { LAYERS, EXT } from './v16-ground.mjs'
import { SWAMP } from '../src/v16/world.js'

const STEEP = 0.5, GRAY = [[1, 1.8], [2.5, 4]], CELL = 2, BLOCK = 64, REACH = 4, MOST = 1.2, RELAX = 1
const TO = { climb: 0.7, drop: 2.15, wall: 4.4 }

/** Moves the plan's floors until the ground G shows no ledge in a forbidden band and no way into a trap, rescanning G as it goes. start: dents to begin from (plan.setDents); links(): lays everything built on G again (a rescan clears it). Returns the dents as a Float32Array and a line per round. */
export function legalize(plan, G, { start = null, rounds = 8, traps = 2, links } = {}) {
  const { N, H, FLAG, RES } = G, R = plan.rooms, NR = R.n, top = (g) => H[g * LAYERS], ok = (g) => FLAG[g * LAYERS] === 1
  const xOf = (g) => (g % N) * RES - EXT, zOf = (g) => Math.floor(g / N) * RES - EXT
  const pairOf = new Map(plan.pairs.map((p) => [Math.min(p.a, p.b) * NR + Math.max(p.a, p.b), p])), dropped = new Set(plan.drops.map((d) => Math.min(d.a, d.b) * NR + Math.max(d.a, d.b)))
  const uf = Int32Array.from({ length: NR }, (_, r) => r), find = (r) => { while (uf[r] !== r) r = uf[r] = uf[uf[r]]; return r }
  for (const p of plan.pairs) if (p.open) uf[find(p.a)] = find(p.b)
  for (const b of [...plan.bridges, ...plan.arches]) uf[find(b.ra)] = find(b.rb)
  for (const t of plan.tunnels) uf[find(t.a)] = find(t.b)
  const near = (x, z) => plan.boxes.some((B) => { const dx = x - B.cx, dz = z - B.cz; return Math.abs(dx * B.ux + dz * B.uz) < B.hl + REACH && Math.abs(dx * B.uz - dz * B.ux) < B.hw + REACH })
  const held = (r) => r < 0 || (R.biome[r] === SWAMP && R.water[r])
  const seeds = new Map(), side = new Map()
  // A seed is one room's move on one side of the ledges through a CELL square: keyed by room, square and the side it faces (of 8).
  const keyOf = (r, x, z, ux, uz) => `${r}:${Math.floor(x / CELL)}:${Math.floor(z / CELL)}:${Math.round((Math.atan2(uz, ux) / Math.PI) * 4) & 7}`
  if (start) for (let k = 0; k < start.length; k += 6) seeds.set(keyOf(start[k + 2], start[k], start[k + 1], start[k + 4], start[k + 5]), { x: start[k], z: start[k + 1], r: start[k + 2], v: start[k + 3], ux: start[k + 4], uz: start[k + 5] })
  const pack = () => { const a = new Float32Array(seeds.size * 6); let k = 0; for (const s of seeds.values()) { a.set([s.x, s.z, s.r, s.v, s.ux, s.uz], k); k += 6 } return a }
  const lines = []
  for (let round = 0; round <= rounds; round++) {
    const moves = new Map(), touched = new Set(), state = traps && round >= rounds - traps ? (links(), G.classify().state) : null
    let gray = 0, trapped = 0
    for (const [di] of [[1], [0]]) for (let a = 0; a < N; a++) {
      let run = -1, sign = 0
      for (let b = 0; b < N - 1; b++) {
        const g = di ? a * N + b : b * N + a, h = di ? g + 1 : g + N, d = top(h) - top(g), sg = !Number.isFinite(d) || Math.abs(d) <= STEEP ? 0 : Math.sign(d)
        if (sg !== 0 && sg === sign) continue
        if (sign !== 0 && run >= 0 && ok(run) && ok(g) && top(g) > G.waterOf(g) && top(run) > G.waterOf(run)) {
          const s = Math.abs(top(g) - top(run)), band = GRAY.findIndex(([lo, hi]) => s >= lo && s < hi), [hi, lo] = top(g) > top(run) ? [g, run] : [run, g]
          let trap = state && s > 1 && s < TO.wall && state[lo * LAYERS] === 3 && state[hi * LAYERS] !== 3
          if (band >= 0 || trap) {
            const rh = plan.owner(xOf(hi), zOf(hi)), rl = plan.owner(xOf(lo), zOf(lo)), pk = Math.min(rh, rl) * NR + Math.max(rh, rl)
            trap &&= !dropped.has(pk)
            const same = rh === rl, p = pairOf.get(pk), joined = same || (p && p.open), apart = !same && rh >= 0 && rl >= 0 && find(rh) !== find(rl)
            let want
            if (trap) {
              trapped++; want = apart ? TO.wall : TO.climb
            } else {
              gray++
              let up = side.get(hi)
              if (up === undefined) side.set(hi, (up = band === 0 ? (joined ? false : apart ? true : s >= 1.4) : dropped.has(pk) ? false : s >= 3.2))
              want = band === 0 ? (up ? TO.drop : TO.climb) : up ? TO.wall : TO.drop
            }
            const dv = want - s
            const ends = [[hi, lo, rh, dv / 2], [lo, hi, rl, -dv / 2]].filter(([c, , r]) => !held(r) && !near(xOf(c), zOf(c)))
            for (const [c, o, r, m] of ends) {
              // u: away from the ledge.
              const x = xOf(c), z = zOf(c), ex = x - xOf(o), ez = z - zOf(o), l = Math.hypot(ex, ez), k = keyOf(r, x, z, ex, ez), v = ends.length === 1 ? 2 * m : m
              const M = moves.get(k) ?? moves.set(k, { x: 0, z: 0, ux: 0, uz: 0, r, n: 0, v: 0 }).get(k)
              M.x += x; M.z += z; M.ux += ex / l; M.uz += ez / l; M.n++; M.v += v
            }
          }
        }
        sign = sg; run = sg ? g : -1
      }
    }
    lines.push(`round ${round}: ${gray} crossings in a forbidden band (~${(gray * RES / 1270).toFixed(1)} km)${state ? `, ${trapped} ledges out of traps` : ''}${round < rounds ? `, ${moves.size} dents moved` : ''}`)
    if (round === rounds || !moves.size) break
    for (const [k, o] of moves) {
      const s = seeds.get(k) ?? seeds.set(k, { x: o.x / o.n, z: o.z / o.n, r: o.r, v: 0, ux: o.ux / o.n, uz: o.uz / o.n }).get(k)
      s.v = Math.max(-MOST * (round + 1), Math.min(MOST * (round + 1), s.v + RELAX * o.v / o.n))
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) touched.add(`${Math.floor((s.x + EXT) / BLOCK) + dx}:${Math.floor((s.z + EXT) / BLOCK) + dz}`)
    }
    plan.setDents(pack())
    const areas = [...touched].map((t) => t.split(':').map(Number)).filter(([i, j]) => i >= 0 && j >= 0 && i < (2 * EXT) / BLOCK && j < (2 * EXT) / BLOCK).map(([i, j]) => [i * BLOCK - EXT, j * BLOCK - EXT, (i + 1) * BLOCK - EXT, (j + 1) * BLOCK - EXT])
    G.rescan(areas)
    lines[lines.length - 1] += `, ${areas.length} blocks read again`
    console.log(lines[lines.length - 1])
  }
  return { dents: pack(), lines }
}
