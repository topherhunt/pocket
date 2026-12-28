// The battle simulator in a real browser: sight, the ring, the panel under the mouse, a round, fleeing and the chase, the faint, and every move's effect. Needs a dev server (BASE, default http://localhost:6271).
// It runs as four parts side by side, each in its own Chrome: `battle`, the moves in two halves, `moves0` and `moves1`, and the page that previews the effects, `preview`. Name one to run it alone.
import { spawn } from 'node:child_process'
import { launchChrome } from '../tmp/headless-chrome.mjs'
import { Page, sleep } from './lib/cdp.mjs'

const part = process.argv[2]
if (!part) {
  const runs = ['battle', 'moves0', 'moves1', 'preview'].map((name) => new Promise((go) => {
    const child = spawn(process.execPath, [import.meta.filename, name], { stdio: ['ignore', 'pipe', 'inherit'] })
    let out = ''
    child.stdout.on('data', (b) => { out += b })
    child.on('close', (code) => { console.log(`${name}\n${out.trimEnd()}`); go(code) })
  }))
  const codes = await Promise.all(runs)
  process.exit(codes.some(Boolean) ? 1 : 0)
}
if (!['battle', 'moves0', 'moves1', 'preview'].includes(part)) throw new Error(`no part called ${part}`)

const BASE = process.env.BASE ?? 'http://localhost:6271', port = 9400 + (process.pid % 90)
const chrome = launchChrome({ port, profile: `battle-check-${port}`, args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio'], lifetimeSec: 200 })
let bad = 0
const ok = (name, pass, got) => { if (!pass) bad++; console.log(`  ${pass ? 'ok   ' : 'FAIL '} ${name}${pass ? '' : `: ${JSON.stringify(got)}`}`) }
const page = await Page.attach(port, chrome)
await page.send('Emulation.setDeviceMetricsOverride', { width: 1200, height: 750, deviceScaleFactor: 1, mobile: false })
await page.send('Page.navigate', { url: `${BASE}/${part === 'preview' ? 'battle-effects.html?hold' : 'battle.html'}` })
for (let i = 0; i < 120 && !(await page.evaluate("document.body?.classList.contains('qa-ready')")); i++) await sleep(250)
// The page's own clock is stopped: the check steps it, 30 to the second, and draws nothing in between.
const run = (js) => page.evaluate(`(async () => { const b = battle, d = b.director, mc = new MessageChannel()
  const tick = () => new Promise((r) => { mc.port1.onmessage = r; mc.port2.postMessage(0) })
  const run = async (s) => { for (let i = 0; i < s * 30; i++) { b.step(1 / 30); await tick() } }
  const until = async (f, most = 30) => { let i = 0; for (; i < most * 30 && !f(); i++) { b.step(1 / 30); await tick() } if (!f()) throw new Error('never: ' + f); return i / 30 }
  const ready = () => until(() => d.onPress && b.panel.mesh.visible)
  ${js} })()`)
/** Clicks the panel's button `id` with the mouse, where it is on the screen. */
async function click(id) {
  const at = await run(`await run(0.8); b.scene.updateMatrixWorld(true); const p = b.panel, k = p.buttons.find((o) => o.id === '${id}'); if (!k) throw new Error('no button ${id}: ' + p.buttons.map((o) => o.id))
    const [x, y, w, h] = k.at, v = p.spot(x + w / 2, y + h / 2)
    p.mesh.localToWorld(v).project(b.camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]`)
  for (const type of ['mousePressed', 'mouseReleased']) await page.send('Input.dispatchMouseEvent', { type, x: at[0], y: at[1], button: 'left', clickCount: 1 })
}
const guard = async (name, f) => { try { await f() } catch (e) { ok(name, false, String(e).slice(0, 700)) } }

if (part !== 'preview') await run("b.renderer.setAnimationLoop(null); localStorage.removeItem('battle-beaten'); d.beaten.clear(); document.querySelector('#fold').click()")

if (part === 'battle') {
await guard('sight', async () => {
  const far = await run('await run(3); return [d.state, d.sight, Math.hypot(d.foe.x - b.player.x, d.foe.z - b.player.z)]')
  ok('a creature out of sight goes on roaming', far[0] === 'roam' && far[2] > 10, far)
  const met = await run("for (let i = 0; i < 80 && d.state === 'roam'; i++) { const dx = d.foe.x - b.player.x, dz = d.foe.z - b.player.z, l = Math.hypot(dx, dz); if (l > 3) { b.player.x += dx / l * 0.6; b.player.z += dz / l * 0.6 } await run(0.15) } const seen = Math.hypot(d.foe.x - b.player.x, d.foe.z - b.player.z), from = d.now; await until(() => d.state === 'battle'); return [seen, d.now - from, b.sound.played.includes('/sounds/creatures/greypup.mp3')]")
  ok('it sees her once she is within its sight, calls, and is on her within 7 s', met[0] <= 18 && met[1] < 7 && met[2], met)
})

await guard('a battle', async () => {
  const o = await run("await ready(); return { ring: b.ring.band.visible && b.ring.sparks.visible, r: d.arena.r, warp: b.sound.played.includes('warp'), tiles: b.panel.model.tiles.length, title: b.panel.model.title, elements: b.panel.model.tiles.map((t) => t.elements.join('+')) }")
  ok('the ring is 10 m across, with sparks, and the panel offers the six', o.ring && o.r === 5 && o.warp && o.tiles === 6 && o.title === 'Choose Your Creature!', o)
  ok('each tile names its elements', o.elements[0] === 'Water' && o.elements.every(Boolean), o.elements)
  await click('creature:own0')
  const s = await run("await until(() => d.own); const small = d.own.grow; await ready(); return { form: d.own.form, small, grow: d.own.grow, kind: b.panel.model.kind, edges: b.panel.model.moves.map((m) => m.edge), hum: b.sound.played.includes('hum') }")
  ok('one click sends that creature out, growing to its size', s.form === 'Brookrunner' && s.small < 0.1 && s.grow === 1 && s.hum && s.kind === 'moves', s)
  ok('nothing is marked strong or weak against a kind she has not beaten', s.edges.every((e) => e === null), s.edges)
  const clear = await run("b.scene.updateMatrixWorld(true); const g = b.panel.mesh.geometry.parameters, V = b.panel.mesh.position, x = (v) => v.clone().project(b.camera).x, right = Math.max(...[-1, 1].map((k) => x(b.panel.mesh.localToWorld(V.clone().set(k * g.width / 2, 0, 0))))); return [right, x(d.foe.heart), x(d.own.heart)]")
  ok('the panel hides neither creature, and hers is to its right', clear[0] < clear[1] - 0.05 && clear[1] < clear[2] && clear[2] < 1, clear)
  const faces = await run("const V = b.panel.mesh.position, was = V.clone(), at = [b.player.x, b.player.z], off = []; for (const a of [0.8, 2.2, 3.8, 5.4]) { b.player.x = V.x + 2 * Math.cos(a); b.player.z = V.z + 2 * Math.sin(a); await run(1); const n = b.panel.mesh.getWorldDirection(V.clone()), e = b.camera.getWorldPosition(V.clone()).sub(V); off.push(Math.abs(Math.atan2(n.x * e.z - n.z * e.x, n.x * e.x + n.z * e.z))) } [b.player.x, b.player.z] = at; await run(1); return [Math.max(...off), V.distanceTo(was)]")
  ok('the panel keeps its place and turns to face her wherever she stands', faces[0] < 0.03 && faces[1] === 0, faces)
  await click('move:surge')
  const r = await run("await until(() => d.busy); let wave = false; const foe = d.barsOf('foe').hp, from = d.now; while (d.busy) { await run(0.1); wave ||= !!b.scene.getObjectByName('fx-wave').visible } const c = d.fight.creatures; return { wave, s: d.now - from, bars: [d.barsOf('foe').hp, d.barsOf('me').hp], real: [c.get('foe').hp, c.get('own0').hp], sounds: b.sound.played.slice(-12), events: d.events.map((e) => e.type) }")
  ok('the wave rolls and is heard, and a round takes 4 to 13 s', r.wave && r.sounds.includes('surge') && r.s > 4 && r.s < 13, r)
  const log = await run("await ready(); return b.panel.log.map((l) => [l.parts.join(' '), l.mine])")
  ok('the log tells what each did, newest first', log.length >= 2 && log.length <= 4 && log.some(([t, mine]) => mine && t.startsWith('Brookrunner used Surge! ')) && log.some(([t, mine]) => !mine && t.startsWith('Greypup ')), log)
  const four = await run("for (let i = 0; i < 2 && b.panel.model.kind === 'moves'; i++) { d.press('defend'); await until(() => d.busy); await until(() => !d.busy); await ready() } return b.panel.log.map((l) => l.parts.join(' '))")
  ok('and keeps only the last four', four.length === 4 && four.some((t) => t.startsWith('Brookrunner defends')) && !four.some((t) => /undefined|NaN/.test(t)), four)
  ok("the bars end the round at the creatures' health", r.bars[0] === r.real[0] && r.bars[1] === r.real[1], r)
})

await guard('a ring that holds', async () => {
  const h = await run("await ready(); d.forced = true; const a = d.arena, at = [b.player.x, b.player.z], far = () => Math.hypot(b.player.x - a.x, b.player.z - a.z), out = (m) => { b.player.x = a.x - a.axis.x * (a.r + m); b.player.z = a.z - a.axis.z * (a.r + m) }; out(0.5); await run(0.1); const mid = far(); await run(0.5); const forced = [mid, far(), b.overlay.red, d.out, b.sound.played.includes('yank')]; d.forced = false; d.barsOf('me').status = ['root']; out(0.5); await run(0.6); const rooted = far(); d.barsOf('me').status = []; [b.player.x, b.player.z] = at; await run(0.3); return { r: a.r, forced, rooted, state: d.state }")
  ok('a ring that holds her pulls her back inside at once, with no countdown', h.forced[0] < h.r + 0.5 && h.forced[1] < h.r - 0.3 && h.forced[2] === 0 && h.forced[3] === 0 && h.forced[4] && h.rooted < h.r - 0.3 && h.state === 'battle', h)
})

await guard('fleeing', async () => {
  const out = (s, more) => run(`await ready(); d.chase = 1; const a = d.arena, at = [b.player.x, b.player.z]; b.player.x = a.x - a.axis.x * (a.r + 1.5); b.player.z = a.z - a.axis.z * (a.r + 1.5); await run(${s}); ${more}`)
  const back = await out(2.2, 'const n = d.out, red = b.overlay.red; [b.player.x, b.player.z] = at; await run(0.3); return [n, red, d.out, b.overlay.red, d.state]')
  ok('outside the ring the count runs and the view reddens; stepping back in stops both', back[0] > 2 && back[1] > 0.4 && back[2] === 0 && back[3] === 0 && back[4] === 'battle', back)
  const c = await out(5.3, "const s = d.state; await until(() => d.state === 'battle'); await ready(); return [s, d.fight.creatures.get('foe').advantage ?? d.fight.advantage, b.panel.model.kind]")
  ok('after five seconds she has fled, and a chaser catches her with the advantage', c[0] === 'fled' && c[1]?.attacks === 2 && c[2] === 'choose', c)
})

await guard('the faint', async () => {
  const f = await run("d.press('creature:own0'); await until(() => d.own); await ready(); d.fight.creatures.get('own0').hp = 42; let tries = 0; while (d.foe && d.foe.now.name !== 'knockdown' && tries++ < 6) { d.fight.creatures.get('foe').hp = 1; d.press('move:splash'); await until(() => (d.foe && d.foe.now.name === 'knockdown') || (d.onPress && !d.busy)); if (b.panel.model?.kind === 'choose') throw new Error('hers was beaten') } const from = d.now; await until(() => d.foe?.now.name === 'run'); const lay = d.now - from; await until(() => d.state === 'roam'); return [lay, d.ring.want, [...d.beaten], d.fight]")
  ok('a beaten creature lies still, then gets up and runs off, and the ring goes', f[0] > 2.5 && f[0] < 6.5 && f[1] === 0 && f[2].includes('Greypup') && f[3] === null, f)
  const e = await run("d.beaten.add('Sproutfawn'); d.reset({ six: d.setup.six, wild: { form: 'Sproutfawn', level: 11 } }); await run(0.2); d.cut(d.come); await ready(); d.press('creature:own2'); await until(() => d.own); await ready(); return b.panel.model.moves.map((m) => [m.name, m.element, m.edge])")
  ok('against a kind she has beaten, Fire is marked strong on Flora', e.some((m) => m[1] === 'Fire' && m[2] === 'strong'), e)
})

} else if (part === 'preview') await guard('the preview page', async () => {
  const p = await page.evaluate(`(async () => { const tick = () => new Promise((r) => setTimeout(r)), on = [...document.querySelectorAll('#pairs button:not(:disabled)')], names = [], dull = []
    for (const b of on) { b.click(); let most = 0; for (let i = 0; i < 60; i++) { effects.step(1 / 20); most = Math.max(most, effects.cost().triangles); if (i === 24) effects.render(); if (i % 10 === 0) await tick() } names.push(document.querySelector('.qa-name').textContent); if (!(most > 0 && most < 12000)) dull.push([b.dataset.pair, most]) }
    const head = document.querySelector('#pairs th canvas').getBoundingClientRect().top - document.querySelector('.bar').getBoundingClientRect().bottom
    return { n: on.length, named: new Set(names.map((s) => s.split(':')[0])).size, dull, head } })()`)
  ok(`each of the ${p.n} pairs has a button that plays its effect`, p.n === 34 && p.named === 34 && p.dull.length === 0, p)
  ok('the table stands clear of the bar', p.head >= 0, p.head)
}); else await guard('every move', async () => {
  await run("d.cut(d.come); await ready(); d.press('creature:own0'); await until(() => d.own); await ready()")
  const [n, most, worst] = await run(`let n = 0, most = 0, worst = ''; for (const [i, o] of [...document.querySelector('#move').options].entries()) if (i % 2 === ${part.slice(-1)}) for (const back of [false, true]) { const p = d.demo(o.value, null, back); let done = false; p.then(() => { done = true }); for (let i = 0; i < 100 && !done; i++) { b.step(1 / 12); const c = b.scene.children.filter((o) => o.name.startsWith('fx-') && o.visible).length; if (c > most) { most = c; worst = o.value } await tick() } if (!done) throw new Error(o.value + ' never ended'); n++ } return [n, most, worst]`)
  ok(`each move plays through, from either side (${n})`, n >= 108, n)
  const cries = await run("const c = b.sound.call; let n = 0; b.sound.call = () => { n++ }; const hp = d.hpAt; d.hpAt = () => 40; for (let i = 0; i < 40; i++) d.react(d.ownId, 0, { x: 1, z: 0 }); d.hpAt = hp; b.sound.call = c; return n")
  ok(`a creature cries out on about half the blows it takes (${cries} of 40)`, cries >= 8 && cries <= 32, cries)
  const rates = await run("const at = d.own.heart, out = []; for (let i = 0; i < 12; i++) { b.sound.play('blow', at); out.push(b.sound.strayed.get('blow')) } b.sound.play('tick'); return { out, tick: b.sound.strayed.has('tick') }")
  ok('a sound in the world never plays twice running at much the same rate, and the panel\'s never strays', rates.out.every((r, i) => Math.abs(r) <= 1 && (i === 0 || Math.abs(r - rates.out[i - 1]) >= 0.4)) && !rates.tick, rates)
  const draws = await run("d.demo('surge', null, false); await run(1); b.renderer.info.reset(); b.renderer.render(b.scene, b.camera); return b.renderer.info.render.calls")
  ok(`an effect draws in three calls at most (${most}, ${worst}; the whole view with the wave ${draws})`, most <= 3 && draws < 90, [most, worst, draws])
})
const errors = page.errors()
ok('no errors on the page', errors.length === 0, errors.map((e) => String(e).slice(0, 400)))
console.log(bad ? `${bad} FAILED` : 'all ok')
process.exit(bad ? 1 : 0)
