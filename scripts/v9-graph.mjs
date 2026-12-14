// The pathability graph a v9 bake carries for the viewer's overlay (graph.bin): each walked room's centre, the way from room to room, and the sector boundaries.
import { HALF, SWAMP } from '../src/v9/world.js'
import { makeColumn } from '../src/v9/plan.js'

const STEP = 3 // metres between the points of a way as drawn
const LIFT = 0.6 // how far (m) over the floor a way is drawn

/** Float32Array: [rooms, way segments, boundary segments], then x, y, z, gx, gz per room, then x0, y0, z0, x1, y1, z1 per segment. built: every bridge, arch, tunnel and ladder as drawn ({ a, b }, each [x, y, z]). */
export function graphOf(plan, built) {
  const { n: GN, res: CR, lab, roomOf } = plan.raster, R = plan.rooms, NS = roomOf.length, C = makeColumn()
  const walked = (r) => r >= 0 && !R.peak[r]
  // Each cell's middle and the cells of its own room it touches, read off the raster.
  const cn = new Float64Array(NS), cx = new Float64Array(NS), cz = new Float64Array(NS), adj = Array.from({ length: NS }, () => new Set())
  for (let j = 0; j < GN; j++) for (let i = 0; i < GN; i++) {
    const s = lab[j * GN + i]
    if (s < 0) continue
    cn[s]++; cx[s] += -HALF + (i + 0.5) * CR; cz[s] += -HALF + (j + 0.5) * CR
    for (const t of [i + 1 < GN ? lab[j * GN + i + 1] : -1, j + 1 < GN ? lab[(j + 1) * GN + i] : -1]) if (t >= 0 && t !== s && roomOf[t] === roomOf[s]) { adj[s].add(t); adj[t].add(s) }
  }
  // A room's centre is the middle of its cell nearest the middle of the room, so it lies in the room; toward leads every other cell to it through the room.
  const mx = new Float64Array(R.n), mz = new Float64Array(R.n), mn = new Float64Array(R.n), centre = new Int32Array(R.n).fill(-1), toward = new Int32Array(NS).fill(-1)
  for (let s = 0; s < NS; s++) { const r = roomOf[s]; if (!cn[s]) continue; cx[s] /= cn[s]; cz[s] /= cn[s]; if (r >= 0) { mx[r] += cx[s] * cn[s]; mz[r] += cz[s] * cn[s]; mn[r] += cn[s] } }
  const off = (s) => { const r = roomOf[s]; return Math.hypot(cx[s] - mx[r] / mn[r], cz[s] - mz[r] / mn[r]) }
  for (let s = 0; s < NS; s++) { const r = roomOf[s]; if (r >= 0 && cn[s] && (centre[r] < 0 || off(s) < off(centre[r]))) centre[r] = s }
  for (let r = 0; r < R.n; r++) {
    if (centre[r] < 0) continue
    const todo = [centre[r]]
    toward[centre[r]] = centre[r]
    for (let q = 0; q < todo.length; q++) for (const t of adj[todo[q]]) if (toward[t] < 0) { toward[t] = todo[q]; todo.push(t) }
  }
  /** The cells from s to its room's centre. */
  const home = (s) => { const out = [[cx[s], cz[s]]]; while (toward[s] >= 0 && toward[s] !== s) { s = toward[s]; out.push([cx[s], cz[s]]) } const c = centre[roomOf[s]]; if (s !== c) out.push([cx[c], cz[c]]); return out }
  /** The cell of a walked room at (x, z) or beside it; -1 with none. */
  const cellAt = (x, z) => {
    const i = Math.floor((x + HALF) / CR), j = Math.floor((z + HALF) / CR)
    for (const [di, dj] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) { const s = i + di >= 0 && i + di < GN && j + dj >= 0 && j + dj < GN ? lab[(j + dj) * GN + i + di] : -1; if (s >= 0 && walked(roomOf[s])) return s }
    return -1
  }
  const height = (x, z) => { plan.column(x, z, C); const r = C.r[0]; return (r >= 0 && R.biome[r] === SWAMP ? Math.max(C.f[0], R.water[r]) : C.f[0]) + LIFT }

  const ways = [], rooms = []
  /** Draw a way along the ground through pts ([x, z] each), its corners cut. */
  const ground = (pts) => {
    let p = pts
    if (p.length > 2) { p = [pts[0]]; for (let q = 1; q < pts.length; q++) { const a = pts[q - 1], b = pts[q]; p.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]) } p.push(pts[pts.length - 1]) }
    let last = null
    for (let q = 1; q < p.length; q++) {
      const a = p[q - 1], b = p[q], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / STEP))
      for (let k = q === 1 ? 0 : 1; k <= n; k++) { const x = a[0] + ((b[0] - a[0]) * k) / n, z = a[1] + ((b[1] - a[1]) * k) / n, at = [x, height(x, z), z]; if (last) ways.push(...last, ...at); last = at }
    }
  }
  for (let r = 0; r < R.n; r++) if (walked(r) && centre[r] >= 0) { const s = centre[r]; rooms.push(cx[s], height(cx[s], cz[s]) - LIFT, cz[s], R.gx[r], R.gz[r]) }
  // A border walked across: through its gate (or its ford), from centre to centre.
  for (const p of plan.pairs) {
    if (!p.open || (p.via === 'water' ? !p.ford : p.via === 'ladder')) continue
    const i = p.at, a = p.ca[i], b = p.cb[i]
    ground([...home(a).reverse(), p.ford ? [p.ford[0], p.ford[1]] : [p.s[i * 2], p.s[i * 2 + 1]], ...home(b)])
  }
  // Something built: its own line, and the ground from each end to that end's room.
  for (const { a, b } of built) {
    ways.push(a[0], a[1] + LIFT, a[2], b[0], b[1] + LIFT, b[2])
    for (const e of [a, b]) { const s = cellAt(e[0], e[2]); if (s >= 0) ground([[e[0], e[2]], ...home(s)]) }
  }

  // Sector boundaries: across each atlas corner where sectors meet on land, from the middle of one edge between two of them to the next.
  const { n: AN, res: AR, sector } = plan.world.atlas, bounds = []
  const sec = (i, j) => (i < 0 || j < 0 || i >= AN || j >= AN ? -1 : sector[j * AN + i])
  const split = (a, b) => a >= 0 && b >= 0 && a !== b
  for (let j = 1; j < AN; j++) for (let i = 1; i < AN; i++) {
    const x = -HALF + i * AR, z = -HALF + j * AR, nw = sec(i - 1, j - 1), ne = sec(i, j - 1), sw = sec(i - 1, j), se = sec(i, j), mids = []
    if (split(nw, ne)) mids.push([x, z - AR / 2])
    if (split(sw, se)) mids.push([x, z + AR / 2])
    if (split(nw, sw)) mids.push([x - AR / 2, z])
    if (split(ne, se)) mids.push([x + AR / 2, z])
    const ends = mids.length === 2 ? [mids] : mids.map((m) => [m, [x, z]])
    for (const [p, q] of ends) bounds.push(p[0], height(p[0], p[1]), p[1], q[0], height(q[0], q[1]), q[1])
  }
  const out = new Float32Array(3 + rooms.length + ways.length + bounds.length)
  out.set([rooms.length / 5, ways.length / 6, bounds.length / 6]); out.set(rooms, 3); out.set(ways, 3 + rooms.length); out.set(bounds, 3 + rooms.length + ways.length)
  return out
}
