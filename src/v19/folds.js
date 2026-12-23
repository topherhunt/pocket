// Folds: where simplifying a mesh turns a face over onto its neighbour. From afar one is a dark sliver, and underfoot a thin sheet.
const PLEAT = -0.2 // two faces over one edge turned this far against each other (the cosine) are a fold
/** The unit normal of (a, b, c) into out at o; false where it has no area. */
function face(P, a, b, c, out, o) {
  a *= 3; b *= 3; c *= 3
  const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.hypot(x, y, z) || 1
  out[o] = x / l; out[o + 1] = y / l; out[o + 2] = z / l
  return l > 1e-6
}
/** The mesh with its folds drawn in: a corner of each goes to the neighbour that leaves the fewest, if the surface stays within `err` of it. Corners in `fixed` and on an open edge stay, and so do creases between two corners in `own`. Gives { idx, left: the corners of the faces still folded }. */
export function unfold(P, I, err, fixed, own) {
  I = Uint32Array.from(I)
  const n = P.length / 3, T = I.length / 3, N = new Float32Array(T * 3), dead = new Uint8Array(T), at = Array.from({ length: n }, () => [])
  for (let t = 0; t < T; t++) { face(P, I[t * 3], I[t * 3 + 1], I[t * 3 + 2], N, t * 3); for (let q = 0; q < 3; q++) at[I[t * 3 + q]].push(t) }
  const has = (t, v) => I[t * 3] === v || I[t * 3 + 1] === v || I[t * 3 + 2] === v, dot = (t, u) => N[t * 3] * N[u * 3] + N[t * 3 + 1] * N[u * 3 + 1] + N[t * 3 + 2] * N[u * 3 + 2]
  const over = (a, b, t) => { let u = -1; for (const f of at[a]) if (f !== t && has(f, b)) { if (u >= 0) return -2; u = f } return u } // the one other face over edge a-b, or < 0
  const ring = (v) => { const s = new Set(); for (const t of at[v]) for (let q = 0; q < 3; q++) if (I[t * 3 + q] !== v) s.add(I[t * 3 + q]); return s }
  const M = new Float32Array(3), mine = (a, b) => own[a] && own[b]
  /** How many folds are left round v once it goes to u, and how far v is then from the surface; null where it can't go. */
  const tried = (v, u, R) => {
    let both = 0
    for (const w of ring(u)) if (R.has(w)) both++
    if (both !== 2) return null
    const made = []
    let folds = 0, far = Infinity
    for (const t of at[v]) {
      if (has(t, u)) continue
      const c = [I[t * 3], I[t * 3 + 1], I[t * 3 + 2]].map((w) => (w === v ? u : w))
      if (!face(P, ...c, M, 0)) return null
      made.push({ t, c, N: [M[0], M[1], M[2]] })
      far = Math.min(far, gap(P, v, c))
    }
    if (far > err) return null
    for (const f of made) for (let q = 0; q < 3; q++) {
      const a = f.c[q], b = f.c[(q + 1) % 3], g = made.find((g) => g !== f && g.c.includes(a) && g.c.includes(b))
      let m = g?.N, half = g ? 0.5 : 1
      if (!g) { let o = -1; for (const t of at[a]) if (has(t, b) && !has(t, v)) o = t; if (o < 0) continue; m = [N[o * 3], N[o * 3 + 1], N[o * 3 + 2]] }
      if (!mine(a, b) && f.N[0] * m[0] + f.N[1] * m[1] + f.N[2] * m[2] < PLEAT) folds += half
    }
    return { folds, far, made }
  }
  const now = (v) => { const E = new Set(); let k = 0; for (const t of at[v]) for (let q = 0; q < 3; q++) { const a = I[t * 3 + q], b = I[t * 3 + (q + 1) % 3], o = over(a, b, t); if (o >= 0 && !E.has(a < b ? a * n + b : b * n + a)) { E.add(a < b ? a * n + b : b * n + a); if (!mine(a, b) && dot(t, o) < PLEAT) k++ } } return k }
  const free = (v) => !fixed[v] && at[v].every((t) => [0, 1, 2].every((q) => { const a = I[t * 3 + q], b = I[t * 3 + (q + 1) % 3]; return (a !== v && b !== v) || over(a, b, t) >= 0 }))
  for (let pass = 0, done = 1; done && pass < 8; pass++) {
    done = 0
    for (let t = 0; t < T; t++) for (let q = 0; q < 3 && !dead[t]; q++) {
      const a = I[t * 3 + q], b = I[t * 3 + (q + 1) % 3], o = over(a, b, t)
      if (o < 0 || dot(t, o) >= PLEAT || mine(a, b)) continue
      let best = null
      for (const v of new Set([I[t * 3], I[t * 3 + 1], I[t * 3 + 2], I[o * 3], I[o * 3 + 1], I[o * 3 + 2]])) {
        if (!free(v)) continue
        const was = now(v), R = ring(v)
        for (const u of R) { const g = tried(v, u, R); if (g && g.folds < was && (!best || g.folds - was < best.gain || (g.folds - was === best.gain && g.far < best.far))) best = { ...g, v, u, gain: g.folds - was } }
      }
      if (!best) continue
      const { v, u, made } = best
      for (const f of at[v]) if (has(f, u)) { dead[f] = 1; for (let k = 0; k < 3; k++) { const w = I[f * 3 + k]; if (w !== v) at[w] = at[w].filter((g) => g !== f) } }
      for (const { t: f, c, N: m } of made) { I.set(c, f * 3); N.set(m, f * 3); at[u].push(f) }
      at[v] = []; done++
    }
  }
  const left = []
  for (let t = 0; t < T; t++) if (!dead[t]) for (let q = 0; q < 3; q++) { const o = over(I[t * 3 + q], I[t * 3 + (q + 1) % 3], t); if (o >= 0 && dot(t, o) < PLEAT && !mine(I[t * 3 + q], I[t * 3 + (q + 1) % 3])) { left.push(I[t * 3], I[t * 3 + 1], I[t * 3 + 2]); break } }
  return { idx: I.filter((_, i) => !dead[Math.floor(i / 3)]), left }
}
/** 1 on the ends of every edge the mesh itself folds over. */
export function sharp(P, I) {
  const n = P.length / 3, T = I.length / 3, N = new Float32Array(T * 3), e = new Map(), own = new Uint8Array(n)
  for (let t = 0; t < T; t++) face(P, I[t * 3], I[t * 3 + 1], I[t * 3 + 2], N, t * 3)
  for (let i = 0; i < I.length; i++) { const a = I[i], b = I[i % 3 === 2 ? i - 2 : i + 1], k = a < b ? a * n + b : b * n + a, t = (i / 3) | 0, u = e.get(k); if (u === undefined) e.set(k, t); else if (N[t * 3] * N[u * 3] + N[t * 3 + 1] * N[u * 3 + 1] + N[t * 3 + 2] * N[u * 3 + 2] < PLEAT) own[a] = own[b] = 1 }
  return own
}
/** How far vertex v is from triangle c. */
function gap(P, v, c) {
  const p = [P[v * 3], P[v * 3 + 1], P[v * 3 + 2]], [A, B, C] = c.map((w) => [P[w * 3], P[w * 3 + 1], P[w * 3 + 2]]), sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
  const ab = sub(B, A), ac = sub(C, A), ap = sub(p, A), m = [ab[1] * ac[2] - ab[2] * ac[1], ab[2] * ac[0] - ab[0] * ac[2], ab[0] * ac[1] - ab[1] * ac[0]], mm = dot(m, m)
  const d00 = dot(ab, ab), d01 = dot(ab, ac), d11 = dot(ac, ac), d20 = dot(ap, ab), d21 = dot(ap, ac), k = d00 * d11 - d01 * d01, s = (d11 * d20 - d01 * d21) / k, t = (d00 * d21 - d01 * d20) / k
  if (s >= 0 && t >= 0 && s + t <= 1) return Math.abs(dot(ap, m)) / Math.sqrt(mm)
  const line = (a, b) => { const e = sub(b, a), q = sub(p, a), f = Math.max(0, Math.min(1, dot(q, e) / dot(e, e))); return Math.hypot(q[0] - f * e[0], q[1] - f * e[1], q[2] - f * e[2]) }
  return Math.min(line(A, B), line(B, C), line(C, A))
}
