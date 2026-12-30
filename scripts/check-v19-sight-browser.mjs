// What the viewer leaves out of its ground (src/v19/view.js cull) makes no difference to the picture: the content planning page, or v19.html, drawn from the same standing eyes at the same instant with and without it. Prints what it saves of all that is drawn. Needs `npm start` running.
//
//   node scripts/check-v19-sight-browser.mjs [eyes, default 30] [page, default content-planning.html] [origin, default http://localhost:6271]
import { readFileSync } from 'node:fs'
import { launchChrome } from '../tmp/headless-chrome.mjs'
import { CELL, NONE, PART, PARTS, decodeSight } from '../src/v19/sight.js'
import { Page, sleep } from './lib/cdp.mjs'

const eyes = Number(process.argv[2] ?? 30), page = process.argv[3] ?? 'content-planning.html', origin = process.argv[4] ?? 'http://localhost:6271', PORT = 9391
const STEP = 100 // ms of the page's clock a frame, however long it takes to draw
const LOST = 3 // the most pixels of a view that may differ
let failures = 0
const check = (ok, label, detail = '') => { if (!ok) failures++; console.log(`${ok ? '  ok  ' : '  FAIL '} ${label}${detail ? `   ${detail}` : ''}`) }

/** In the page, before its own scripts: its clock, which can be stopped, and a count of what is drawn. */
function hook(step) {
  const raf = window.requestAnimationFrame.bind(window), h = (window.__held = { now: performance.now(), stop: false, calls: 0, tris: 0, after: null })
  performance.now = () => h.now
  let tick = 0
  window.requestAnimationFrame = (f) => raf(() => { if (tick !== (tick = document.timeline.currentTime) && !h.stop) h.now += step; h.calls = h.tris = 0; f(h.now); const then = h.after; h.after = null; then?.() })
  const gl = WebGL2RenderingContext.prototype
  for (const [name, n] of [['drawElements', (a) => a[1]], ['drawArrays', (a) => a[2]], ['drawElementsInstanced', (a) => a[1] * a[4]], ['drawArraysInstanced', (a) => a[2] * a[3]]]) { const was = gl[name]; gl[name] = function (...a) { h.calls++; h.tris += n(a) / 3; return was.apply(this, a) } }
  /** Draws one frame with the culls set so, and returns its pixels and counts. */
  window.__draw = (view, hills) => new Promise((done, fail) => { Object.assign(window.__cull, { view, hills }); h.after = () => { h.after = () => { const c = [...document.querySelectorAll('canvas')].sort((a, b) => b.width - a.width)[0], g = c.getContext('webgl2'); if (!g) return fail(new Error('the widest canvas is not the view')); const p = new Uint8Array(c.width * c.height * 4); g.readPixels(0, 0, c.width, c.height, g.RGBA, g.UNSIGNED_BYTE, p); done({ p, calls: h.calls, tris: h.tris }) } } })
  const differ = (a, b) => { let n = 0; for (let i = 0; i < a.p.length; i += 4) if (Math.abs(a.p[i] - b.p[i]) + Math.abs(a.p[i + 1] - b.p[i + 1]) + Math.abs(a.p[i + 2] - b.p[i + 2]) > 6) n++; return n }
  window.__compare = async () => {
    h.stop = true
    const whole = await window.__draw(false, false), boxes = await window.__draw(true, false), both = await window.__draw(true, true), again = await window.__draw(false, false), of = ({ calls, tris }) => ({ calls, tris })
    h.stop = false; Object.assign(window.__cull, { view: true, hills: true })
    return { still: differ(whole, again), boxes: differ(whole, boxes), both: differ(whole, both), counts: [whole, boxes, both].map(of), pixels: whole.p.length / 4, seen: new Set(whole.p.subarray(0, 40000)).size }
  }
}

const b = readFileSync(new URL('../public/world-v19/sight.bin', import.meta.url)), table = await decodeSight(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)), { head } = table
let q = 11
const random = () => (q = (q * 16807) % 2147483647) / 2147483647
const spots = [[277, 35, 691, 234, 14, 603]]
while (spots.length < eyes) {
  const { at, spans } = table.part(Math.floor(random() * head.n)), k = Math.floor(random() * PARTS)
  if (spans[k * 2] === NONE) continue
  const x = head.x0 + (at % head.w) * CELL + ((k % (CELL / PART)) + 0.5) * PART, z = head.z0 + Math.floor(at / head.w) * CELL + (Math.floor(k / (CELL / PART)) + 0.5) * PART, y = (spans[k * 2] + spans[k * 2 + 1]) / 20 + 1.7, a = random() * 2 * Math.PI
  spots.push([x, y, z, x + Math.sin(a) * 100, y + (random() - 0.5) * 30, z + Math.cos(a) * 100].map((v) => +v.toFixed(2)))
}
const chrome = launchChrome({ port: PORT, profile: 'claude-sight-profile', lifetimeSec: 1500, args: ['--window-size=900,600', '--use-angle=metal'] }), tab = await Page.attach(PORT, chrome)
await tab.send('Page.addScriptToEvaluateOnNewDocument', { source: `(${hook})(${STEP})` })
const went = await tab.send('Page.navigate', { url: `${origin}/${page}?w=all&cam=${spots[0].join(',')}` })
if (went.errorText) throw new Error(`${page}: ${went.errorText}`)
const until = async (what, ms) => { const t = Date.now(); while (!(await tab.evaluate(what).catch(() => false))) { if (Date.now() - t > ms) throw new Error(`${page}: not in ${ms / 1000} s: ${what}`); await sleep(300) } }
await until('window.__idle === true', 300000)
await until('/draw calls/.test(document.body.innerText)', 60000); await sleep(2000) // the readout is written anew twice a second
const hud = await tab.evaluate('document.body.innerText')
check(!/sight\.bin/.test(hud), 'the page took up the bake', hud.match(/.*sight\.bin.*/)?.[0])
const rows = []
for (const s of spots) {
  await tab.evaluate(`window.__shot = false; window.__cam(${s.join(',')})`)
  await until('window.__shot === true', 90000)
  let r = null
  for (let i = 0; i < 4 && !(r?.still === 0); i++) { await sleep(400); r = await tab.evaluate('window.__compare()') }
  rows.push({ s, ...r })
  if (process.env.VERBOSE) console.log(JSON.stringify(rows.at(-1)))
}
chrome.kill()
const steady = rows.filter((r) => r.still === 0), mid = (f) => steady.map(f).sort((a, b) => a - b)[steady.length >> 1], at = (r) => `${origin}/${page}?w=all&cam=${r.s.join(',')}`
check(steady.length >= 0.8 * rows.length && steady.every((r) => r.seen > 8), 'views held still to be compared', `${steady.length} of ${rows.length}`)
for (const [k, name] of [['boxes', 'leaving out what is outside the view'], ['both', 'and what is behind hills']]) { const bad = steady.filter((r) => r[k] > LOST).sort((a, b) => b[k] - a[k]); check(!bad.length, `${name} changes no picture`, bad.slice(0, 5).map((r) => `${r[k]} px at ${at(r)}`).join('; ')) }
const say = (r) => r.counts.map((c) => `${(c.tris / 1000).toFixed(0)}k tris in ${c.calls} calls`).join(' -> ')
console.log(`  the whole frame, drawing all -> boxes -> and hills: the first view ${say(rows[0])}; the median view ${say({ counts: [0, 1, 2].map((i) => ({ tris: mid((r) => r.counts[i].tris), calls: mid((r) => r.counts[i].calls) })) })}`)
check(mid((r) => r.counts[1].calls) < mid((r) => r.counts[0].calls), 'the boxes leave some out')
check(mid((r) => r.counts[2].calls) < mid((r) => r.counts[1].calls), 'and the hills more')
console.log(failures ? `${failures} FAILED` : 'all ok')
process.exit(failures ? 1 : 0)
