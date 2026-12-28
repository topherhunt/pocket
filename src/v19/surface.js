// Where v19's inland water meets the sea, and where it lies over a point (design/pocket/26-terrain-v19.md, "Drawing the water").
import THREE from '../three-instance.js'

const OUT = 20000, RIM = 12 // the sea's half width (m), and that of the square cut round an opening past the opening itself, which keeps long thin triangles out of the rest of the sea
const STILL = ['lake', 'swamp'], DEEPEST = 5.2 // the kinds of standing water, and how deep (m) it gets at most
const CELL = 16, SHEETS = ['fall', 'lip'] // the lookup's cell (m), and the kinds of water nobody can be under

/** The outline [x, z] of the last reach of a river that runs into the sea, as far as it lies above the sea's level; null for a river that ends inland. pos: its triangles, x, y, z by vertex. */
export function mouth(pos) {
  const at = new Map(), of = new Map(), tris = []
  let low = null
  for (let t = 0; t < pos.length; t += 9) {
    const keys = [t, t + 3, t + 6].map((i) => { const k = `${pos[i].toFixed(3)},${pos[i + 1].toFixed(3)},${pos[i + 2].toFixed(3)}`; if (!at.has(k)) { at.set(k, [pos[i], pos[i + 1], pos[i + 2]]); of.set(k, []) } if (!low || pos[i + 1] < at.get(low)[1]) low = k; return k })
    if (new Set(keys).size === 3) for (const k of keys) of.get(k).push(tris.length)
    tris.push(keys)
  }
  if (!low || at.get(low)[1] >= 0) return null
  // The reach is what hangs together with its lowest point; falls part it from the next one up.
  const reach = new Set(of.get(low))
  for (const t of reach) for (const k of tris[t]) for (const o of of.get(k)) reach.add(o)
  // Each triangle cut at the sea's level, the points on a shared edge the same for both.
  const place = new Map(), put = ([x, z]) => { const k = `${x.toFixed(3)},${z.toFixed(3)}`; if (!place.has(k)) place.set(k, [x, z]); return k }
  const cross = (k, l) => { const [a, b] = k < l ? [at.get(k), at.get(l)] : [at.get(l), at.get(k)], t = a[1] / (a[1] - b[1]); return [a[0] + (b[0] - a[0]) * t, a[2] + (b[2] - a[2]) * t] }
  const edges = new Map(), next = new Map()
  for (const t of reach) {
    const cut = tris[t].flatMap((k, e) => { const l = tris[t][(e + 1) % 3], a = at.get(k), up = a[1] > 0; return [...(up ? [put([a[0], a[2]])] : []), ...(up !== at.get(l)[1] > 0 ? [put(cross(k, l))] : [])] }).filter((k, i, c) => k !== c[(i + 1) % c.length])
    // An edge two triangles share runs once each way, and is no part of the outline.
    if (cut.length > 2) cut.forEach((a, e) => { const b = cut[(e + 1) % cut.length]; if (!edges.delete(`${b}|${a}`)) edges.set(`${a}|${b}`, [a, b]) })
  }
  for (const [a, b] of edges.values()) { if (next.has(a)) throw new Error(`surface.js: a river's outline forks at ${a}`); next.set(a, b) }
  const loop = [], [first] = next.keys()
  for (let k = first; k !== first || !loop.length; k = next.get(k)) { if (k === undefined) throw new Error(`surface.js: a river's outline is open near ${first}`); loop.push(place.get(k)) }
  if (loop.length !== next.size) throw new Error(`surface.js: a river's outline is in pieces near ${first}`)
  return loop
}

/** Hulls [x, z] round the standing water whose bed may lie under the sea's level: sheets of one level that touch make one. Between a sheet and its hull there is only rock at that level (scripts/check-v19-surface.mjs). */
export function basins(runs) {
  const boxes = []
  for (const { kind, pos } of runs) if (STILL.includes(kind)) for (let t = 0; t < pos.length; t += 9) if (pos[t + 1] < DEEPEST) {
    let own = { y: pos[t + 1], x0: Infinity, z0: Infinity, x1: -Infinity, z1: -Infinity, at: [] }
    const grow = (b) => { own.x0 = Math.min(own.x0, b.x0); own.z0 = Math.min(own.z0, b.z0); own.x1 = Math.max(own.x1, b.x1); own.z1 = Math.max(own.z1, b.z1); own.at.push(...b.at) }
    for (let i = t; i < t + 9; i += 3) grow({ x0: pos[i], z0: pos[i + 2], x1: pos[i], z1: pos[i + 2], at: [[pos[i], pos[i + 2]]] })
    for (let i = 0; i < boxes.length;) { const b = boxes[i]; if (Math.abs(b.y - own.y) < 0.01 && b.x0 <= own.x1 && own.x0 <= b.x1 && b.z0 <= own.z1 && own.z0 <= b.z1) { boxes.splice(i, 1); grow(b); i = 0 } else i++ }
    boxes.push(own)
  }
  const half = (l) => { const h = []; for (const p of l) { while (h.length > 1 && (h.at(-1)[0] - h.at(-2)[0]) * (p[1] - h.at(-2)[1]) - (h.at(-1)[1] - h.at(-2)[1]) * (p[0] - h.at(-2)[0]) <= 0) h.pop(); h.push(p) } return h.slice(0, -1) }
  return boxes.map(({ at }) => { const l = at.sort((a, b) => a[0] - b[0] || a[1] - b[1]); return [...half(l), ...half([...l].reverse())] })
}

/** The sea at y 0, open wherever a river's own surface lies over it, so that the two meet along one line, and under every lake and swamp deep enough to show it. runs: the inland water, { kind, pos }. */
export function seaGeometry(runs) {
  const holes = runs.filter((r) => r.kind === 'river').map((r) => mouth(r.pos)).filter(Boolean).concat(basins(runs)), pos = [], idx = []
  const square = (x0, z0, x1, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]
  const lay = (outer, inner) => {
    const v2 = (l) => l.map(([x, z]) => new THREE.Vector2(x, z)), o = v2(outer), h = inner.map(v2), all = [...o, ...h.flat()], base = pos.length / 3
    for (const { x, y } of all) pos.push(x, 0, y)
    for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(o, h)) { const A = all[a], B = all[b], C = all[c], up = (B.y - A.y) * (C.x - A.x) - (B.x - A.x) * (C.y - A.y) > 0; idx.push(base + a, base + (up ? b : c), base + (up ? c : b)) }
  }
  // Openings whose squares would cross share one.
  const plots = []
  for (const h of holes) {
    const x = h.map((p) => p[0]), z = h.map((p) => p[1])
    let own = { box: [Math.min(...x) - RIM, Math.min(...z) - RIM, Math.max(...x) + RIM, Math.max(...z) + RIM], in: [h] }
    for (let i = 0; i < plots.length;) {
      const { box: b, in: more } = plots[i], a = own.box
      if (a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3]) { own = { box: [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])], in: [...own.in, ...more] }; plots.splice(i, 1); i = 0 } else i++
    }
    plots.push(own)
  }
  lay(square(-OUT, -OUT, OUT, OUT), plots.map((p) => square(...p.box)))
  for (const p of plots) lay(square(...p.box), p.in)
  return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)).setIndex(idx)
}

/** runs: water, { kind, pos }. -> over(x, y, z): the level of the lowest of it above that point, falls aside, or NaN. */
export function makeOver(runs) {
  const cells = new Map(), key = (i, j) => i * 65536 + j, cell = (v) => Math.floor(v / CELL)
  for (const { kind, pos } of runs) if (!SHEETS.includes(kind)) for (let t = 0; t < pos.length; t += 9) {
    const c = pos.subarray(t, t + 9), [ax, , az, bx, , bz, cx, , cz] = c
    if ((bz - cz) * (ax - cx) + (cx - bx) * (az - cz) === 0) continue
    for (let i = cell(Math.min(ax, bx, cx)); i <= cell(Math.max(ax, bx, cx)); i++) for (let j = cell(Math.min(az, bz, cz)); j <= cell(Math.max(az, bz, cz)); j++) { const k = key(i, j); if (!cells.has(k)) cells.set(k, []); cells.get(k).push(c) }
  }
  return (x, y, z) => {
    let best = NaN
    for (const [ax, ay, az, bx, by, bz, cx, cy, cz] of cells.get(key(cell(x), cell(z))) ?? []) {
      const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz), u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d, v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d, w = 1 - u - v
      const level = u * ay + v * by + w * cy
      if (u >= 0 && v >= 0 && w >= 0 && level > y && !(level >= best)) best = level
    }
    return best
  }
}
