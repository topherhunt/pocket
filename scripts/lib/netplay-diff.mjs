// Compares what two clients show of one subsystem (rows of `{ key, kind, x, z, state }`, scripts/lib/netplay-dumps.mjs).

/**
 * The rows both clients should show: those within `range` metres of both players. A sample is `{ t, at: { x, z }, rows }`.
 * Returns `{ common, missing, extra, kind, state, moved }`: `missing` are keys A shows that B does not, `extra` the reverse,
 * `kind` and `state` keys the two name differently, `moved` keys further apart than `tol` + `speed` x the clock gap.
 */
export function diffRows(a, b, { range, speed, tol = 1 }) {
  const within = (s, r) => Math.hypot(r.x - s.at.x, r.z - s.at.z) <= range
  const both = (r) => within(a, r) && within(b, r)
  const A = new Map(a.rows.filter(both).map((r) => [r.key, r]))
  const B = new Map(b.rows.filter(both).map((r) => [r.key, r]))
  const gap = Math.abs(a.t - b.t)
  const out = { common: 0, missing: [], extra: [], kind: [], state: [], moved: [], gap }
  for (const [key, r] of A) {
    const q = B.get(key)
    if (!q) { out.missing.push(key); continue }
    out.common++
    if (r.kind !== q.kind) out.kind.push(`${key} ${r.kind} vs ${q.kind}`)
    if (r.state !== q.state) out.state.push(`${key} ${r.state} vs ${q.state}`)
    const d = Math.hypot(r.x - q.x, r.z - q.z)
    if (d > tol + speed * gap) out.moved.push(`${key} ${d.toFixed(2)} m apart`)
  }
  for (const key of B.keys()) if (!A.has(key)) out.extra.push(key)
  return out
}

/** The differences present in every diff of `list` (successive samples of one scenario): a creature caught between two sample times is not a divergence. Keyed by the row key, which opens each entry. */
export function persistent(list) {
  const out = {}
  for (const field of ['missing', 'extra', 'kind', 'state', 'moved']) {
    const keyOf = (entry) => entry.split(' ')[0]
    const first = list[0][field]
    out[field] = first.filter((entry) => list.every((d) => d[field].some((e) => keyOf(e) === keyOf(entry))))
  }
  return out
}
