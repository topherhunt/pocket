// The ground a battle stands on: heights on a half-metre grid, what blocks a body, and how far a creature would have to come to reach a point. Pure, so the simulator and its check share it.
const NONE = -32768

export const CLIMB = 1 // the steepest rise walked up (rise over run); any drop can be gone down
const LATTICE = 2 // the flood steps over every second grid point: 1 m
const STEPS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]

/** `grid`: { x0, z0, n, res }; `cm`: Int16 heights in centimetres, row by row; `trunks`: [{ x, z, r }] nothing passes through. */
export function createGround(grid, cm, trunks = []) {
  const { x0, z0, n, res } = grid
  if (cm.length !== n * n) throw new Error(`ground: ${cm.length} heights for a ${n} x ${n} grid`)
  const blocked = new Uint8Array(n * n)
  for (let i = 0; i < cm.length; i++) if (cm[i] === NONE) blocked[i] = 1
  for (const t of trunks) {
    const r = Math.max(t.r, res * 0.75)
    for (let j = Math.ceil((t.z - r - z0) / res); j <= (t.z + r - z0) / res; j++) for (let i = Math.ceil((t.x - r - x0) / res); i <= (t.x + r - x0) / res; i++)
      if (i >= 0 && j >= 0 && i < n && j < n && Math.hypot(x0 + i * res - t.x, z0 + j * res - t.z) <= r) blocked[j * n + i] = 1
  }
  const span = (n - 1) * res
  const inside = (x, z, margin = 0) => x >= x0 + margin && z >= z0 + margin && x <= x0 + span - margin && z <= z0 + span - margin

  function heightAt(x, z) {
    const u = Math.min(n - 1.001, Math.max(0, (x - x0) / res)), v = Math.min(n - 1.001, Math.max(0, (z - z0) / res)), i = Math.floor(u), j = Math.floor(v), a = j * n + i, fu = u - i, fv = v - j
    return ((cm[a] * (1 - fu) + cm[a + 1] * fu) * (1 - fv) + (cm[a + n] * (1 - fu) + cm[a + n + 1] * fu) * fv) / 100
  }
  const cell = (x, z) => Math.round((z - z0) / res) * n + Math.round((x - x0) / res)
  const free = (x, z) => inside(x, z) && blocked[cell(x, z)] === 0
  /** Whether a body may step from a to b: nothing in the way, and no rise steeper than CLIMB. */
  const steps = (ax, az, bx, bz) => free(bx, bz) && heightAt(bx, bz) - heightAt(ax, az) <= CLIMB * Math.hypot(bx - ax, bz - az) + 0.02

  /**
   * The metres a creature anywhere would walk to reach (x, z), out to `most`: one flood outward from the point, taking each step backwards, so it runs up what a creature would come down.
   * Returns { at(x, z): metres or Infinity, next(x, z): the point to walk to from there, or null }.
   */
  function reach(x, z, most) {
    const m = Math.floor((n - 1) / LATTICE) + 1, size = res * LATTICE, dist = new Float32Array(m * m).fill(Infinity), to = new Int32Array(m * m).fill(-1)
    const node = (px, pz) => { const i = Math.round((px - x0) / size), j = Math.round((pz - z0) / size); return i < 0 || j < 0 || i >= m || j >= m ? -1 : j * m + i }
    const grid = (k) => Math.floor(k / m) * LATTICE * n + (k % m) * LATTICE
    // Buckets a quarter of a step wide stand in for a sorted queue.
    const wide = size / 4, buckets = Array.from({ length: Math.ceil(most / wide) + 2 }, () => [])
    const start = node(x, z)
    if (start < 0) throw new Error(`reach: ${x}, ${z} is off the ground`)
    dist[start] = 0
    buckets[0].push(start)
    for (let b = 0; b < buckets.length; b++) for (let q = 0; q < buckets[b].length; q++) {
      const k = buckets[b][q], d = dist[k]
      if (Math.floor(d / wide) !== b) continue // reached shorter since
      const i = k % m, j = (k - i) / m, here = cm[grid(k)]
      for (const [a, c] of STEPS) {
        const u = i + a, v = j + c
        if (u < 0 || v < 0 || u >= m || v >= m) continue
        const o = v * m + u, g = grid(o), run = size * (a && c ? Math.SQRT2 : 1)
        if (blocked[g] || here - cm[g] > CLIMB * run * 100) continue // the creature comes from o to k
        const next = d + run
        if (next > most || next >= dist[o] - 1e-4) continue
        dist[o] = next
        to[o] = k
        buckets[Math.floor(next / wide)].push(o)
      }
    }
    return {
      at: (px, pz) => { const k = node(px, pz); return k < 0 ? Infinity : dist[k] },
      next(px, pz) {
        let k = node(px, pz)
        if (k < 0 || dist[k] === Infinity || to[k] < 0) return null
        k = to[k]
        return { x: x0 + (k % m) * size, z: z0 + Math.floor(k / m) * size }
      },
    }
  }

  return { grid, inside, heightAt, free, steps, reach }
}

/** A creature's own length at which the ring stops being the small one, and the length that fills the large one (m). */
const SMALL_M = 1.6, LARGE_M = 3.2
const RING_M = [5, 10] // radius
const HUG = 3 // how far apart two small creatures face off (m)

export const ringRadius = (sizeA, sizeB) => RING_M[0] + (RING_M[1] - RING_M[0]) * Math.min(1, Math.max(0, (Math.max(sizeA, sizeB) - SMALL_M) / (LARGE_M - SMALL_M)))
export const apart = (sizeA, sizeB) => HUG + Math.max(0, 0.9 * (sizeA + sizeB) / 2 - 0.4)

/** Where the two creatures stand in `arena`: the opponent past its middle, hers nearer the player and to the right, out of the way of both the panel and the view. */
export function marks({ x, z, r, axis }, sizeOwn, sizeFoe) {
  const gap = apart(sizeOwn, sizeFoe), at = (along, right) => ({ x: x + axis.x * along - axis.z * right, z: z + axis.z * along + axis.x * right })
  return { own: at(-0.22 * gap, 0.2 * r), foe: at(0.6 * gap, 0) }
}

/**
 * Where the battle is laid out: { x, z, r, y, axis, own, foe, clear }. The ring is round the point (x, z); `own` and `foe` are the creatures' marks, on the axis from the player through the middle, hers a little to its right.
 * It looks first along `toward` (the unit way to the opponent) with the player well inside, and turns or moves off only for clearer ground.
 */
export function layOut(ground, player, toward, sizeOwn, sizeFoe) {
  const r = ringRadius(sizeOwn, sizeFoe), base = Math.atan2(toward.z, toward.x)
  let best = null
  for (const back of [0.7, 0.6, 0.8, 0.4, 1.3, 1.8, 2.4]) for (let k = 0; k < 24; k++) {
    const turn = (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 12), a = base + turn, ax = Math.cos(a), az = Math.sin(a), x = player.x + ax * back * r, z = player.z + az * back * r
    if (!ground.inside(x, z, r + 1)) continue
    const { own, foe } = marks({ x, z, r, axis: { x: ax, z: az } }, sizeOwn, sizeFoe), y = ground.heightAt(x, z)
    let ok = 0, all = 0
    for (let ring = 1; ring <= 5; ring++) for (let s = 0; s < 6 * ring; s++) {
      const b = (s / (6 * ring)) * 2 * Math.PI, px = x + Math.cos(b) * r * ring / 5, pz = z + Math.sin(b) * r * ring / 5
      all++
      if (ground.free(px, pz) && Math.abs(ground.heightAt(px, pz) - y) < 0.35 * r * ring / 5 + 0.3) ok++
    }
    for (const [m, size] of [[own, sizeOwn], [foe, sizeFoe]]) for (let s = 0; s < 8; s++) {
      all += 2
      if (ground.free(m.x + Math.cos(s * Math.PI / 4) * size * 0.6, m.z + Math.sin(s * Math.PI / 4) * size * 0.6)) ok += 2
    }
    const clear = ok / all, score = clear - 0.06 * Math.abs(turn) / Math.PI - 0.1 * Math.max(0, back - 1)
    if (!best || score > best.score) best = { score, clear, x, z, y, r, axis: { x: ax, z: az }, own, foe }
  }
  if (!best) throw new Error(`layOut: no room for a ring of ${r} m near ${player.x}, ${player.z}`)
  return best
}
