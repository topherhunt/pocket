// The boot experience in a real browser (index.html on the baked package; design/pocket/systems/v5-client.md §C Boot, Debug, Fly): a fresh load starts black and fades in beside the wreck with the first quest live, the debug overlay draws on the built world and costs nothing when off, Space flies the whole island with no wild fight and PocketGame held on the ground under her, a double tap lands, and New game clears the save and reloads. Photographs to tmp/boot/.
//
//   node scripts/check-game-boot-browser.mjs
//
// Starts its own Vite on BOOT_VITE_PORT (strictPort, localhost) and a headless Chrome on BOOT_CDP_PORT, and kills both. Keys go through Input.dispatchKeyEvent, so the page's own desktop.js reads them. Chrome draws in software: waits are on state, not time.

import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { launchChrome } from '../tmp/headless-chrome.mjs'
import { Page, sleep } from './lib/cdp.mjs'

const ROOT = resolve(import.meta.dirname, '..')
const VITE_PORT = Number(process.env.BOOT_VITE_PORT ?? 5497)
const CDP_PORT = Number(process.env.BOOT_CDP_PORT ?? 9497)
const BASE = `http://127.0.0.1:${VITE_PORT}`
const SHOTS = resolve(ROOT, 'tmp/boot')
const WRECK_M = 40 // she wakes within this of places.wreck
const CLIMB_M = 250 // altitude the survey climbs to
const SURVEY_M = 1500 // ground covered at altitude

let failures = 0
const check = (ok, label, detail = '') => {
  if (!ok) failures++
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${label}${detail ? `   ${detail}` : ''}`)
}

const children = []
process.on('exit', () => { for (const c of children) c.kill() })
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => process.exit(130))
const up = async (url) => { try { return (await fetch(url)).ok } catch { return false } }
const waitFor = async (fn, ms, every = 200) => {
  const t0 = Date.now()
  while (Date.now() - t0 < ms) { if (await fn()) return true; await sleep(every) }
  return false
}

if (!existsSync(resolve(ROOT, 'public/world/latest.json'))) throw new Error('check-game-boot-browser: no public/world/latest.json; run node scripts/ensure-bake.mjs')
if (await up(`${BASE}/`)) throw new Error(`port ${VITE_PORT} is in use; set BOOT_VITE_PORT`)
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--port', String(VITE_PORT), '--strictPort', '--host', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore', env: { ...process.env, POCKET_HTTP: '1' } })
children.push(vite)
rmSync(SHOTS, { recursive: true, force: true })
mkdirSync(SHOTS, { recursive: true })

const KEYS = { Space: { key: ' ', vk: 32 }, KeyW: { key: 'w', vk: 87 }, KeyS: { key: 's', vk: 83 }, ShiftLeft: { key: 'Shift', vk: 16 } }
try {
  if (!(await waitFor(() => up(`${BASE}/`), 90000))) throw new Error('vite did not come up')
  const chrome = launchChrome({ port: CDP_PORT, profile: 'claude-boot-profile', lifetimeSec: 900 })
  children.push(chrome)
  const page = await Page.attach(CDP_PORT, chrome)
  await page.send('Network.enable')
  await page.send('Emulation.setDeviceMetricsOverride', { width: 960, height: 600, deviceScaleFactor: 1, mobile: false })
  const ev = (js) => page.evaluate(js)
  const key = (code, down) => page.send('Input.dispatchKeyEvent', { type: down ? 'keyDown' : 'keyUp', code, key: KEYS[code].key, windowsVirtualKeyCode: KEYS[code].vk })
  const tap = async (code) => { await key(code, true); await key(code, false) }
  const shot = async (name) => {
    const s = await page.send('Page.captureScreenshot', { format: 'png' })
    const file = resolve(SHOTS, `${name}.png`)
    writeFileSync(file, Buffer.from(s.data, 'base64'))
    return file
  }
  const state = () => ev(`(() => {
    const g = __game, p = g.rig.position, game = g.play.game
    return { x: p.x, y: p.y, z: p.z, alt: p.y - g.survey.floorAt(p.x, p.z), flying: g.survey.active, surveying: game.surveying, fight: game.fight.on, gy: game.player.y, gx: game.player.x, gz: game.player.z, floor: g.survey.floorAt(game.player.x, game.player.z) }
  })()`)

  // A cold Vite pre-bundles dependencies and reloads the page once; take that before judging.
  await page.send('Page.navigate', { url: `${BASE}/?pkg=flat` })
  await waitFor(() => ev('window.__shot === true').catch(() => false), 120000)
  page.events.length = 0

  // ---- Boot: black, then clear, beside the wreck, first quest live.
  await page.send('Page.navigate', { url: `${BASE}/?save=off` })
  const samples = []
  const t0 = Date.now()
  while (Date.now() - t0 < 240000) {
    const s = await ev('window.__game === undefined ? null : { state: __game.fade.state, alpha: __game.fade.alpha, play: __game.play !== null }').catch(() => null)
    if (s !== null) { samples.push(s); if (s.state === 'clear') break }
    await sleep(60)
  }
  check(samples.length > 0 && samples[0].state === 'black' && samples[0].alpha === 1, 'the first frame of a fresh load is black', JSON.stringify(samples[0]))
  check(samples.some((s) => s.state === 'fading' && s.alpha > 0 && s.alpha < 1), 'the black fades out through partial alpha', `${samples.length} samples`)
  check(samples.at(-1)?.state === 'clear', 'the fade ends clear', JSON.stringify(samples.at(-1)))
  const boot = await ev(`(async () => {
    const g = __game, game = g.play.game, w = g.source.world.places.wreck, p = g.rig.position
    const { goals, journal } = await import('/src/pocket/quests/main.js')
    const m = game.host.quests.main
    return { off: Math.hypot(p.x - w.x, p.z - w.z), goals: goals(m).map((x) => x.beat), journal: journal(m).map((x) => x.beat), flying: g.survey.active, fight: game.fight.on }
  })()`)
  check(boot.off < WRECK_M, 'she starts beside the wreck', `${boot.off.toFixed(1)} m`)
  let live = boot
  if (!live.goals.includes('survivor')) {
    await waitFor(async () => { live = await ev(`(async () => { const { goals, journal } = await import('/src/pocket/quests/main.js'); const m = __game.play.game.host.quests.main; return { goals: goals(m).map((x) => x.beat), journal: journal(m).map((x) => x.beat) } })()`); return live.goals.includes('survivor') }, 20000)
  }
  check(live.goals.includes('survivor') && !live.journal.includes('survivor'), 'the first quest is live and nothing past it is done', `goals ${live.goals.join()} journal ${live.journal.join()}`)
  check(!boot.flying && !boot.fight, 'she starts on foot, out of a fight')
  console.log(`  shot  ${await shot('01-boot')}`)

  // ---- Debug overlay: draws on the built world, free when off.
  await page.send('Page.bringToFront')
  const frame = (n) => ev(`(() => { for (let f = 0; f < ${n}; f++) __game.loop.step(0); const i = __game.renderer.info.render; return { calls: i.calls, tris: i.triangles } })()`)
  const base = await frame(3)
  await ev("document.querySelector('.qa-debug-toggle').click()")
  check(await ev("getComputedStyle(document.querySelector('.qa-debug-panel')).display !== 'none'"), 'the Debug button opens the panel')
  const stillOff = await frame(3)
  check(stillOff.calls === base.calls && (await ev('__game.overlay.group.visible === false')), 'the overlay costs no draw call while off', `${base.calls} -> ${stillOff.calls}`)
  await ev("document.querySelector('.qa-debug-overlay').click()")
  const on = await frame(3)
  const ov = await ev('({ shown: __game.overlay.shown, stats: { ...__game.overlay.stats }, rooms: __game.source.world.roomBounds.length, loops: __game.source.world.roomBounds.every((b) => b.loops.length > 0) })')
  check(ov.shown && ov.stats.draws >= 5 && ov.stats.segments > 1000 && ov.stats.points > 0, 'the overlay draws borders, graph, nodes, places and guardians', JSON.stringify(ov.stats))
  check(ov.loops, `every one of ${ov.rooms} rooms carries a baked border loop`)
  check(on.calls - base.calls === ov.stats.draws, 'the overlay adds exactly its own draw calls to the frame', `${on.calls - base.calls} vs ${ov.stats.draws}`)
  console.log(`  shot  ${await shot('02-overlay-ground')}`)
  await ev("document.querySelector('.qa-debug-layer-borders').click()")
  const noBorders = await frame(3)
  check(noBorders.calls < on.calls, 'a layer switch removes its draw call', `${on.calls} -> ${noBorders.calls}`)
  await ev("document.querySelector('.qa-debug-layer-borders').click()")
  const clockAt = () => ev('({ skipHours: __game.play.game.clock.skipHours, elapsed: __game.play.game.clock.elapsed })')
  const beforeSkip = await clockAt()
  await ev("document.querySelector('.qa-debug-skip').click()")
  const afterSkip = await clockAt()
  check(afterSkip.skipHours - beforeSkip.skipHours === 5 && Math.abs(afterSkip.elapsed - beforeSkip.elapsed - 5) < 0.1, 'the +5 hours button moves the game clock on five hours', `${beforeSkip.elapsed.toFixed(2)} -> ${afterSkip.elapsed.toFixed(2)}`)

  // ---- Fly: Space takes off, the survey streams under her, PocketGame stays on the ground, a double tap lands.
  const start = await state()
  await key('Space', true)
  const rose = await waitFor(async () => (await state()).alt > CLIMB_M, 90000, 150)
  await key('Space', false)
  const up1 = await state()
  check(up1.flying && rose, 'holding Space takes off and climbs', `alt ${up1.alt.toFixed(0)} m`)
  check(up1.surveying === true && !up1.fight, 'PocketGame is told she surveys and no fight is on')
  const speedAt = await ev('__game.player.flySpeedAt(__game.rig.position)')
  check(speedAt > 100, 'speed rises with height', `${speedAt.toFixed(0)} m/s at ${up1.alt.toFixed(0)} m`)
  await ev('__game.desktop.pitch = -1.1') // look down at the island
  await waitFor(() => ev('__game.world.idle()'), 90000, 300)
  console.log(`  shot  ${await shot('03-fly-up')}`)
  await ev('__game.desktop.pitch = 0') // forward follows the look, so level for the cruise

  await ev('__game.desktop.yaw = -Math.PI / 2') // east, from the west coast into the island
  await key('KeyW', true)
  let worst = 0, bad = null, far = 0
  const flew = await waitFor(async () => {
    const s = await state()
    far = Math.hypot(s.x - start.x, s.z - start.z)
    if (s.fight || !s.surveying || !s.flying) bad ??= `fight ${s.fight} surveying ${s.surveying} flying ${s.flying}`
    worst = Math.max(worst, Math.hypot(s.gx - s.x, s.gz - s.z), Math.abs(s.gy - s.floor))
    return far > SURVEY_M
  }, 180000, 250)
  await key('KeyW', false)
  check(flew, `a ${SURVEY_M} m survey flight completes`, `${far.toFixed(0)} m from the wreck`)
  check(bad === null, 'no wild fight starts and PocketGame stays surveying through the flight', bad ?? '')
  check(worst < 3, 'PocketGame holds her on the ground under the aircraft', `worst gap ${worst.toFixed(2)} m`)
  await ev('__game.desktop.pitch = -1.1')
  const settled = await waitFor(() => ev('__game.world.idle()'), 120000, 300)
  const over = await ev('(() => { const i = __game.renderer.info.render, st = __game.world.stats(); return { calls: i.calls, tris: i.triangles, terrain: st.terrainTris, chunks: st.chunks } })()')
  console.log(`  shot  ${await shot('04-fly-far')}`)
  check(settled && over.terrain > 5000 && over.chunks > 0, 'terrain streams in under her at the far end and the world settles', `${over.chunks} chunks, ${over.terrain} terrain tris, ${over.calls} calls`)

  await ev('__game.desktop.pitch = 0')
  // ---- Return over the wreck, come down, double-tap to land. Fast and high until near, then slow and low so she settles over the wreck's ground, not the sea.
  const dist = async () => { const s = await state(); return Math.hypot(s.x - start.x, s.z - start.z) }
  await key('KeyS', true)
  const back = await waitFor(async () => (await dist()) < 400, 180000, 100)
  await key('KeyS', false)
  await key('ShiftLeft', true)
  await waitFor(async () => (await state()).alt < 30, 120000, 100)
  await key('ShiftLeft', false)
  await key('KeyS', true)
  const near = await waitFor(async () => (await dist()) < 15, 120000, 50)
  await key('KeyS', false)
  check(back && near, 'the flight returns over the wreck', `${(await dist()).toFixed(0)} m off`)
  await key('ShiftLeft', true)
  await waitFor(async () => (await state()).alt < 8, 120000, 50)
  await key('ShiftLeft', false)
  await tap('Space')
  await sleep(120)
  await tap('Space')
  const landed = await waitFor(async () => !(await state()).flying, 10000, 100)
  const end = await state()
  check(landed && end.surveying === false, 'a double tap of Space lands her and PocketGame stops surveying', `flying ${end.flying} surveying ${end.surveying}`)
  const groundY = await ev('(() => { const p = __game.rig.position; return __game.ground.heightAt(p.x, p.z, p.y + 2) })()')
  check(Math.abs(end.y - groundY) < 2, 'she stands on the ground where she landed', `rig y ${end.y.toFixed(2)} ground ${groundY.toFixed(2)}`)
  console.log(`  shot  ${await shot('05-landed')}`)

  // ---- New game: one click clears the save and reloads at the start. A localStorage save, so the clear is real.
  await page.send('Page.navigate', { url: `${BASE}/` })
  await waitFor(() => ev('window.__game !== undefined && window.__game.play !== null && __game.fade.state === "clear"').catch(() => false), 240000)
  await ev('__game.play.game.save()')
  check(await ev("localStorage.getItem('pocket.v5.save') !== null"), 'the game has a save in localStorage before New game')
  await ev('window.__survivesReload = true')
  await ev("document.querySelector('.qa-debug-toggle').click()")
  await ev("document.querySelector('.qa-debug-new-game').click()")
  const reloaded = await waitFor(() => ev('window.__survivesReload !== true && window.__game !== undefined && window.__game.play !== null').catch(() => false), 240000)
  check(reloaded, 'New game reloads the page')
  check(await ev("localStorage.getItem('pocket.v5.save') === null"), 'New game cleared the save', await ev("String(localStorage.getItem('pocket.v5.save') === null)"))
  const fresh = await ev('(() => { const g = __game, w = g.source.world.places.wreck, p = g.rig.position; return { off: Math.hypot(p.x - w.x, p.z - w.z), fade: g.fade.state } })()')
  check(fresh.off < WRECK_M, 'the new game starts beside the wreck again', `${fresh.off.toFixed(1)} m, fade ${fresh.fade}`)

  const problems = []
  for (const e of page.events) {
    if (e.method === 'Runtime.exceptionThrown') problems.push(`threw: ${e.params.exceptionDetails.exception?.description?.split('\n').slice(0, 2).join(' ') ?? e.params.exceptionDetails.text}`)
    else if (e.method === 'Runtime.consoleAPICalled' && e.params.type === 'error') problems.push(`console.error: ${e.params.args.map((a) => a.value ?? a.description).join(' ').slice(0, 300)}`)
    else if (e.method === 'Network.responseReceived' && e.params.response.status >= 400 && !e.params.response.url.endsWith('/favicon.ico')) problems.push(`${e.params.response.status} ${e.params.response.url.replace(BASE, '')}`)
    else if (e.method === 'Network.loadingFailed' && !e.params.canceled) problems.push(`failed ${e.params.errorText}`)
  }
  check(problems.length === 0, 'no exception, console error or failed request on the page', [...new Set(problems)].slice(0, 6).join(' | '))
} finally {
  for (const c of children) c.kill()
}
console.log(failures === 0 ? '\nall ok' : `\n${failures} FAILED`)
process.exit(failures === 0 ? 0 : 1)
