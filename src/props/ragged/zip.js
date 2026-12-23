const cross2 = (pts, a, b, c) => pts[b].clone().sub(pts[a]).cross(pts[c].clone().sub(pts[a])).length()

/** How far across the thinnest way a triangle is, metres. */
export const fat = (pts, a, b, c) => cross2(pts, a, b, c) / Math.max(pts[a].distanceTo(pts[b]), pts[b].distanceTo(pts[c]), pts[c].distanceTo(pts[a]), 1e-6)

/** The chain `ids` with its ends and the `keep` inner points its shape needs most: the one spanning the least area goes first. */
export function thin(pts, ids, keep) {
  const out = [...ids]
  while (out.length > keep + 2) {
    let least = Infinity, at = 0
    for (let i = 1; i < out.length - 1; i++) { const a = cross2(pts, out[i - 1], out[i], out[i + 1]); if (a < least) { least = a; at = i } }
    out.splice(at, 1)
  }
  return out
}

/** Fills between two chains that share both ends: of every way to zip them, the one with the fewest slivers. */
export function zip(pts, spine, hem, face) {
  const m = spine.length - 1, n = hem.length - 1, memo = new Map()
  const from = (i, j) => {
    if (i === m && j === n) return [0, null]
    const key = i * 100 + j; if (memo.has(key)) return memo.get(key)
    let best = [-1e9, null]
    for (const [a, b] of [[i + 1, j], [i, j + 1]]) {
      if (a > m || b > n) continue
      const t = [spine[i], a > i ? spine[a] : hem[b], hem[j]], real = t[0] !== t[1] && t[1] !== t[2] && t[0] !== t[2], w = real ? fat(pts, ...t) : 1
      const score = from(a, b)[0] + Math.min(w, 0.3) - (w < 0.06 ? 1 : 0)
      if (score > best[0]) best = [score, [a, b, real && t]]
    }
    memo.set(key, best); return best
  }
  for (let i = 0, j = 0; i < m || j < n;) { const [a, b, t] = from(i, j)[1]; if (t) face(...t); i = a; j = b }
}
