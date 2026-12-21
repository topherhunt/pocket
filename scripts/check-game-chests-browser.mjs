// Treasure chests in the real game in a browser (design/pocket/systems/economy.md §Treasure chests): a hand lifts the lid by its trigger, the things lie inside and are taken one by one, and E does the same at a desk. Drives world/chests.js with made-up hands; tmp/chests/*.png are for the eye.
//
//   node scripts/check-game-chests-browser.mjs      (GAME_URL=http://localhost:6271 uses a running dev server)

import { spawn } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { launchChrome } from '../tmp/headless-chrome.mjs'
import { Page, sleep } from './lib/cdp.mjs'

const ROOT = resolve(import.meta.dirname, '..'), SHOTS = resolve(ROOT, 'tmp/chests')
const PORT = 5499, CDP_PORT = 9499, BASE = process.env.GAME_URL ?? `http://127.0.0.1:${PORT}`
let failures = 0
const check = (ok, label, detail = '') => { if (!ok) failures++; console.log(`${ok ? '  ok  ' : ' FAIL '} ${label}${detail ? `   ${detail}` : ''}`) }
const waitFor = async (fn, ms) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return true; await sleep(150) } return false }
mkdirSync(SHOTS, { recursive: true })

const children = []
process.on('exit', () => { for (const c of children) c.kill() })
if (process.env.GAME_URL === undefined) children.push(spawn('node', ['node_modules/vite/bin/vite.js', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore', env: { ...process.env, POCKET_HTTP: '1' } }))
if (!(await waitFor(() => fetch(`${BASE}/`).then((r) => r.ok, () => false), 60000))) throw new Error('vite did not come up')
const chrome = launchChrome({ port: CDP_PORT, profile: 'claude-chests-profile', lifetimeSec: 420 })
children.push(chrome)
const page = await Page.attach(CDP_PORT, chrome), ev = (js) => page.evaluate(js)
await page.send('Page.bringToFront')
await page.send('Emulation.setDeviceMetricsOverride', { width: 900, height: 640, deviceScaleFactor: 1, mobile: false })
const shot = async (name) => writeFileSync(resolve(SHOTS, `${name}.png`), Buffer.from((await page.send('Page.captureScreenshot', { format: 'png' })).data, 'base64'))
const key = async () => { for (const type of ['keyDown', 'keyUp']) await page.send('Input.dispatchKeyEvent', { type, code: 'KeyE', key: 'e', windowsVirtualKeyCode: 69 }) }

await page.send('Page.navigate', { url: `${BASE}/?save=off` })
if (!(await waitFor(() => ev('window.__game !== undefined && __game.play !== null && __game.fade.state === "clear"').catch(() => false), 240000))) throw new Error(`the game did not boot: ${JSON.stringify(page.events.slice(-3)).slice(0, 600)}`)

// She stands a metre and a half before the opening room's first chest, looking into it.
await ev(`(async () => {
  const g = __game, { game } = g.play, near = game.chests.near(g.rig.position.x, g.rig.position.z, 4000).filter((c) => c.key[2] === 0)
  const layout = await import('/src/game/play/chest-layout.js'), chest = near[0]
  window.T = { chest, layout, THREE: (await import('/src/three-instance.js')).default }
  game.surveying = true // nothing wild and no trainer comes at her, so the panel and the E key are the chest's
  g.player.teleportTo(chest.x + 1.2, chest.z + 0.9)
})()`)
await waitFor(() => ev('(() => { const g = __game, p = g.play.game.player; return g.world.idle() && Math.hypot(p.x - T.chest.x, p.z - T.chest.z) < 2 && g.scene.getObjectByName("qa-chests").children.length > 1 })()'), 90000)
const setup = await ev(`(() => {
  const g = __game, group = g.scene.getObjectByName('qa-chests'), lids = group.children.find((c) => c.isInstancedMesh)
  // The lid's pose as it is drawn: its instance's while it moves, else solved from three of its corners in the merged mesh, which starts with the nearest chest's lid.
  const own = lids.geometry.getAttribute('position'), V = (a, i) => new T.THREE.Vector3().fromBufferAttribute(a, i)
  const best = (f) => { let at = 0; for (let i = 1; i < own.count; i++) if (f(V(own, i)) > f(V(own, at))) at = i; return at }
  const a = 0, b = best((p) => p.distanceTo(V(own, a))), c = best((p) => p.sub(V(own, a)).cross(V(own, b).sub(V(own, a))).length())
  const corner = (at) => { const o = V(at, a), u = V(at, b).sub(o), w = V(at, c).sub(o); return new T.THREE.Matrix4().makeBasis(u, w, u.clone().cross(w)).setPosition(o) }
  T.poseOf = () => {
    const m = new T.THREE.Matrix4()
    if (lids.count > 0) { lids.getMatrixAt(0, m); return m }
    return m.multiplyMatrices(corner(group.children.find((c) => c !== lids).geometry.getAttribute('position')), corner(own).invert())
  }
  T.shut = T.poseOf()
  // A point in the shut lid's frame: x across, y up and z forward from the hinge.
  T.at = (x, y, z) => new T.THREE.Vector3(x, y, z).applyMatrix4(T.shut)
  T.angle = () => { const q = T.poseOf().elements; return Math.atan2(q[9], q[5]) * 180 / Math.PI }
  T.look = () => { const eye = T.at(0.35, 1.05, 1.35), to = T.at(0, -0.12, 0.3); g.camera.updateMatrixWorld(true); const cam = new T.THREE.PerspectiveCamera(50, 900 / 640, 0.05, 2000); cam.position.copy(eye); cam.lookAt(to); cam.updateMatrixWorld(true); return cam }
  T.draw = () => { g.renderer.render(g.scene, T.look()) }
  T.calls = () => { const { info } = g.renderer, auto = info.autoReset; info.autoReset = false; info.reset(); g.renderer.render(group, T.look()); info.autoReset = auto; return info.render.calls }
  T.hand = new T.THREE.Object3D()
  g.scene.add(T.hand)
  T.step = (p, pressed, n = 1) => { T.hand.position.copy(p); T.hand.updateMatrixWorld(true); for (let k = 0; k < n; k++) g.play.update(1 / 72, { select: false, aimNode: null, hands: [{ id: 'right', node: T.hand, pressed }] }) }
  g.renderer.setAnimationLoop(null)
  return { d: Math.hypot(T.shut.elements[12] - T.chest.x, T.shut.elements[14] - T.chest.z), angle: T.angle(), calls: T.calls(), held: g.play.game.chests.holds(T.chest) }
})()`)
check(setup.d < 0.6 && Math.abs(setup.angle) < 1 && setup.held === null, 'the chest stands shut where the game says one is', JSON.stringify(setup))
check(setup.calls === 1, 'shut, every chest in view is one draw call', `${setup.calls}`)
const view = async (name) => { await ev('new Promise((r) => requestAnimationFrame(() => { T.draw(); requestAnimationFrame(() => requestAnimationFrame(r)) }))'); await shot(name) }
// News of her creatures holds the panel until she answers it.
const clear = () => ev(`(() => { for (let k = 0; k < 8; k++) { const at = __game.play.ui.rows().findIndex((r) => r.id === '__good'); if (at < 0 || !__game.play.ui.panel.visible) return k; window.dispatchEvent(new KeyboardEvent('keydown', { key: String(at + 1) })); T.step(T.at(0, 2, 2), false, 2) } throw new Error('the panel never clears') })()`)
await clear()
await view('01-shut')

// ---- by hand: the front edge of the lid, up and back
const R = 0.62
const arc = (deg) => `T.at(0, ${(R * Math.sin(deg * Math.PI / 180)).toFixed(4)}, ${(R * Math.cos(deg * Math.PI / 180)).toFixed(4)})`
await ev(`T.step(${arc(0)}, false); T.step(${arc(0)}, true)`)
for (let d = 5; d <= 60; d += 5) await ev(`T.step(${arc(d)}, true)`)
const mid = await ev('({ angle: T.angle(), calls: T.calls(), held: __game.play.game.chests.holds(T.chest) })')
check(Math.abs(mid.angle - 60) < 2, 'the lid follows the hand that holds it', `${mid.angle.toFixed(1)} degrees`)
check(mid.held !== null && mid.held.length > 0, 'lifting it opens the chest', JSON.stringify(mid.held))
check(mid.calls === 2, 'the lid is a draw call of its own while it moves', `${mid.calls}`)
await view('02-lifting')
await ev(`T.step(${arc(60)}, false, 90)`)
const open = await ev('({ angle: T.angle(), calls: T.calls() })')
check(open.angle > 100 && open.calls === 1, 'let go past the middle, it falls open and is one draw call again', `${open.angle.toFixed(1)} degrees, ${open.calls}`)
await view('03-open')

// ---- one thing, by hand
const took = await ev(`(async () => {
  const { game } = __game.play, purse = () => ({ coins: game.purse.coins, ...game.purse.items }), before = purse(), left = game.chests.holds(T.chest).length
  reach: for (const x of [-0.25, -0.1, 0.05, 0.2]) for (const z of [0.15, 0.3, 0.45]) {
    T.step(T.at(x, -0.1, z), false)
    T.step(T.at(x, -0.1, z), true)
    if (game.chests.holds(T.chest).length < left) break reach
  }
  T.step(T.at(0.1, 0.35, 0.5), true)
  const after = purse(), item = Object.keys(after).find((k) => after[k] !== (before[k] ?? 0))
  return { item, more: after[item] - (before[item] ?? 0), left, now: game.chests.holds(T.chest).length }
})()`)
check(took.now === took.left - 1 && took.more > 0, 'the trigger at a thing takes that one, and it is hers', JSON.stringify(took))
await view('04-in-hand')
const said = await ev('(() => { T.step(T.at(0.1, 0.35, 0.5), false); return { panel: __game.play.ui.panel.visible, calls: T.calls() } })()')
check(said.panel && said.calls === 1, 'let go, it leaves her hand for the backpack and the panel names it', JSON.stringify(said))

// ---- the lid again: shut by hand, then lifted by E
await clear()
await ev(`T.step(${arc(110)}, false); T.step(${arc(110)}, true)`)
for (let d = 105; d >= 0; d -= 5) await ev(`T.step(${arc(d)}, true)`)
await ev(`T.step(${arc(0)}, false, 40)`)
check(Math.abs(await ev('T.angle()')) < 1, 'pushed down, the lid shuts over what is left', `${(await ev('T.angle()')).toFixed(1)} degrees`)
await ev('T.step(T.at(0, 2, 2), false, 200)') // the line of what she took by hand runs out
await clear()
let presses = 0
const left = () => ev('__game.play.game.chests.holds(T.chest).length'), start = await left()
while ((await left()) > 0 && presses < 20) { await key(); presses++; await ev('T.step(T.at(0, 2, 2), false, 60)') }
check(presses === start && (await ev('T.angle()')) > 100, 'E lifts the lid and takes the rest one at a time', `${presses} presses for ${start}`)
check(await ev('__game.play.game.purse.items["builder-relic"] === 1'), 'the room\'s builder relic is in her backpack')
await view('05-empty')
const problems = page.events.filter((e) => e.method === 'Runtime.exceptionThrown').map((e) => e.params.exceptionDetails.exception?.description ?? e.params.exceptionDetails.text)
check(problems.length === 0, 'nothing threw', problems.slice(0, 2).join(' | ').slice(0, 400))

console.log(`  shots ${SHOTS}`)
console.log(failures === 0 ? '\nchests in the browser: ok' : `\n${failures} FAILED`)
process.exit(failures === 0 ? 0 : 1)
