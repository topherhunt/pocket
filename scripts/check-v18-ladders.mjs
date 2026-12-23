// The ladders of baked v18 packs against the triangles they ship: node scripts/check-v18-ladders.mjs <pack> ... Each touches the lip of the upper ground, tops out 1 m over it, stands on the lower ground, and lies nowhere more than 3 cm in rock.
import { readFileSync } from 'node:fs'
import { ground } from './v18-finish.mjs'

const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k), sub = (a, b) => a.map((v, i) => v - b[i]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (a) => { const l = Math.hypot(...a); return a.map((v) => v / l) }
/** Where along p-q (0..1) triangle t is crossed, else -1. */
function crossing(p, q, [a, b, c]) {
  const d = sub(q, p), e1 = sub(b, a), e2 = sub(c, a), h = cross(d, e2), det = dot(e1, h)
  if (Math.abs(det) < 1e-12) return -1
  const s = sub(p, a), u = dot(s, h) / det, qv = cross(s, e1), v = dot(d, qv) / det, t = dot(e2, qv) / det
  return u >= 0 && v >= 0 && u + v <= 1 && t >= 0 && t <= 1 ? t : -1
}
const first = (p, q, tris) => { let best = 2; for (const t of tris) { const k = crossing(p, q, t); if (k >= 0 && k < best) best = k } return best }
let failed = 0
for (const name of process.argv.slice(2)) {
  const dir = `public/world-v18/${name}`, index = JSON.parse(readFileSync(`${dir}/index.json`, 'utf8')), near = ground(dir, index), wrong = { 'leans nowhere': [], 'stands off the lip': [], 'does not top out 1 m over the upper ground': [], 'is more than 3 cm in rock': [], 'hangs over the lower ground': [] }
  const list = index.built.filter((l) => l.kind === 'ladder')
  for (const l of list) {
    const say = (what, v) => wrong[what].push(`${v}: http://localhost:6271/tmp/v18/all.html?w=all&pre=t&cam=${[l.ax * 5 - l.bx * 4, l.ay + 4, l.az * 5 - l.bz * 4, l.bx, l.by - 2, l.bz].map((n) => n.toFixed(0)).join(',')}`)
    if (!l.feet) { say('leans nowhere', `${(l.by - l.ay).toFixed(1)} m tall`); continue }
    const tris = near(Math.min(l.ax, l.bx) - 5, Math.min(l.az, l.bz) - 5, Math.max(l.ax, l.bx) + 5, Math.max(l.az, l.bz) + 5), [fl, fr] = l.feet, [tl, tr] = l.tops, up = unit(sub(tl, fl)), side = unit(sub(tr, tl))
    let back = unit(cross(up, side)); if (back[0] * (l.bx - l.ax) + back[2] * (l.bz - l.az) < 0) back = back.map((v) => -v)
    // Lines up the ladder, 3 cm and a hair out of the plane it leans in: none may meet the ground from 10 cm over its foot to its top.
    let deep = false, reach = Infinity
    const low = Math.max(fl[1], fr[1]), foot = (w) => { const p = mix(tl, tr, w), k = (p[1] - low - 0.1) / up[1]; return p.map((v, i) => v - up[i] * k) }
    for (let w = -0.05; w <= 1.051; w += 0.1) { const o = back.map((v) => -v * 0.031), p = foot(w).map((v, i) => v + o[i]), q = mix(tl, tr, w).map((v, i) => v + o[i]); if (first(p, q, tris) <= 1) deep = true }
    // Straight back from the ladder at heights round the lip: how near the ground comes.
    const round = tris.filter((t) => [0, 1, 2].every((a) => Math.min(t[0][a], t[1][a], t[2][a]) <= Math.max(tl[a], tr[a]) + 1.5 && Math.max(t[0][a], t[1][a], t[2][a]) >= Math.min(tl[a], tr[a]) - 2.2))
    for (let h = 0.6; h < 1.5; h += 0.01) for (let w = -0.09; w <= 1.091; w += 0.02) { const p = mix(tl, tr, w).map((v, i) => v - (up[i] * h) / up[1] - back[i] * 0.03), k = first(p, p.map((v, i) => v + back[i]), round); if (k <= 1) reach = Math.min(reach, k - 0.03) }
    if (deep) say('is more than 3 cm in rock', '')
    if (!(reach <= 0.03)) say('stands off the lip', `${(reach * 100).toFixed(0)} cm`)
    // The upper ground, looked down on 0.3 m behind the ladder's top.
    const over = [0.2, 0.5, 0.8].map((w) => { const p = mix(tl, tr, w).map((v, i) => v + (i === 1 ? 0.3 : back[i] * 0.35)); return first(p, [p[0], p[1] - 4, p[2]], tris) * 4 - 0.3 }).sort((a, b) => a - b)[1]
    if (Math.abs(over - 1) > 0.3) say('does not top out 1 m over the upper ground', `${over.toFixed(2)} m`)
    for (const f of [fl, fr]) { const held = [-0.04, 0, 0.04].some((o) => { const p = f.map((v, i) => v + up[i] * 0.15 + side[i] * o - back[i] * 0.04); return first(p, p.map((v, i) => v - up[i] * 0.4), tris) <= 1 }); if (!held) { say('hangs over the lower ground', ''); break } }
  }
  const n = Object.values(wrong).flat().length
  failed += n
  console.log(`  ${n ? 'FAIL' : 'ok  '}  ${name}: ${list.length} ladders${n ? '' : ' touch the lip, stand on the ground and top out 1 m up'}`)
  for (const [what, at] of Object.entries(wrong)) if (at.length) { console.log(`        ${at.length} ${what}`); at.slice(0, 3).forEach((v) => console.log(`          ${v}`)) }
}
process.exit(failed ? 1 : 0)
