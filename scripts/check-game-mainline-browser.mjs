// The main-line bot (src/game/bot/) plays the real game page (game.html on the baked package) from the wreck through the first town to the first guardian beaten, through window.__game (design/pocket/systems/v5-client.md §C): the beats come in order, the page throws nothing, and each beat is photographed to tmp/mainline/.
//
//   node scripts/check-game-mainline-browser.mjs
//
// Starts its own Vite on MAINLINE_VITE_PORT (strictPort, localhost) and a headless Chrome on MAINLINE_CDP_PORT, and kills both. The page's animation loop is stopped while the bot plays (its frames would tick the game twice) and every walk tile is decoded up front; after each beat the rig is moved onto her and the loop is stepped by hand for the photograph.

import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { launchChrome } from '../tmp/headless-chrome.mjs'
import { Page, sleep } from './lib/cdp.mjs'

const ROOT = resolve(import.meta.dirname, '..')
const VITE_PORT = Number(process.env.MAINLINE_VITE_PORT ?? 5496)
const CDP_PORT = Number(process.env.MAINLINE_CDP_PORT ?? 9496)
const BASE = `http://127.0.0.1:${VITE_PORT}`
const SHOTS = resolve(ROOT, 'tmp/mainline')
const OPENING = ['wreck', 'survivor', 'pocket', 'hut-bed', 'first-win', 'town', 'inn', 'enchanter', 'first-tame', 'guardian']
/** Hand-stepped frames per photograph, in batches with a pause between for streamed tiles and terrain. */
const SHOT_FRAMES = 6, SHOT_BATCHES = 8

let failures = 0
const check = (ok, label, detail = '') => {
  if (!ok) failures++
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${label}${detail ? `   ${detail}` : ''}`)
}

const children = []
process.on('exit', () => { for (const c of children) c.kill() })
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => process.exit(130))
const up = async (url) => { try { return (await fetch(url)).ok } catch { return false } }
const waitFor = async (fn, ms) => {
  const t0 = Date.now()
  while (Date.now() - t0 < ms) { if (await fn()) return true; await sleep(300) }
  return false
}

if (!existsSync(resolve(ROOT, 'public/world/latest.json'))) throw new Error('check-game-mainline-browser: no public/world/latest.json; bake a package first')
if (await up(`${BASE}/`)) throw new Error(`port ${VITE_PORT} is in use; set MAINLINE_VITE_PORT`)
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--port', String(VITE_PORT), '--strictPort', '--host', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore', env: { ...process.env, POCKET_HTTP: '1' } })
children.push(vite)
rmSync(SHOTS, { recursive: true, force: true })
mkdirSync(SHOTS, { recursive: true })
try {
  if (!(await waitFor(() => up(`${BASE}/`), 90000))) throw new Error('vite did not come up')
  const chrome = launchChrome({ port: CDP_PORT, profile: 'claude-mainline-profile', lifetimeSec: 900 })
  children.push(chrome)
  const page = await Page.attach(CDP_PORT, chrome)
  await page.send('Network.enable')
  await page.send('Emulation.setDeviceMetricsOverride', { width: 960, height: 600, deviceScaleFactor: 1, mobile: false })
  // A cold Vite pre-bundles dependencies and reloads the page once; take that before judging.
  await page.send('Page.navigate', { url: `${BASE}/game.html?pkg=flat` })
  await waitFor(() => page.evaluate('window.__shot === true').catch(() => false), 120000)
  page.events.length = 0
  await page.send('Page.navigate', { url: `${BASE}/game.html?save=off` })
  const ready = await waitFor(() => page.evaluate('window.__shot === true && window.__game.play !== null').catch(() => false), 180000)
  check(ready, 'the baked package boots with PocketGame mounted')
  if (!ready) console.log((await page.evaluate("document.getElementById('error').textContent").catch(() => '')) || '    (no page error text)')
  else {
    await page.send('Page.bringToFront')
    await page.evaluate(`(async () => {
      const { Bot } = await import('/src/game/bot/bot.js')
      const { tileOf, tileName, decodeWalkTile } = await import('/src/world/format.js')
      const g = __game, game = g.play.game, { base, manifest, tiles } = g.source
      g.renderer.setAnimationLoop(null)
      // The bot walks anywhere at once, so every walk tile goes into the map PocketGame's ground reads (the client streams them about her).
      await Promise.all(manifest.tiles.map(async ({ i, j }) => {
        const name = tileName(i, j)
        if (tiles.has(name)) return
        const res = await fetch(base + 'tiles/' + name + '.walk')
        if (!res.ok) throw new Error(name + ': HTTP ' + res.status)
        tiles.set(name, decodeWalkTile(new Uint8Array(await res.arrayBuffer())))
      }))
      const bot = new Bot(game, game.ground)
      window.__mainline = { bot, it: bot.steps(), tileOf }
    })()`)
    const names = []
    for (let i = 0; i < OPENING.length; i++) {
      const t0 = Date.now()
      const r = await page.evaluate(`(async () => {
        const m = __mainline, g = __game
        let n
        try { n = m.it.next() } catch (e) { return { error: e.message } }
        if (n.done) return { done: true }
        // Read after the step: a bed or a blackout replaces game.player.
        const p = g.play.game.player
        const t = m.tileOf(p.x, p.z)
        await g.walkTiles.load(t.i, t.j)
        if (!g.walkTiles.update(p.x, p.z)) return { error: 'the tile under her is not resident' }
        g.player.teleportTo(p.x, p.z, p.y)
        return { beat: n.value, at: { x: +p.x.toFixed(1), y: p.y, z: +p.z.toFixed(1) }, room: g.play.game.ground.roomAt(p.x, p.z) }
      })()`)
      if (r.error !== undefined || r.done) { check(false, `beat ${i + 1} (${OPENING[i]}) is reached`, r.error ?? 'the bot ended early'); break }
      names.push(r.beat.name)
      for (let b = 0; b < SHOT_BATCHES; b++) {
        // Frames of dt 0 leave the game's clock alone; the last one is long enough to repaint the hud (main.js HUD_EVERY_S).
        await page.evaluate(`(() => { for (let f = 0; f < ${SHOT_FRAMES}; f++) __game.loop.step(${b === SHOT_BATCHES - 1} && f === ${SHOT_FRAMES - 1} ? 0.26 : 0) })()`)
        await sleep(250)
      }
      // Against where the bot left her: the frames' move events carry the rig into the game.
      const off = await page.evaluate(`(() => { const a = __game.rig.position; return { xz: Math.hypot(a.x - ${r.at.x}, a.z - ${r.at.z}), y: a.y - ${r.at.y} } })()`)
      if (off.xz > 1 || Math.abs(off.y) > 1) check(false, `the view stands where she is at ${r.beat.name}`, `${off.xz.toFixed(1)} m across, ${off.y.toFixed(1)} m up`)
      const shot = await page.send('Page.captureScreenshot', { format: 'png' })
      const file = resolve(SHOTS, `${String(i).padStart(2, '0')}-${r.beat.name}.png`)
      writeFileSync(file, Buffer.from(shot.data, 'base64'))
      console.log(`  beat  ${r.beat.name} ${r.beat.detail} at minute ${r.beat.minute.toFixed(1)}, room ${r.room} ${JSON.stringify(r.at)} (${((Date.now() - t0) / 1000).toFixed(1)} s)   ${file}`)
    }
    check(names.length === OPENING.length && OPENING.every((n, i) => names[i] === n), 'the beats come in order from the wreck to the first guardian beaten', names.join(' > '))
    const end = await page.evaluate('(() => { const game = __game.play.game; return { beaten: game.progress.guardians.size, slots: game.party.pocket.slots, creatures: game.party.creatures.size, bed: game.bed, log: [...new Set(game.log.map((e) => e.type))].sort().join(), hud: document.querySelector(".qa-hud-hp").textContent } })()')
    check(end.beaten === 1 && end.creatures >= 2 && end.bed !== null, 'the page\'s game holds one guardian beaten, a tamed creature and a bed', JSON.stringify(end))
    check(/^hp \d+\/100$/.test(end.hud), 'the hud reads her hit points', end.hud)
  }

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
