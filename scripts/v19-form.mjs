// The shape of a v19 sector, as one mesh that the plan's own graph holds good on (design/pocket/23-terrain-v17.md, The mesh mends itself). Everything after it is how that is drawn.
import { crew } from './v19-crew.mjs'
import { walker, traps, disputes, strays, sheets as slabs, slants, waists, holes, levels, unheld, nudged } from './v19-mesh.mjs'
import { crack, press, PRESS } from './v19-mend.mjs'
import { lerp, smoothstep } from '../src/v16/noise.js'
import { F } from '../src/v19/field.js'
import { makeBuilt } from '../src/v19/built.js'
import { distances } from '../src/v19/grid.js'
import { RES, RIM } from '../src/v19/relief.js'
import { weld, settle } from '../src/v19/simplify.js'

const CHUNK = 32 // metres a side the mesh is made in: a mend makes each chunk it touches anew, and rock made anew may hold new faults
const SCRAP = 25 // the smallest loose piece of the mesh kept (m2)
const PLAIN = { near: 1.5, far: 4.5, keep: 0.4, rough: 4, rounds: 7 } // a wall with a shelf keeps this share of its roughness within `near` metres of it, and all past `far`, over again until the shelf is gone; after `rough` rounds its planned contour is pressed too
const MENDS = 20 // how many times the mesh may be mended
const CHURN = 3 // a bake mended more times than this is looked into, though it is no worse for it: the log says of each later fault whether it is new
const STOOD = { most: 14, near: 4, late: /^steep slope/ } // a fault met this many times in a row within `near` metres is the plan's, and no mend will cure it, but for those of the kind `late`, which have gone as late as after 16
const FADE = 5 // metres round rock that is meshed again over which the walls beside it come back to their full push: one standing out next to a bare one is a shelf
const HARM = 4, FLOOR = 0.6 // a crack this near (m) a place that had to be meshed again is not made there again; and a point of the mesh this near the plan's height is on its floor
const STRAIGHT = 'straight wall' // cracked where it is (v19-mend.mjs) and never a reason to smooth rock or mesh it anew: one that nothing fits on fails the bake
const SHAPE = /^(trap|thin sheet|steep slope|waist)/ // the faults that are the rock's shape, and not its quarrel with the graph
const SPILL = { what: /^slide .* a fall of/, tries: 2 } // a fall off a slide's side: the walls there are pressed flat this many times before they are taken away, for they are what keeps a body on it
const ROUGH = [14], PUSH = [9, 10, 11, 12, 13, 14] // the floats of a wall record (field.js) that say how rough it is, and those with its planned contour
const SAME = 2 // faults of a kind this near (m) in several copies of the mesh are one
const HOLD = 2 // how far round a steep slope (cells) the mesh keeps every point it was made with, as it does on the floors of rock that is bare and still at fault

/** J: the solved ground; D: it dressed, whose walls are changed here; past: 1 on the cells left to the rest of the island; kind, walk and sheets as the pack has them; still: the sheets but for the falls and their lips, whose water covers no rock. corners: the ways walk.ways lacks as only the mesh can tell them, [a, b, pts] each. Returns { M: the mesh within the nearest level's error; near: that level; met: the corners it can be walked across }. */
export async function form(J, D, { past, kind, walk, corners, of, start, sheets, still }, lap) {
  const { G } = J, N = CHUNK / RES, look = new Uint8Array(new SharedArrayBuffer(G.n)).fill(1), hold = new Float32Array(new SharedArrayBuffer(G.n * 4)).fill(NaN) // the cells still to search for shelves, and the heights the mesh is to keep its points at
  const WL = levels(still, { x0: D.x0, z0: D.z0, w: G.w, h: G.h }), { run, end } = crew('./v19-former.mjs', { D, kind, past, look, hold, WL })
  const cell = ([x, , z]) => Math.round((z - D.z0) / RES) * D.w + Math.round((x - D.x0) / RES)
  const chunks = [], rows = [], ACROSS = Math.ceil((G.w - RIM) / N) - 1
  for (let j = RIM; j + N < G.h; j += N) for (let i = RIM; i + N < G.w; i += N) chunks.push(['mesh', i, j, N])
  for (let j = 0; j < G.h; j += 64) rows.push(['shelves', j, Math.min(G.h, j + 64)])
  // A shelf part way down a wall is a trap. The wall is pressed flatter round about it until it is gone; where one still stands, in a corner of walls of different heights, its cells keep nothing but the plan's own floors.
  // rough: how many rounds press its roughness alone. touch(k): told each cell that changed.
  const level = async (rough, touch = () => {}) => { for (let i = 0; i < PLAIN.rounds + 3; i++) {
    const shelves = (await run(rows)).flat()
    lap(`shelves on walls: ${shelves.length} cells`)
    if (!shelves.length) break
    if (i >= PLAIN.rounds) for (const k of shelves) for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const l = k + b * G.w + a; D.over[l] = D.under[l] = D.step[l] = -1; touch(l) }
    const on = new Uint8Array(G.n)
    for (const k of shelves) on[k] = 1
    const { d } = distances(on, G.w, G.h), done = new Set()
    for (let k = 0; k < G.n; k++) look[k] = d[k] < (2 * PLAIN.far / RES) ** 2 ? 1 : 0
    for (let k = 0; k < G.n; k++) if (d[k] < (PLAIN.far / RES) ** 2) for (const q of [D.over[k], D.under[k]]) if (q >= 0) { touch(k); if (done.has(q)) continue; done.add(q); const f = lerp(PLAIN.keep, 1, smoothstep(PLAIN.near, PLAIN.far, Math.sqrt(d[k]) * RES)); for (const t of i < rough ? ROUGH : PUSH) D.walls[q * F + t] *= f }
  } }
  await level(PLAIN.rough)

  // The nearest level is tried as it will ship. A shelf or a waist is pressed out of the mesh where it is, and a straight wall cracked, which is all that is ever done for one. A steep slope is a floor's edge that lost its corners, so the mesh is reduced again with them kept. Where that fails, the walls round about lose their roughness and keep their planned contour. Where that fails too, or where somebody could walk where the graph has no way, or not walk where it has one, the rock there keeps nothing but the plan's own floors, more of it each time, the walls beside it are pressed flat toward it. Those chunks are meshed again.
  const raw = await run(chunks), { free, held } = unheld({ kind, N: G.w, NZ: G.h, n: G.n, x0: D.x0, z0: D.z0, WL }), harm = [], times = new Uint8Array(G.n) // times: how often each cell has lain within FADE of a mend
  const walkers = (m) => walker({ P: m.pos, I: m.idx, map: { x0: D.x0, z0: D.z0, w: G.w, h: G.h }, kind, water: sheets })
  /** The mesh's shapes that nobody may meet, and `out` and `off` of its traps. */
  const shapes = (m) => {
    const W = walkers(m), T = traps(W, J.links, start, walk.beyond), told = (what, list) => list.map((t) => ({ ...t, what: `${what} of ${t.m2.toFixed(1)} m2` }))
    return { out: T.out, off: T.off, rock: [...told('trap', T.places.map((t) => ({ ...t, at: W.pos(t.at) }))), ...told('thin sheet', slabs(W, free)), ...told('steep slope', slants(W, free).list), ...told('waist', waists(W, held))] }
  }
  let met = []
  /** Where the mesh disagrees with the graph and the corners met, and the ends of the crossings `off` it, which a wall stands over. Its walker is a new one: traps() joins the crossings' ends in the one it is given. */
  const wrong = (m, { out, off }) => { const W = walkers(m), ends = off.flatMap((l) => [[l.ax, l.ay, l.az], [l.bx, l.by, l.bz]].filter((p) => W.at(...p, 4) < 0).map((at) => ({ what: `end of a ${l.kind} off the mesh`, at, cells: [cell(at)] }))), Q = disputes(W, { ...walk, ways: [...walk.ways, ...met] }, J.links, of); return [...ends, ...Q.lost, ...Q.unsaid, ...Q.shut, ...Q.flat, ...Q.drop.no, ...Q.drop.both, ...Q.slide.no, ...Q.slide.both, ...Q.slide.spilt, ...strays(W, Q, out)] }
  /** The corners a mesh is walked across from room to room, no other way joining the two. */
  const crossed = (m) => { const W = walkers(m), on = []; for (;;) { const more = disputes(W, { ...walk, ways: [...walk.ways, ...on] }, J.links, of).unsaid.flatMap((d) => d.pairs).flatMap(([a, b]) => corners.filter((c) => !on.includes(c) && c[0] === Math.min(a, b) && c[1] === Math.max(a, b))); if (!more.length) return on; on.push(...more) } }
  /** Faults with those that several copies of the mesh have told once. */
  const once = (list) => list.filter((t, i) => { const kind = (o) => o.what.replace(/ (of|a fall of) [\d.]+ m.*/, ''); return !list.slice(0, i).some((o) => kind(o) === kind(t) && Math.hypot(...[0, 1, 2].map((q) => o.at[q] - t.at[q])) < SAME) })
  const cut = makeBuilt(D, D.links), tight = (x, y, z) => cut !== null && cut.under(x, y, z) > 0
  /** Whether the plan has a floor at (x, y, z), or a tunnel. */
  const floor = (x, y, z) => { if (tight(x, y, z)) return true; const i = Math.floor((x - D.x0) / RES), j = Math.floor((z - D.z0) / RES); for (let b = 0; b < 2; b++) for (let a = 0; a < 2; a++) if (Math.abs(G.y[(j + b) * G.w + i + a] - y) < FLOOR) return true; return false }
  const closed = (m) => { const torn = holes({ P: m.pos, I: m.idx }, held); if (torn.length) throw new Error(`left: ${torn.length} open edges, the first at ${torn[0].at.map((v) => v.toFixed(0))}`) }
  let M, near, stood = [] // where each fault of the last mend was, and how many times in a row
  const mends = [], seen = { standing: 0, back: 0, 'new in rebuilt ground': 0, 'new elsewhere': 0 } // the faults each mend was for, and what those of the late ones were
  let rebuilt = new Set() // the chunks the last mend made anew
  /** The chunks cell l is of, or lies within two cells of. */
  const within = (l) => { const out = [], i = l % G.w, j = Math.floor(l / G.w); for (const b of new Set([-3, 0, 2].map((d) => Math.floor((j + d - RIM) / N)))) for (const a of new Set([-3, 0, 2].map((d) => Math.floor((i + d - RIM) / N)))) if (a >= 0 && b >= 0 && a < ACROSS && b < chunks.length / ACROSS) out.push(b * ACROSS + a); return out }
  for (let i = 1; ; i++) {
    const all = (what) => settle(weld(raw.filter(Boolean).map((m) => m[what])), SCRAP)
    M = all('M'); near = all('near')
    closed(near)
    const made = raw.filter(Boolean).flatMap((m) => m.made)
    let odd, bad = harm, at = null // where no crack may go, and the points the mesh changed at
    for (let c = 0; ; c++) {
      const done = crack(near, bad, { held, tight, x0: D.x0 + RIM * RES, z0: D.z0 + RIM * RES }, at); near = settle(done.mesh, SCRAP)
      const looks = [near, ...nudged(near)].map((m) => [m, shapes(m)]), rock = once(looks.flatMap(([, S]) => S.rock)), left = done.left.map((at) => ({ what: STRAIGHT, at, cells: [cell(at)] }))
      made.push(...done.made)
      lap(`meshed: ${(near.idx.length / 3000).toFixed(0)}k triangles, ${rock.length} odd shapes, ${left.length} straight walls`)
      const soft = rock.filter((t) => /^(trap|waist)/.test(t.what)).map((t) => t.at)
      if (c >= PRESS.length || !(soft.length + left.length)) {
        met = crossed(near)
        const off = once(looks.flatMap(([m, S]) => wrong(m, S)))
        odd = [...off, ...rock, ...left]
        lap(`disputes with the graph: ${off.length}`)
        break
      }
      bad = rock.map((t) => t.at); at = [...soft, ...done.left]
      near = press(near, soft, PRESS[c], floor)
    }
    stood = odd.filter((t) => !STOOD.late.test(t.what)).map(({ at: [x, , z] }) => [x, z, 1 + Math.max(0, ...stood.filter((o) => Math.hypot(o[0] - x, o[1] - z) < STOOD.near).map((o) => o[2]))])
    const over = i > MENDS || odd.every((t) => t.what === STRAIGHT) || stood.some((o) => o[2] >= STOOD.most)
    if (i > CHURN + 1 && over) lap(`LOOK INTO: ${i - 1} rounds of mending; of the faults after round ${CHURN}, ${Object.entries(seen).map(([how, c]) => `${c} ${how}`).join(', ')}`)
    if (over) { if (odd.length) throw new Error(`left: ${odd.map((t) => `${t.what} at ${t.at.slice(0, 3).map((v) => v.toFixed(0))}`).join('; ')}`); closed(near); break }
    mends.push(odd.map(({ at: [x, , z] }) => [x, z]))
    if (i > CHURN) {
      const by = (list, [x, , z]) => list.some((o) => Math.hypot(o[0] - x, o[1] - z) < STOOD.near), late = odd.map((t) => [by(mends[i - 2], t.at) ? 'standing' : mends.slice(0, i - 2).some((l) => by(l, t.at)) ? 'back' : within(cell(t.at)).some((c) => rebuilt.has(c)) ? 'new in rebuilt ground' : 'new elsewhere', t])
      for (const [how] of late) seen[how]++
      lap(`round ${i}: ${late.map(([how, t]) => `${how}, ${Math.min(...mends[i - 2].map(([x, z]) => Math.hypot(x - t.at[0], z - t.at[2]))).toFixed(0)} m from the last mended, ${t.what} at ${t.at.slice(0, 3).map((v) => v.toFixed(0))}`).join('; ')}`)
    }
    lap(`mending: ${odd.map((t) => `${t.what} at ${t.at.slice(0, 3).map((v) => v.toFixed(0))}`).join('; ')}`)
    const bare = new Uint8Array(G.n), sore = new Uint8Array(G.n), redo = new Set(), done = new Set(), touch = (l) => { for (const c of within(l)) redo.add(c) }
    for (const { what, at, cells } of odd) {
      if (what === STRAIGHT) continue
      if (/^steep/.test(what) && cells.some((k) => Number.isNaN(hold[k]))) { for (const k of cells) for (let b = -HOLD; b <= HOLD; b++) for (let a = -HOLD; a <= HOLD; a++) { hold[k + b * G.w + a] = at[1]; touch(k + b * G.w + a) } continue }
      const x = cells.map((k) => D.x0 + (k % G.w) * RES), z = cells.map((k) => D.z0 + Math.floor(k / G.w) * RES)
      for (const c of made) if (cells.some((_, q) => Math.hypot(x[q] - c[0], z[q] - c[2]) < HARM)) { harm.push(c); touch(cell(c)) }
      const n = Math.max(...cells.map((k) => times[k]))
      for (const k of cells) sore[k] = 1
      if (!n && SHAPE.test(what) && cells.some((k) => [D.over[k], D.under[k]].some((q) => q >= 0 && D.walls[q * F + 14] > 0.1))) continue
      if (SPILL.what.test(what) && n < SPILL.tries) { for (const k of cells) for (let b = -2 - 2 * n; b <= 2 + 2 * n; b++) for (let a = -2 - 2 * n; a <= 2 + 2 * n; a++) bare[k + b * G.w + a] = 1; continue }
      // Of a way walked that should not be, the places where the plan has a step or a slide.
      const steep = cells.filter((k, q) => G.slide[k] || (q && Math.abs(G.y[k] - G.y[cells[q - 1]]) > 0.8))
      for (const k of steep.length ? steep : cells) for (let b = -2 - n; b <= 2 + n; b++) for (let a = -2 - n; a <= 2 + n; a++) { const l = k + b * G.w + a; if (D.over[l] < 0 && D.under[l] < 0 && D.step[l] < 0) { if (times[l] && Number.isNaN(hold[l])) { hold[l] = G.y[l]; touch(l) } } else { D.over[l] = D.under[l] = D.step[l] = -1; touch(l) } bare[l] = 1 }
    }
    const fade = (from, floats) => { const { d } = distances(from, G.w, G.h); done.clear(); for (let k = 0; k < G.n; k++) if (d[k] < (FADE / RES) ** 2) for (const q of [D.over[k], D.under[k]]) if (q >= 0 && !done.has(q)) { done.add(q); const f = smoothstep(0, FADE, Math.sqrt(d[k]) * RES); for (const t of floats) D.walls[q * F + t] *= f; touch(k) } return d }
    fade(bare, PUSH)
    const d = fade(sore, ROUGH)
    for (let k = 0; k < G.n; k++) if (d[k] < (FADE / RES) ** 2) times[k]++
    // A tall wall's contour may still leave a shelf where it fades.
    for (let k = 0; k < G.n; k++) look[k] = d[k] < ((FADE + PLAIN.far) / RES) ** 2 ? 1 : 0
    await level(2, touch)
    rebuilt = redo
    const again = [...redo], fresh = await run(again.map((c) => [...chunks[c], harm]))
    again.forEach((c, q) => { raw[c] = fresh[q] })
  }
  end()
  return { M, near, met }
}
