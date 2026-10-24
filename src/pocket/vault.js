// The Vault's siting (design/pocket/systems/corruption.md, Vault): the highest flat, dry, goo-free bench she can walk to, clear of every other settlement. Pure and three-free; the caller passes the island's queries.

export const VAULT = {
  cell: 16, // walk-reachability grid, metres
  slope: 1.0, // steepest rise over run between neighbouring cells she can climb
  ringM: 16, // the bench is the disc this far round the centre
  spreadM: 5, // most the ground may vary over the bench
  clearM: 70, // least distance to any other settlement
}

/**
 * `q` is `{ half, spawn:{x,z}, heightAt(x,z), land(x,z) (dry ground), goo(x,z) (inside a zone), avoid:[{x,z}] }`.
 * Returns `{ x, z, y, spread }`; throws when no bench qualifies.
 */
export function siteVault(q) {
  const V = VAULT
  const n = Math.floor((2 * q.half) / V.cell)
  const at = (i) => -q.half + (i + 0.5) * V.cell
  const idx = (x) => Math.floor((x + q.half) / V.cell)
  const H = new Float32Array(n * n)
  const ok = new Uint8Array(n * n)
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = at(i), z = at(j)
    if (q.land(x, z)) { H[j * n + i] = q.heightAt(x, z); ok[j * n + i] = 1 }
  }
  const start = idx(q.spawn.z) * n + idx(q.spawn.x)
  if (!ok[start]) throw new Error('vault: the spawn is not dry ground')
  const seen = new Uint8Array(n * n)
  const stack = [start]
  seen[start] = 1
  const order = []
  while (stack.length) {
    const k = stack.pop()
    order.push(k)
    const i = k % n, j = (k / n) | 0
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const a = i + di, b = j + dj
      if (a < 0 || b < 0 || a >= n || b >= n) continue
      const k2 = b * n + a
      if (seen[k2] || !ok[k2] || Math.abs(H[k2] - H[k]) / V.cell > V.slope) continue
      seen[k2] = 1
      stack.push(k2)
    }
  }
  order.sort((p, r) => H[r] - H[p])
  for (const k of order) {
    const x = at(k % n), z = at((k / n) | 0)
    if (q.avoid.some((o) => Math.hypot(o.x - x, o.z - z) < V.clearM)) continue
    const hs = [H[k]]
    let good = !q.goo(x, z)
    for (let r = 0; r < 8 && good; r++) {
      const a = x + Math.cos((r * Math.PI) / 4) * V.ringM, b = z + Math.sin((r * Math.PI) / 4) * V.ringM
      if (!q.land(a, b) || q.goo(a, b)) good = false
      else hs.push(q.heightAt(a, b))
    }
    if (!good) continue
    const spread = Math.max(...hs) - Math.min(...hs)
    if (spread <= V.spreadM) return { x, z, y: H[k], spread }
  }
  throw new Error('vault: no reachable flat dry goo-free bench')
}
