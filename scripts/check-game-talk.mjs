// Talking to the survivor in a real browser (design/pocket/systems/v5-client.md §C): src/game/play/mount.js over the baked package on scripts/lib/play-page.html. Near the survivor the panel offers Talk; E opens his words, a ray select on the panel answers him, a number key opens the Pocket, and walking away closes the panel. No exception or failed request while it runs.
//
//   node scripts/check-game-talk.mjs            the baked package public/world/latest.json names
//   GAME_TALK_PKG=/tmp-dir/ node ...             a package served at that path instead
//
// Starts its own Vite on GAME_TALK_VITE_PORT (default 5489) and a headless Chrome on GAME_TALK_CDP_PORT (default 9489), and kills both.

import { spawn } from 'node:child_process'
import { existsSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { launchChrome } from '../tmp/headless-chrome.mjs'
import { Page, sleep } from './lib/cdp.mjs'

const ROOT = resolve(import.meta.dirname, '..')
const VITE_PORT = Number(process.env.GAME_TALK_VITE_PORT ?? 5489)
const CDP_PORT = Number(process.env.GAME_TALK_CDP_PORT ?? 9489)
const BASE = `http://127.0.0.1:${VITE_PORT}`

let failures = 0
const check = (ok, label, detail = '') => {
  if (!ok) failures++
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${label}${detail ? `   ${detail}` : ''}`)
}
if (!existsSync(resolve(ROOT, 'public/world/latest.json'))) throw new Error('no baked package: public/world/latest.json is missing')

const children = []
process.on('exit', () => { for (const c of children) c.kill() })
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => process.exit(130))
const up = async (url) => { try { return (await fetch(url)).ok } catch { return false } }
const waitFor = async (fn, ms) => {
  const t0 = Date.now()
  while (Date.now() - t0 < ms) { if (await fn()) return true; await sleep(300) }
  return false
}

if (await up(`${BASE}/`)) throw new Error(`port ${VITE_PORT} is in use; set GAME_TALK_VITE_PORT`)
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--port', String(VITE_PORT), '--strictPort', '--host', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore', env: { ...process.env, POCKET_HTTP: '1' } })
children.push(vite)
mkdirSync(resolve(ROOT, 'tmp'), { recursive: true })
try {
  if (!(await waitFor(() => up(`${BASE}/`), 90000))) throw new Error('vite did not come up')
  const chrome = launchChrome({ port: CDP_PORT, profile: 'claude-talk-profile', lifetimeSec: 600 })
  children.push(chrome)
  const page = await Page.attach(CDP_PORT, chrome)
  await page.send('Network.enable')
  await page.send('Emulation.setDeviceMetricsOverride', { width: 960, height: 600, deviceScaleFactor: 1, mobile: false })
  const url = `${BASE}/scripts/lib/play-page.html${process.env.GAME_TALK_PKG === undefined ? '' : `?pkg=${encodeURIComponent(process.env.GAME_TALK_PKG)}`}`
  // A cold Vite pre-bundles dependencies and reloads the page once; take that before judging.
  await page.send('Page.navigate', { url })
  await waitFor(() => page.evaluate('window.__play !== undefined').catch(() => false), 120000)
  page.events.length = 0
  await page.send('Page.navigate', { url })
  const ready = await waitFor(() => page.evaluate('window.__play !== undefined').catch(() => false), 120000)
  check(ready, 'the play page mounts the game over the baked package')
  if (!ready) {
    console.log(page.events.filter((e) => e.method === 'Runtime.exceptionThrown' || e.method === 'Runtime.consoleAPICalled' || e.method === 'Network.loadingFailed').slice(0, 8).map((e) => `${e.method} ${JSON.stringify(e.params.exceptionDetails?.exception?.description ?? e.params).slice(0, 500)}`).join('\n'))
    throw new Error('page did not mount')
  }

  const ev = (code) => page.evaluate(code, true)
  // One game frame: update until a tick lands (the first frames wait for tiles).
  await ev(`window.__frame = async (select = false, aimNode = null) => {
    const { play } = __play, log = play.game.log
    for (let k = 0; k < 600; k++) {
      play.update(0.1, { select, aimNode, hands: [] })
      if (log.length > 0 && log.at(-1).type === 'tick') return k
      await new Promise((r) => setTimeout(r, 25))
    }
    throw new Error('no tick after 600 tries: tiles never arrived')
  }`)
  const frame = (n = 1) => ev(`(async () => { for (let i = 0; i < ${n}; i++) await __frame(); return true })()`)
  const rows = () => ev('__play.play.ui.rows().map((r) => r.id)')
  const shown = () => ev('__play.play.ui.panel.visible')
  const key = (k) => page.send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, text: k }).then(() => page.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k }))

  await frame(3)
  check(await shown() === false, 'at the spawn nobody is in earshot, so there is no panel')
  const sv = await ev('(() => { const p = __play.play.game.host.survivorPlace(); return { x: p.x, z: p.z } })()')
  await ev(`(async () => { Object.assign(__play.pose, { x: ${sv.x + 2}, z: ${sv.z} }); await __frame(); const g = __play.play.game; __play.pose.y = g.ground.surface(${sv.x + 2}, ${sv.z}); await __frame(); return true })()`)
  check(await shown() === true && (await rows()).join() === '__hail,__care', 'within earshot of the survivor the panel offers Talk and the creatures toggle', (await rows()).join())

  await key('e')
await frame()
  const opened = await rows()
  check(opened.includes('answer:come') && opened.includes('__leave'), 'E hails him: the panel lists his answers and Leave', opened.join())
  const said = await ev('__play.play.game.log.filter((e) => e.type === "speak").length')
  check(said === 1, 'the hail is one speak event in the log', `${said}`)

  // A ray from the camera to the answer's row, then the trigger.
  await ev(`(async () => {
    const { play, camera, THREE } = __play, { panel, canvas, size } = play.ui
    const r = play.ui.rows().find((q) => q.id === 'answer:come')
    panel.updateMatrixWorld(true)
    const target = panel.localToWorld(new THREE.Vector3(0, (0.5 - (r.y0 + r.y1) / 2 / canvas.height) * size.h, 0))
    const node = new THREE.PerspectiveCamera()
    node.position.copy(camera.getWorldPosition(new THREE.Vector3()))
    node.lookAt(target)
    node.updateMatrixWorld(true)
    await __frame(true, node)
    await __frame(false, node)
    return true
  })()`)
  const answered = await rows()
  check(answered.includes('open'), 'selecting his answer with the ray hands over the Pocket and offers to open it', answered.join())

  await key(String(answered.indexOf('open') + 1))
await frame()
  const after = await rows()
  const state = await ev('(() => { const h = __play.play.game.host; return { opened: h.facts.opened === true || h.seen.opened !== undefined, log: __play.play.game.log.filter((e) => e.type === "choose").map((e) => e.option) } })()')
  check(state.opened && state.log.join() === 'answer:come,open', 'a number key opens the Pocket: the quest records it and the log holds both choices', JSON.stringify(state))
  check(after.some((id) => id.startsWith('advice:')) || after.includes('road'), 'after the Pocket is open the survivor offers advice and the road', after.join())

  await ev(`(async () => { Object.assign(__play.pose, { x: ${sv.x + 40}, z: ${sv.z} }); await __frame(); await __frame(); return true })()`)
  check(await shown() === false, 'walking away from him closes the panel')

  const problems = []
  for (const e of page.events) {
    if (e.method === 'Runtime.exceptionThrown') problems.push(`threw: ${e.params.exceptionDetails.exception?.description?.split('\n').slice(0, 2).join(' ') ?? e.params.exceptionDetails.text}`)
    else if (e.method === 'Runtime.consoleAPICalled' && e.params.type === 'error') problems.push(`console.error: ${e.params.args.map((a) => a.value ?? a.description).join(' ').slice(0, 300)}`)
    else if (e.method === 'Network.responseReceived' && e.params.response.status >= 400 && !e.params.response.url.endsWith('/favicon.ico')) problems.push(`${e.params.response.status} ${e.params.response.url.replace(BASE, '')}`)
    else if (e.method === 'Network.loadingFailed' && !e.params.canceled) problems.push(`failed ${e.params.errorText}`)
  }
  check(problems.length === 0, 'no exception, console error or failed request', [...new Set(problems)].slice(0, 6).join(' | '))
} finally {
  for (const c of children) c.kill()
}
console.log(failures === 0 ? '\nall ok' : `\n${failures} FAILED`)
process.exit(failures === 0 ? 0 : 1)
