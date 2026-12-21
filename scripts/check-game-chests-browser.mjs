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
await waitFor(() => ev('(() => { const g = __game, p = g.play.game.player; return g.world.idle() && Math.hypot(p.x - T.chest.x, p.z - T.chest.z) < 2 && g.scene.getObjectByName("qa-chests").children[0].count > 0 })()'), 90000)
const setup = await ev(`(() => {
  const g = __game, group = g.scene.getObjectByName('qa-chests'), lids = group.children.find((c) => c.isInstancedMesh)
  const m = new T.THREE.Matrix4(); let i = 0, best = Infinity
  T.poseOf = () => { let at = null; best = Infinity; for (let k = 0; k < lids.count; k++) { lids.getMatrixAt(k, m); const d = Math.hypot(m.elements[12] - T.chest.x, m.elements[14] - T.chest.z); if (d < best) { best = d; at = m.clone() } } return at }
  const shut = T.poseOf(), e = shut.elements
  T.shut = shut
  T.yaw = Math.atan2(e[8], e[10])
  // A point in the shut lid's frame: x across, y up and z forward from the hinge.
  T.at = (x, y, z) => new T.THREE.Vector3(x, y, z).applyMatrix4(T.shut)
  T.angle = () => { const q = T.poseOf().elements, up = q[5]; return Math.acos(Math.max(-1, Math.min(1, up))) * 180 / Math.PI }
  T.look = () => { const eye = T.at(0.35, 1.05, 1.35), to = T.at(0, -0.12, 0.3); g.camera.updateMatrixWorld(true); const cam = new T.THREE.PerspectiveCamera(50, 900 / 640, 0.05, 2000); cam.position.copy(eye); cam.lookAt(to); cam.updateMatrixWorld(true); return cam }
  T.draw = () => { g.renderer.render(g.scene, T.look()) }
  T.hand = new T.THREE.Object3D()
  g.scene.add(T.hand)
  T.step = (p, pressed, n = 1) => { T.hand.position.copy(p); T.hand.updateMatrixWorld(true); for (let k = 0; k < n; k++) g.play.update(1 / 72, { select: false, aimNode: null, hands: [{ id: 'right', node: T.hand, pressed }] }) }
  g.renderer.setAnimationLoop(null)
  return { d: best, angle: T.angle(), calls: group.children.length, held: g.play.game.chests.holds(T.chest) }
})()`)
check(setup.d < 0.6 && setup.angle < 1 && setup.held === null, 'the chest stands shut where the game says one is', JSON.stringify(setup))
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
const mid = await ev('({ angle: T.angle(), held: __game.play.game.chests.holds(T.chest) })')
check(Math.abs(mid.angle - 60) < 2, 'the lid follows the hand that holds it', `${mid.angle.toFixed(1)} degrees`)
check(mid.held !== null && mid.held.length > 0, 'lifting it opens the chest', JSON.stringify(mid.held))
await view('02-lifting')
await ev(`T.step(${arc(60)}, false, 90)`)
const open = await ev('T.angle()')
check(open > 100, 'let go past the middle, it falls open', `${open.toFixed(1)} degrees`)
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
const said = await ev('(() => { T.step(T.at(0.1, 0.35, 0.5), false); return { panel: __game.play.ui.panel.visible, meshes: __game.scene.getObjectByName("qa-chests").children.length } })()')
check(said.panel && said.meshes === 2, 'let go, it leaves her hand for the backpack and the panel names it', JSON.stringify(said))

// ---- the lid again: shut by hand, then lifted by E
await clear()
await ev(`T.step(${arc(110)}, false); T.step(${arc(110)}, true)`)
for (let d = 105; d >= 0; d -= 5) await ev(`T.step(${arc(d)}, true)`)
await ev(`T.step(${arc(0)}, false, 40)`)
check((await ev('T.angle()')) < 1, 'pushed down, the lid shuts over what is left', `${(await ev('T.angle()')).toFixed(1)} degrees`)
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
