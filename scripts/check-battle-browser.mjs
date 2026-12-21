// The battle simulator in a real browser: sight, the ring, the panel under the mouse, a round, fleeing and the chase, the faint, and every move's effect. Needs a dev server (BASE, default http://localhost:6271).
import { launchChrome } from '../tmp/headless-chrome.mjs'
import { Page, sleep } from './lib/cdp.mjs'

const BASE = process.env.BASE ?? 'http://localhost:6271', port = 9400 + (process.pid % 90)
const chrome = launchChrome({ port, profile: `battle-check-${port}`, args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio'], lifetimeSec: 150 })
let bad = 0
const ok = (name, pass, got) => { if (!pass) bad++; console.log(`  ${pass ? 'ok   ' : 'FAIL '} ${name}${pass ? '' : `: ${JSON.stringify(got)}`}`) }
const page = await Page.attach(port, chrome)
await page.send('Emulation.setDeviceMetricsOverride', { width: 1200, height: 750, deviceScaleFactor: 1, mobile: false })
await page.send('Page.navigate', { url: `${BASE}/battle.html` })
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
    const g = p.mesh.geometry.parameters, [x, y, w, h] = k.at, v = p.mesh.position.clone().set(((x + w / 2) / 1024 - 0.5) * g.width, (0.5 - (y + h / 2) / 720) * g.height, 0)
    p.mesh.localToWorld(v).project(b.camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]`)
  for (const type of ['mousePressed', 'mouseReleased']) await page.send('Input.dispatchMouseEvent', { type, x: at[0], y: at[1], button: 'left', clickCount: 1 })
}
const guard = async (name, f) => { try { await f() } catch (e) { ok(name, false, String(e).slice(0, 700)) } }

await run("b.renderer.setAnimationLoop(null); localStorage.removeItem('battle-beaten'); d.beaten.clear(); document.querySelector('#fold').click()")

await guard('sight', async () => {
  const far = await run('await run(3); return [d.state, d.sight, Math.hypot(d.foe.x - b.player.x, d.foe.z - b.player.z)]')
  ok('a creature out of sight goes on roaming', far[0] === 'roam' && far[2] > 10, far)
  const met = await run("for (let i = 0; i < 80 && d.state === 'roam'; i++) { const dx = d.foe.x - b.player.x, dz = d.foe.z - b.player.z, l = Math.hypot(dx, dz); if (l > 3) { b.player.x += dx / l * 0.6; b.player.z += dz / l * 0.6 } await run(0.15) } const seen = Math.hypot(d.foe.x - b.player.x, d.foe.z - b.player.z), from = d.now; await until(() => d.state === 'battle'); return [seen, d.now - from, b.sound.played.includes('/sounds/creatures/greypup.mp3')]")
  ok('it sees her once she is within its sight, calls, and is on her within 7 s', met[0] <= 18 && met[1] < 7 && met[2], met)
})

await guard('a battle', async () => {
  const o = await run("await ready(); return { ring: b.ring.band.visible && b.ring.sparks.visible, r: d.arena.r, warp: b.sound.played.includes('warp'), tiles: b.panel.model.tiles.length, title: b.panel.model.title }")
  ok('the ring is 10 m across, with sparks, and the panel offers the six', o.ring && o.r === 5 && o.warp && o.tiles === 6 && o.title === 'Choose Your Creature!', o)
  await click('creature:own0')
  const s = await run("await until(() => d.own); const small = d.own.grow; await ready(); return { form: d.own.form, small, grow: d.own.grow, kind: b.panel.model.kind, edges: b.panel.model.moves.map((m) => m.edge), hum: b.sound.played.includes('hum') }")
  ok('one click sends that creature out, growing to its size', s.form === 'Brookrunner' && s.small < 0.1 && s.grow === 1 && s.hum && s.kind === 'moves', s)
  ok('nothing is marked strong or weak against a kind she has not beaten', s.edges.every((e) => e === null), s.edges)
  const clear = await run("b.scene.updateMatrixWorld(true); const g = b.panel.mesh.geometry.parameters, V = b.panel.mesh.position, x = (v) => v.clone().project(b.camera).x, right = Math.max(...[-1, 1].map((k) => x(b.panel.mesh.localToWorld(V.clone().set(k * g.width / 2, 0, 0))))); return [right, x(d.foe.heart), x(d.own.heart)]")
  ok('the panel hides neither creature, and hers is to its right', clear[0] < clear[1] - 0.05 && clear[1] < clear[2] && clear[2] < 1, clear)
  await click('move:surge')
  const r = await run("await until(() => d.busy); let wave = false; const foe = d.barsOf('foe').hp, from = d.now; while (d.busy) { await run(0.1); wave ||= !!b.scene.getObjectByName('fx-wave').visible } const c = d.fight.creatures; return { wave, s: d.now - from, bars: [d.barsOf('foe').hp, d.barsOf('me').hp], real: [c.get('foe').hp, c.get('own0').hp], sounds: b.sound.played.slice(-12), events: d.events.map((e) => e.type) }")
  ok('the wave rolls and is heard, and a round takes 4 to 13 s', r.wave && r.sounds.includes('surge') && r.s > 4 && r.s < 13, r)
  ok("the bars end the round at the creatures' health", r.bars[0] === r.real[0] && r.bars[1] === r.real[1], r)
})

await guard('fleeing', async () => {
  const out = (s, more) => run(`await ready(); d.chase = 1; const a = d.arena, at = [b.player.x, b.player.z]; b.player.x = a.x - a.axis.x * (a.r + 1.5); b.player.z = a.z - a.axis.z * (a.r + 1.5); await run(${s}); ${more}`)
  const back = await out(2.2, 'const n = d.out, red = b.overlay.red; [b.player.x, b.player.z] = at; await run(0.3); return [n, red, d.out, b.overlay.red, d.state]')
  ok('outside the ring the count runs and the view reddens; stepping back in stops both', back[0] > 2 && back[1] > 0.4 && back[2] === 0 && back[3] === 0 && back[4] === 'battle', back)
  const c = await out(5.3, "const s = d.state; await until(() => d.state === 'battle'); await ready(); return [s, d.fight.creatures.get('foe').advantage ?? d.fight.advantage, b.panel.model.kind]")
  ok('after five seconds she has fled, and a chaser catches her with the advantage', c[0] === 'fled' && c[1]?.attacks === 2 && c[2] === 'choose', c)
})

await guard('the faint', async () => {
  const f = await run("d.press('creature:own0'); await until(() => d.own); await ready(); d.fight.creatures.get('own0').hp = 42; let tries = 0; while (d.foe && d.foe.now.name !== 'faint' && tries++ < 6) { d.fight.creatures.get('foe').hp = 1; d.press('move:splash'); await until(() => (d.foe && d.foe.now.name === 'faint') || (d.onPress && !d.busy)); if (b.panel.model?.kind === 'choose') throw new Error('hers was beaten') } const from = d.now; await until(() => d.foe?.now.name === 'run'); const lay = d.now - from; await until(() => d.state === 'roam'); return [lay, d.ring.want, [...d.beaten], d.fight]")
  ok('a beaten creature lies still, then gets up and runs off, and the ring goes', f[0] > 2.5 && f[0] < 6.5 && f[1] === 0 && f[2].includes('Greypup') && f[3] === null, f)
  const e = await run("d.beaten.add('Sproutfawn'); d.reset({ six: d.setup.six, wild: { form: 'Sproutfawn', level: 11 } }); await run(0.2); d.cut(d.come); await ready(); d.press('creature:own2'); await until(() => d.own); await ready(); return b.panel.model.moves.map((m) => [m.name, m.element, m.edge])")
  ok('against a kind she has beaten, Fire is marked strong on Flora', e.some((m) => m[1] === 'Fire' && m[2] === 'strong'), e)
})

await guard('every move', async () => {
  const n = await run("let n = 0; for (const o of document.querySelector('#move').options) for (const back of [false, true]) { const p = d.demo(o.value, null, back); let done = false; p.then(() => { done = true }); for (let i = 0; i < 100 && !done; i++) { b.step(1 / 12); await tick() } if (!done) throw new Error(o.value + ' never ended'); n++ } return n")
  ok(`each move plays through, from either side (${n})`, n >= 60, n)
  const draws = await run("d.demo('surge', null, false); await run(1); b.renderer.info.reset(); b.renderer.render(b.scene, b.camera); const all = b.renderer.info.render.calls; const fx = ['fx-wave', 'fx-shards'].filter((k) => b.scene.getObjectByName(k).visible).length; return [all, fx]")
  ok(`an effect draws in three calls at most (${draws[1]}; the whole view ${draws[0]})`, draws[1] <= 3 && draws[0] < 90, draws)
})
const errors = page.errors()
ok('no errors on the page', errors.length === 0, errors.map((e) => String(e).slice(0, 400)))
console.log(bad ? `${bad} FAILED` : 'all ok')
process.exit(bad ? 1 : 0)
