// Which tiles of a v19 pack are drawn from a point, and how much of each: the viewer's own choice, which the shape gate counts (design/pocket/23-terrain-v17.md, The pack). Three-free.
const key = (l, x, z) => `${l},${Math.round(x * 4)},${Math.round(z * 4)}`
const gap = (a, p, b) => Math.max(a - p, 0, p - b)

export const OVER = 4 // metres past its own border a pack is drawn, where packs stand side by side
const BUDGET = 46000, SEES = 94 // the most triangles one eye may have before it whichever way it turns, and how wide it sees (degrees)
const EASE = 0.88, TURNS = 24 // how far each level is drawn in, again and again, until a view fits; and how many ways of turning are counted

/** The most triangles of these pairs in view from (x, z), over every way of turning. */
function heaviest(pairs, x, z) {
  const turn = (2 * Math.PI) / TURNS, half = (SEES / 360) * Math.PI, view = new Float64Array(TURNS)
  for (const [t, m] of pairs) {
    const a = t.x - x, b = t.z - z
    if (a <= 0 && b <= 0 && a + t.s >= 0 && b + t.s >= 0) { view.forEach((v, i) => { view[i] = v + m / 3 }); continue }
    // The tile's bearing, and how far its corners lie either side of it.
    const mid = Math.atan2(b + t.s / 2, a + t.s / 2)
    let wide = 0
    for (let c = 0; c < 4; c++) { const d = Math.atan2(b + (c >> 1) * t.s, a + (c & 1) * t.s) - mid; wide = Math.max(wide, Math.abs(Math.atan2(Math.sin(d), Math.cos(d)))) }
    for (let i = Math.ceil((mid - half - wide) / turn); i * turn <= mid + half + wide; i++) view[((i % TURNS) + TURNS) % TURNS] += m / 3
  }
  return Math.max(...view)
}

/** What one pack draws with its levels kept `reach` times as far out. */
function chooser({ levels, tiles }, far) {
  const at = new Map([...tiles, ...far].map((t) => [key(t.l, t.x, t.z), t])), roots = tiles.filter((t) => t.l === levels.length - 1)
  return (x, y, z, reach) => {
    const out = [], on = new Set()
    const visit = (t) => {
      if (t.l > 0 && Math.hypot(gap(t.x, x, t.x + t.s), gap(t.y0, y, t.y1), gap(t.z, z, t.z + t.s)) < levels[t.l].near * reach) { for (let c = 0; c < 4; c++) { const k = at.get(key(t.l - 1, t.x + ((c & 1) * t.s) / 2, t.z + ((c >> 1) * t.s) / 2)); if (k) visit(k) } return }
      out.push(t); on.add(t)
    }
    for (const t of roots) visit(t)
    for (const t of far) { out.push(t); on.add(t) }
    // A tile meets a neighbour of its own level exactly, and needs no skirt along that side. Its sides are packed two before the ground and two after (tiles.js SIDES).
    const beside = (t, a, b) => on.has(at.get(key(t.l, t.x + a * t.s, t.z + b * t.s)))
    return out.map((t) => { const from = !beside(t, -1, 0) ? 0 : !beside(t, 0, -1) ? t.is[0] : t.is[1]; return [t, (!beside(t, 0, 1) ? t.ni : !beside(t, 1, 0) ? t.is[4] : t.is[3]) - from, from] })
  }
}

/** packs: the index.json of each pack drawn, a lone one's with the rest of the island round it. -> pick(x, y, z, reach): a list of [tile, how many of its indices to draw, from which], with the reach it came to. Where a view would go over the budget every level is drawn in closer until it does not. reach: over 1, how many times further out each level is kept, whatever it costs. budget: the most triangles one eye may have before it. */
export function makePick(...packs) {
  const each = packs.map((p) => chooser(p, packs.length > 1 ? [] : p.far)), choose = (x, y, z, r) => each.flatMap((f) => f(x, y, z, r))
  return (x, y, z, reach = 1, budget = BUDGET) => {
    let r = reach, pairs = choose(x, y, z, r)
    if (reach <= 1) while (r > 0.1 && heaviest(pairs, x, z) > budget) { r *= EASE; pairs = choose(x, y, z, r) }
    return Object.assign(pairs, { reach: r })
  }
}
