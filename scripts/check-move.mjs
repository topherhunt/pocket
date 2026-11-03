// The movement rule's table (00-requirements.md Movement and water; design/pocket/systems/v5-client.md §B Movement): every ledger case through src/v5/move.js hop(), and the dry rule equal to the flood test verify.js used before it called hop().
import { hop, fallHurt, MOVE } from '../src/v5/move.js'

let failed = 0
const check = (ok, what) => { console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed++ }
const show = (r) => JSON.stringify(r)
const WALK = { parasail: false, swim: false }, SAIL = { parasail: true, swim: false }, SWIM = { parasail: false, swim: true }
const drop = (m, to = {}) => [{ top: m }, { top: 0, ...to }]
const is = (r, want) => r.ok === want.ok && r.why === want.why && r.hurt === want.hurt
const row = (what, from, to, ctx, want) => { const r = hop(from, to, ctx); check(is(r, want), `${what}: ${show(r)}`) }

row('a 2.4 m drop is harmless', ...drop(2.4), WALK, { ok: true })
row('a 2.5 m drop is still harmless', ...drop(2.5), WALK, { ok: true })
row(`a 2.8 m drop does minor damage (${fallHurt(2.8)} hp)`, ...drop(2.8), WALK, { ok: true, hurt: fallHurt(2.8) })
check(fallHurt(2.8) >= MOVE.hurt[0] && fallHurt(2.8) <= MOVE.hurt[1] && fallHurt(3) === MOVE.hurt[1], `minor damage runs ${MOVE.hurt[0]}-${MOVE.hurt[1]} hp over 2.5-3 m: 2.8 m costs ${fallHurt(2.8)}, 3 m ${fallHurt(3)}`)
row('a 3 m drop hurts but is allowed', ...drop(3), WALK, { ok: true, hurt: MOVE.hurt[1] })
row('a 3.5 m drop is refused', ...drop(3.5), WALK, { ok: false, why: 'death' })
row('a 4.2 m drop is refused', ...drop(4.2), WALK, { ok: false, why: 'death' })
row('a 4.2 m drop is fine with the parasail, unhurt', ...drop(4.2), SAIL, { ok: true })
row('a 40 m drop is fine with the parasail', ...drop(40), SAIL, { ok: true })
row('5 m onto ground under 2 m of water is refused without swimming', ...drop(5, { water: 2 }), WALK, { ok: false, why: 'water' })
row('5 m onto ground under 2 m of water counts as a 3 m fall when swimming', ...drop(5, { water: 2 }), SWIM, { ok: true, hurt: fallHurt(3) })
row('6 m into 2 m of water is a 4 m fall even swimming: refused', ...drop(6, { water: 2 }), SWIM, { ok: false, why: 'death' })
row('2.8 m into 0.5 m of standing water cushions to a harmless 2.3 m', ...drop(2.8, { water: 0.5 }), WALK, { ok: true })
row('0.5 m of standing water is walkable', { top: 0 }, { top: 0, water: 0.5 }, WALK, { ok: true })
row('1.0 m of water is still walkable', { top: 0 }, { top: 0, water: 1 }, WALK, { ok: true })
row('1.2 m of water is refused without swimming', { top: 0 }, { top: 0, water: 1.2 }, WALK, { ok: false, why: 'water' })
row('1.2 m of water is fine once swimming', { top: 0 }, { top: 0, water: 1.2 }, SWIM, { ok: true })
row('the parasail does not swim', { top: 0 }, { top: 0, water: 1.2 }, SAIL, { ok: false, why: 'water' })
row('water below the ground is dry', { top: 0 }, { top: 0.5, water: 0 }, WALK, { ok: true })
row('a swimmer climbs out 1.4 m over the surface', { top: -3, water: 0 }, { top: 1.4 }, SWIM, { ok: true })
row('a swimmer cannot climb out 1.6 m over the surface', { top: -3, water: 0 }, { top: 1.6 }, SWIM, { ok: false, why: 'climb' })
row('a 1.4 m climb is fine', { top: 0 }, { top: 1.4 }, WALK, { ok: true })
row('a 1.5 m climb is fine', { top: 0 }, { top: 1.5 }, WALK, { ok: true })
row('a 1.6 m climb is refused', { top: 0 }, { top: 1.6 }, WALK, { ok: false, why: 'climb' })
row('a 1.6 m climb is refused with the parasail too', { top: 0 }, { top: 1.6 }, SAIL, { ok: false, why: 'climb' })
row('headroom 1.7 m under the next span is refused', { top: 0 }, { top: 0, ceil: 1.7 }, WALK, { ok: false, why: 'head' })
row('headroom 1.7 m under the span you leave is refused', { top: 0, ceil: 2.5 }, { top: 0.8 }, WALK, { ok: false, why: 'head' })
row('headroom 1.8 m is fine', { top: 0 }, { top: 0, ceil: 1.8 }, WALK, { ok: true })
row('a slide is refused', { top: 0 }, { top: 0.2, slide: 1 }, WALK, { ok: false, why: 'slide' })
row('a slide is refused with everything unlocked', { top: 0 }, { top: 0.2, slide: true }, { parasail: true, swim: true }, { ok: false, why: 'slide' })

let threw = 0
for (const f of [() => hop({ top: 0 }, { top: 0 }, {}), () => hop({ top: 0 }, { top: 0 }, { parasail: 1, swim: false }), () => fallHurt(3.5)]) { try { f() } catch { threw++ } }
check(threw === 3, `a ctx without boolean parasail and swim, or fallHurt past 3 m, throws (${threw} of 3)`)

// The dry rule is the flood's test before verify.js called hop(): over random spans, hop(WALK) and the inline test agree every time.
let seed = 7, differ = 0
const rand = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 2 ** 32)
const span = () => ({ top: Math.fround(rand() * 12 - 6), ceil: rand() < 0.3 ? Math.fround(rand() * 12) : Infinity, slide: rand() < 0.1 ? 1 : 0 })
for (let k = 0; k < 200000; k++) {
  const a = span(), b = span(), dh = b.top - a.top
  const was = !(b.slide || dh > MOVE.body || dh < -MOVE.safe) && !(Math.min(a.ceil, b.ceil) - Math.max(a.top, b.top) < MOVE.head)
  if (hop({ ...a, water: null }, { ...b, water: null }, WALK).ok !== was) differ++
}
check(differ === 0, `the dry rule equals verify.js's earlier flood test over 200000 random span pairs (${differ} differ)`)

console.log(failed ? `${failed} FAILED` : 'all ok')
process.exit(failed ? 1 : 0)
