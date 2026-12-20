// The shape of a v17 sector, as one mesh that the plan's own graph holds good on (design/pocket/23-terrain-v17.md, The mesh mends itself). Everything after it is how that is drawn.
import { crew } from './v17-crew.mjs'
import { walker, traps, disputes, sheets as slabs, slants, waists, holes, unheld } from './v17-mesh.mjs'
import { crack, press, PRESS } from './v17-mend.mjs'
import { lerp, smoothstep } from '../src/v16/noise.js'
import { F } from '../src/v17/field.js'
import { distances } from '../src/v17/grid.js'
import { RES, RIM } from '../src/v17/relief.js'
import { FIRST, ROCK, HEAVY, SUNK, floors, decimate, lighten, weld, trim, settle } from '../src/v17/simplify.js'

const CHUNK = 64 // metres a side the mesh is made in
const SCRAP = 25 // the smallest loose piece of the mesh kept (m2)
const PLAIN = { near: 1.5, far: 4.5, keep: 0.5, rounds: 5 } // a wall with a shelf keeps this share of its push within `near` metres of it, and all past `far`, over again until the shelf is gone
const MENDS = 8 // how many times the mesh may be mended
const HARM = 4, FLOOR = 0.6 // a crack this near (m) a place that had to be meshed again is not made there again; and a point of the mesh this near the plan's height is on its floor
const HOLD = { wide: 2, tall: 2 } // how far round a steep slope (cells), and up and down from it (m), the mesh keeps every point it was made with

/** J: the solved ground; D: it dressed, whose walls are changed here; past: 1 on the cells left to the rest of the island; kind, walk and sheets as the pack has them. Returns { M: the mesh within the nearest level's error; near: that level }. */
export async function form(J, D, { past, kind, walk, of, start, sheets }, lap) {
  const { G } = J, N = CHUNK / RES, look = new Uint8Array(new SharedArrayBuffer(G.n)).fill(1) // the cells still to search for shelves
  const { run, end } = crew('./v17-former.mjs', { D, past, look })
  const cell = ([x, , z]) => Math.round((z - D.z0) / RES) * D.w + Math.round((x - D.x0) / RES), far = (x, y, z) => y < SUNK || past[cell([x, y, z])] === 1
  const chunks = [], rows = []
  for (let j = RIM; j + N < G.h; j += N) for (let i = RIM; i + N < G.w; i += N) chunks.push(['mesh', i, j, N])
  for (let j = 0; j < G.h; j += 64) rows.push(['shelves', j, Math.min(G.h, j + 64)])
  // A shelf part way down a wall is a trap. The wall is pressed flatter round about it until it is gone; where one still stands, in a corner of walls of different heights, its cells keep nothing but the plan's own floors.
  for (let i = 0; i < PLAIN.rounds + 3; i++) {
    const shelves = (await run(rows)).flat()
    lap(`shelves on walls: ${shelves.length} cells`)
    if (!shelves.length) break
    if (i >= PLAIN.rounds) for (const k of shelves) for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const l = k + b * G.w + a; D.over[l] = D.under[l] = D.step[l] = -1 }
    const on = new Uint8Array(G.n)
    for (const k of shelves) on[k] = 1
    const { d } = distances(on, G.w, G.h), done = new Set()
    for (let k = 0; k < G.n; k++) look[k] = d[k] < (2 * PLAIN.far / RES) ** 2 ? 1 : 0
    for (let k = 0; k < G.n; k++) if (d[k] < (PLAIN.far / RES) ** 2) for (const q of [D.over[k], D.under[k]]) if (q >= 0 && !done.has(q)) { done.add(q); const f = lerp(PLAIN.keep, 1, smoothstep(PLAIN.near, PLAIN.far, Math.sqrt(d[k]) * RES)); for (const t of [5, 6, 9, 10, 11, 12, 13]) D.walls[q * F + t] *= f }
  }

  // The nearest level is tried as it will ship. A shelf or a waist is pressed out of the mesh where it is, and a straight wall cracked. A steep slope is a floor's edge that lost its corners, so the mesh is reduced again with them kept. Where that fails, or where somebody could walk where the graph has no way, or not walk where it has one, the rock round about keeps nothing but the plan's own floors, and those chunks are meshed again.
  const raw = await run(chunks), { free, held } = unheld({ kind, N: G.w, NZ: G.h, n: G.n, x0: D.x0, z0: D.z0, WL: G.wl }), harm = []
  const hold = new Float32Array(G.n).fill(NaN), kept = ({ pos }) => Uint8Array.from({ length: pos.length / 3 }, (_, v) => (Math.abs(pos[v * 3 + 1] - hold[cell([pos[v * 3], 0, pos[v * 3 + 2]])]) < HOLD.tall ? 1 : 0)), stay = (m) => { const a = floors(m), b = kept(m); return a.map((v, i) => v | b[i]) }
  /** What is wrong with the mesh: graph: where it disagrees with the graph. rock: shapes nobody may meet. */
  const wrong = (m) => {
    const W = walker({ P: m.pos, I: m.idx, map: { x0: D.x0, z0: D.z0, w: G.w, h: G.h }, kind, water: sheets }), Q = disputes(W, walk, J.links, of), told = (what, list) => list.map((t) => ({ ...t, what: `${what} of ${t.m2.toFixed(1)} m2` }))
    return { graph: [...Q.lost, ...Q.unsaid, ...Q.shut, ...Q.flat, ...Q.drop.no, ...Q.drop.both, ...Q.slide.no, ...Q.slide.both], rock: [...told('trap', traps(W, J.links, start).places.map((t) => ({ ...t, at: W.pos(t.at) }))), ...told('thin sheet', slabs(W, free)), ...told('steep slope', slants(W, free).list), ...told('waist', waists(W, held))] }
  }
  /** Whether the plan has a floor at (x, y, z). */
  const floor = (x, y, z) => { const i = Math.floor((x - D.x0) / RES), j = Math.floor((z - D.z0) / RES); for (let b = 0; b < 2; b++) for (let a = 0; a < 2; a++) if (Math.abs(G.y[(j + b) * G.w + i + a] - y) < FLOOR) return true; return false }
  let M, near
  for (let i = 1; ; i++) {
    const whole = settle(trim(weld(raw.filter(Boolean)), far), SCRAP)
    M = decimate(whole, FIRST, false, kept(whole))
    const made = []
    let odd, bad = harm, at = null // where no crack may go, and the points the mesh changed at
    near = lighten(decimate(M, ROCK, false, stay(M)), HEAVY.size, HEAVY.cap, HEAVY.errs, stay)
    for (let c = 0; ; c++) {
      const done = crack(near, held, bad, at); near = settle(done.mesh, SCRAP)
      const { graph: off, rock } = wrong(near), left = done.left.map((at) => ({ what: 'straight wall', at, cells: [cell(at)] }))
      made.push(...done.made); odd = [...off, ...rock, ...left]
      lap(`meshed: ${(near.idx.length / 3000).toFixed(0)}k triangles, ${off.length} disputes with the graph, ${rock.length} odd shapes, ${left.length} straight walls`)
      const soft = rock.filter((t) => /^(trap|waist)/.test(t.what)).map((t) => t.at)
      if (c >= PRESS.length || !(soft.length + left.length)) break
      bad = rock.map((t) => t.at); at = [...soft, ...done.left]
      near = press(near, soft, PRESS[c], floor)
    }
    if (i > MENDS || !odd.length) { if (odd.length) throw new Error(`left: ${odd.map((t) => `${t.what} at ${t.at.slice(0, 3).map((v) => v.toFixed(0))}`).join('; ')}`); const torn = holes({ P: near.pos, I: near.idx }, held); if (torn.length) throw new Error(`left: ${torn.length} open edges, the first at ${torn[0].at.map((v) => v.toFixed(0))}`); break }
    const redo = new Set(), touch = (l) => chunks.forEach(([, ci, cj], c) => { const u = (l % G.w) - ci, v = Math.floor(l / G.w) - cj; if (u >= -2 && v >= -2 && u <= N + 2 && v <= N + 2) redo.add(c) })
    for (const { what, at, cells } of odd) {
      if (/^steep/.test(what) && cells.some((k) => Number.isNaN(hold[k]))) { for (const k of cells) for (let b = -HOLD.wide; b <= HOLD.wide; b++) for (let a = -HOLD.wide; a <= HOLD.wide; a++) hold[k + b * G.w + a] = at[1]; continue }
      const x = cells.map((k) => D.x0 + (k % G.w) * RES), z = cells.map((k) => D.z0 + Math.floor(k / G.w) * RES)
      harm.push(...made.filter((c) => cells.some((_, q) => Math.hypot(x[q] - c[0], z[q] - c[2]) < HARM)))
      // Of a way walked that should not be, the places where the plan has a step or a slide.
      const steep = cells.filter((k, q) => G.slide[k] || (q && Math.abs(G.y[k] - G.y[cells[q - 1]]) > 0.8))
      for (const k of steep.length ? steep : cells) for (let b = -1 - i; b <= 1 + i; b++) for (let a = -1 - i; a <= 1 + i; a++) { const l = k + b * G.w + a; if (D.over[l] < 0 && D.under[l] < 0 && D.step[l] < 0) continue; D.over[l] = D.under[l] = D.step[l] = -1; touch(l) }
    }
    const again = [...redo], fresh = await run(again.map((c) => chunks[c]))
    again.forEach((c, q) => { raw[c] = fresh[q] })
  }
  end()
  return { M, near }
}
