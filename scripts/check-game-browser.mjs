// The game boots in a real browser (index.html, design/pocket/systems/v5-client.md Testing layer 4): no page exception, console error or failed request, a scripted desktop walk moves Player the way the keys and the look say, on flat ground a scripted 2.8 m ledge costs hp per move.js fallHurt, a 4.5 m cliff is refused and a teleport lob lands at pathY, the far rung never draws under a room chunk, the Debug terrain button swaps the two surfaces, and renderer.info stays under the Quest budget. Writes a screenshot per case to tmp/.
//
//   node scripts/check-game-browser.mjs            flat stub ground (?pkg=flat), the package at GAME_PKG or tmp/world-fixture/ when one exists, and the baked package public/world/latest.json names (no ?pkg=) when it exists
//
// Starts its own Vite on GAME_VITE_PORT (strictPort, localhost) and a headless Chrome on GAME_CDP_PORT, and kills both. Chrome draws in software, so frame rates are low; the walk waits on distance, not time.

import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { launchChrome } from '../tmp/headless-chrome.mjs'
import { Page, sleep } from './lib/cdp.mjs'
import { TRI_BUDGET, CALL_BUDGET } from '../src/budget.js'
import { fallHurt } from '../src/v5/move.js'

const ROOT = resolve(import.meta.dirname, '..')
const VITE_PORT = Number(process.env.GAME_VITE_PORT ?? 5488)
const CDP_PORT = Number(process.env.GAME_CDP_PORT ?? 9488)
const BASE = `http://127.0.0.1:${VITE_PORT}`
const TERRAIN_TRI_BUDGET = 120_000
const WALK_M = 3
// The synthetic world of the ledge cases: tile (0, 0) with a floor at G; a band 16 m wide about LEDGE_Z drops 2.8 m at x >= LIP_X, one about CLIFF_Z 4.5 m, one about SHORE_Z 2.4 m (wide, or the contour slide walks round the lip).
const G = 10, LIP_X = 30, LEDGE_Z = 12, CLIFF_Z = 32, SHORE_Z = 52
const WALK_TIMEOUT_MS = 60_000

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

// `query` is the page's ?pkg=, null for none; `play` false boots with ?play=off; `shot` names the screenshot.
const cases = [{ label: 'flat stub ground', query: 'flat', play: false, shot: 'flat' }]
const pkgDir = process.env.GAME_PKG ?? (existsSync(resolve(ROOT, 'tmp/world-fixture/manifest.json')) ? 'tmp/world-fixture' : null)
if (pkgDir !== null) cases.push({ label: `package ${pkgDir} (walk only: the fixture has one town, too few for PocketGame)`, query: `/${pkgDir}/`, play: false, shot: 'package' })
else console.log('  skip  package case: no GAME_PKG and no tmp/world-fixture/manifest.json')
const LATEST = resolve(ROOT, 'public/world/latest.json')
if (existsSync(LATEST)) cases.push({ label: `baked package ${JSON.parse(readFileSync(LATEST, 'utf8')).key}`, query: null, play: true, shot: 'latest' })
else console.log('  skip  baked package case: no public/world/latest.json')

async function key(page, code, down) {
  const k = { KeyW: 'w' }[code]
  await page.send('Input.dispatchKeyEvent', { type: down ? 'keyDown' : 'keyUp', code, key: k, windowsVirtualKeyCode: k.toUpperCase().charCodeAt(0) })
}
const pose = (page) => page.evaluate('(() => { const p = __game.player.rig.position; return { x: p.x, y: p.y, z: p.z } })()')
const walk = async (page) => {
  const a = await pose(page)
  await key(page, 'KeyW', true)
  const t0 = Date.now()
  let b = a
  while (Date.now() - t0 < WALK_TIMEOUT_MS && Math.hypot(b.x - a.x, b.z - a.z) < WALK_M) { await sleep(250); b = await pose(page) }
  await key(page, 'KeyW', false)
  return { a, b, d: Math.hypot(b.x - a.x, b.z - a.z) }
}

// Swaps tile (0, 0) of the running page's ground for the synthetic ledge world, then drives Player and the teleport lob over it. Runs last in the flat case: the tile stays swapped.
async function ledgeCases(page, label) {
  await page.evaluate(`(async () => {
    const { buildWalkTile } = await import('/src/world/ground.js')
    const drops = [[${LEDGE_Z}, ${G - 2.8}], [${CLIFF_Z}, ${G - 4.5}], [${SHORE_Z}, ${G - 2.4}]]
    __game.ground.addTile(buildWalkTile(0, 0, (X, Z) => { const d = drops.find(([z]) => Math.abs(Z - z) <= 8); return { spans: [{ top: X >= ${LIP_X} && d !== undefined ? d[1] : ${G} }] } }))
  })()`)
  const stand = (x, z) => page.evaluate(`(() => { const g = __game; g.player.spawnAt(${x}, ${z}, ${G}); g.health.heal(); g.hurts.length = 0; g.desktop.yaw = -Math.PI / 2; g.desktop.pitch = 0 })()`)
  // Steps whole frames by hand so the case does not depend on the page's frame rate; yaw -90 degrees faces +x.
  const walkEast = () => page.evaluate(`(() => { const g = __game; g.desktop.keys.add('KeyW'); for (let f = 0; f < ${72 * 12}; f++) g.loop.step(1 / 72); g.desktop.keys.delete('KeyW'); for (let f = 0; f < 200; f++) g.loop.step(1 / 72); const p = g.player.rig.position; return { x: p.x, y: p.y, hp: g.health.hp } })()`)
  // A lob from 1.6 m up at x = 28, pitched 35 degrees down and due east: it crosses the floor 3 m or so past the lip.
  const lob = (z, fire) => page.evaluate(`(() => { const g = __game; const a = g.teleport.aim({ x: 28, y: ${G + 1.6}, z: ${z} }, { x: Math.cos(0.61), y: -Math.sin(0.61), z: 0 }); if (${fire}) { g.teleport.fire(a); g.loop.step(1 / 72) } const p = g.player.rig.position; return { valid: a.valid, y: a.y, hurt: a.hurt, at: { x: p.x, y: p.y }, hp: g.health.hp } })()`)
  const hurt = fallHurt(2.8)

  await stand(20, LEDGE_Z)
  const ledge = await walkEast()
  check(ledge.x > LIP_X + 1 && Math.abs(ledge.y - (G - 2.8)) < 0.05 && ledge.hp === 100 - hurt, `${label}: walking off a 2.8 m ledge lands 2.8 m lower and costs fallHurt(2.8) = ${hurt} hp`, JSON.stringify(ledge))
  await stand(20, SHORE_Z)
  const shore = await walkEast()
  check(shore.x > LIP_X + 1 && Math.abs(shore.y - (G - 2.4)) < 0.05 && shore.hp === 100, `${label}: walking off a 2.4 m ledge costs nothing`, JSON.stringify(shore))
  await stand(20, CLIFF_Z)
  const cliff = await walkEast()
  check(cliff.x < LIP_X + 0.1 && Math.abs(cliff.y - G) < 0.05 && cliff.hp === 100, `${label}: a 4.5 m cliff is refused, she stays on top unhurt`, JSON.stringify(cliff))

  await stand(28, LEDGE_Z)
  const aimed = await lob(LEDGE_Z, false)
  check(aimed.valid && Math.abs(aimed.y - (G - 2.8)) < 0.05 && aimed.hurt === hurt, `${label}: a lob over the 2.8 m ledge is valid, lands at pathY ${G - 2.8} and is priced ${hurt} hp`, JSON.stringify(aimed))
  const fired = await lob(LEDGE_Z, true)
  check(Math.abs(fired.at.y - fired.y) < 0.05 && fired.at.x > LIP_X && fired.hp === 100 - hurt, `${label}: firing it stands her at pathY and takes ${hurt} hp`, JSON.stringify(fired))
  await stand(28, CLIFF_Z)
  const refused = await lob(CLIFF_Z, false)
  check(!refused.valid && refused.y === null, `${label}: a lob over the 4.5 m cliff is refused`, JSON.stringify(refused))
}

if (await up(`${BASE}/`)) throw new Error(`port ${VITE_PORT} is in use; set GAME_VITE_PORT`)
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--port', String(VITE_PORT), '--strictPort', '--host', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore', env: { ...process.env, POCKET_HTTP: '1' } })
children.push(vite)
mkdirSync(resolve(ROOT, 'tmp'), { recursive: true })
try {
  if (!(await waitFor(() => up(`${BASE}/`), 90000))) throw new Error('vite did not come up')
  const chrome = launchChrome({ port: CDP_PORT, profile: 'claude-game-profile', lifetimeSec: 600 })
  children.push(chrome)
  const page = await Page.attach(CDP_PORT, chrome)
  await page.send('Network.enable')
  await page.send('Emulation.setDeviceMetricsOverride', { width: 960, height: 600, deviceScaleFactor: 1, mobile: false })
  // A cold Vite pre-bundles dependencies and reloads the page once; take that before judging a case.
  await page.send('Page.navigate', { url: `${BASE}/?pkg=flat` })
  await waitFor(() => page.evaluate('window.__shot === true').catch(() => false), 120000)
  for (const { label, query, play, shot: shotName } of cases) {
    page.events.length = 0
    await page.send('Page.navigate', { url: `${BASE}/?save=off${query === null ? '' : `&pkg=${encodeURIComponent(query)}`}${play ? '' : '&play=off'}` })
    const ready = await waitFor(() => page.evaluate('window.__shot === true').catch(() => false), 120000)
    check(ready, `${label}: boots to a first frame`)
    if (!ready) { console.log(page.events.slice(0, 8).map((e) => JSON.stringify(e.params).slice(0, 300)).join('\n')); console.log((await page.evaluate("document.getElementById('error').textContent").catch(() => '')) || '    (no page error text)'); continue }
    await page.send('Page.bringToFront')

    const m0 = await page.evaluate('({ source: __game.source === null ? null : __game.source.manifest.key })')
    if (play) {
      // The swim unlock is flipped and restored by hand to see the Player's rule read it live.
      const g = await page.evaluate('(() => { const g = __game, pr = g.play.game.progress; pr.unlocks.swim = true; const swim = g.player.rule.ctx.swim; pr.unlocks.swim = false; return { game: g.play !== null, hp: g.health === g.play.game.health, ctx: swim === true && g.player.rule.ctx.swim === false, log: g.play.game.log.length } })()')
      check(g.game && g.hp && g.ctx && g.log > 0, `${label}: PocketGame is mounted, holds her hit points and unlocks, and has applied events`, JSON.stringify(g))
    }
    const probe = await page.evaluate('({ cls: __game.player.constructor.name, ground: __game.player.th.constructor.name, rule: typeof __game.player.rule.hop, bounded: __game.player.bounds.x1 > __game.player.bounds.x0, hud: document.querySelector(".qa-hud-hp").textContent, pos: document.querySelector(".qa-hud-pos").textContent })')
    check(probe.cls === 'Player' && probe.ground === 'SpanWalk' && probe.rule === 'function' && probe.bounded, `${label}: the body is Player over SpanWalk with the movement rule`, JSON.stringify(probe))
    check(/^hp 100\/100$/.test(probe.hud) && /^pos /.test(probe.pos), `${label}: the hud shows hp and position`, `${probe.hud} | ${probe.pos}`)
    const start = await pose(page)
    check([start.x, start.y, start.z].every(Number.isFinite), `${label}: stands on ground at the spawn`, JSON.stringify(start))
    const leg1 = await walk(page)
    check(leg1.d >= WALK_M, `${label}: holding W walks the body`, `${leg1.d.toFixed(1)} m in ${leg1.a.x.toFixed(0)},${leg1.a.z.toFixed(0)} -> ${leg1.b.x.toFixed(0)},${leg1.b.z.toFixed(0)}`)
    if (query === 'flat') {
      check(m0.source === null, `${label}: runs on the flat stub, not a package`, `${m0.source}`)
      check(Math.abs(leg1.b.z - leg1.a.z) > 4 * Math.abs(leg1.b.x - leg1.a.x), `${label}: with yaw 0, W walks toward -z`, `dx ${(leg1.b.x - leg1.a.x).toFixed(2)} dz ${(leg1.b.z - leg1.a.z).toFixed(2)}`)
      await page.evaluate('__game.desktop.look(-(Math.PI / 2) / 0.004, 0)')
      const leg2 = await walk(page)
      check(leg2.b.x - leg2.a.x < -2 && Math.abs(leg2.b.z - leg2.a.z) < 0.5 * Math.abs(leg2.b.x - leg2.a.x), `${label}: after turning 90 degrees left, W walks toward -x`, `dx ${(leg2.b.x - leg2.a.x).toFixed(2)} dz ${(leg2.b.z - leg2.a.z).toFixed(2)}`)
    }
    if (query === 'flat') await ledgeCases(page, label)
    await sleep(1500) // a per-frame throw only shows once the loop has run on
    const m = await page.evaluate('(() => { const i = __game.renderer.info.render; return { tris: i.triangles, calls: i.calls, frames: __game.loop.frames, terrain: __game.world.terrain.tris(), laps: __game.loop.laps, hands: __game.controllers.hands.hands.size } })()')
    check(m.tris > 0 && m.tris <= TRI_BUDGET, `${label}: triangles ${m.tris} within ${TRI_BUDGET}`)
    check(m.calls > 0 && m.calls <= CALL_BUDGET, `${label}: draw calls ${m.calls} within ${CALL_BUDGET}`)
    check(m.terrain > 0 && m.terrain <= TERRAIN_TRI_BUDGET, `${label}: terrain triangles ${m.terrain} within ${TERRAIN_TRI_BUDGET}`)
    check(m.hands === 3, `${label}: left, right and desk hands are registered`, `${m.hands}`)
    check(Object.keys(m.laps).join() === 'input,aim,walk,world,net-in,play,net-out,rig,hands,hud,water,render', `${label}: the loop times its phases in order`, Object.entries(m.laps).map(([k, v]) => `${k} ${v.toFixed(1)}`).join(' '))

    if (query === null) {
      await waitFor(() => page.evaluate('__game.world.idle()'), 120000)
      // Reads the far mesh's live index: triangles lying on a tile a room chunk draws are the double surface.
      const surface = () => page.evaluate(`(() => {
        const { terrain } = __game.world, far = terrain.group.getObjectByName('far'), pos = far.geometry.attributes.position.array, idx = far.geometry.index.array
        const tiles = new Set([...terrain.chunks.keys()].flatMap((k) => terrain.chunkTiles.get(k)))
        let doubled = 0, surface = 0, walls = 0
        const n = Math.min(far.geometry.drawRange.count, idx.length), { latticeVerts, latticeTris } = far.userData
        for (let t = 0; t < n; t += 3) {
          if (Math.max(idx[t], idx[t + 1], idx[t + 2]) >= latticeVerts) { walls++; continue }
          surface++
          const x = Math.min(pos[idx[t] * 3], pos[idx[t + 1] * 3], pos[idx[t + 2] * 3]), z = Math.min(pos[idx[t] * 3 + 2], pos[idx[t + 1] * 3 + 2], pos[idx[t + 2] * 3 + 2])
          if (tiles.has(Math.floor((x + 0.5) / 64) + ',' + Math.floor((z + 0.5) / 64))) doubled++
        }
        return { rooms: terrain.rooms.visible, tiles: tiles.size, doubled, far: surface, walls, all: latticeTris, y: far.position.y, label: document.querySelector('.qa-debug-terrain').textContent }
      })()`)
      const click = () => page.evaluate("document.querySelector('.qa-debug-terrain').click()")
      const walked = await surface()
      check(walked.rooms && walked.tiles > 0 && walked.doubled === 0, `${label}: no far triangle lies on a tile a room chunk draws`, JSON.stringify(walked))
      check(walked.far > 0 && walked.far < walked.all && walked.y === 0 && walked.walls > 0, `${label}: past the room tiles the far rung draws at its true height, walled toward them`, `${walked.far} of ${walked.all} triangles, ${walked.walls} wall triangles, y ${walked.y}`)
      await click()
      const island = await surface()
      check(!island.rooms && island.far === island.all && island.walls === 0 && island.label !== walked.label, `${label}: the Debug terrain button swaps the room chunks for the whole island mesh`, JSON.stringify(island))
      await click()
      const back = await surface()
      check(back.rooms && back.doubled === 0 && back.far === walked.far && back.label === walked.label, `${label}: a second click brings the room chunks back`, JSON.stringify(back))
    }

    const problems = []
    for (const e of page.events) {
      if (e.method === 'Runtime.exceptionThrown') problems.push(`threw: ${e.params.exceptionDetails.exception?.description?.split('\n').slice(0, 2).join(' ') ?? e.params.exceptionDetails.text}`)
      else if (e.method === 'Runtime.consoleAPICalled' && e.params.type === 'error') problems.push(`console.error: ${e.params.args.map((a) => a.value ?? a.description).join(' ').slice(0, 300)}`)
      else if (e.method === 'Network.responseReceived' && e.params.response.status >= 400 && !e.params.response.url.endsWith('/favicon.ico') ) problems.push(`${e.params.response.status} ${e.params.response.url.replace(BASE, '')}`)
      else if (e.method === 'Network.loadingFailed' && !e.params.canceled) problems.push(`failed ${e.params.errorText}`)
    }
    check(problems.length === 0, `${label}: no exception, console error or failed request`, [...new Set(problems)].slice(0, 6).join(' | '))

    const shot = await page.send('Page.captureScreenshot', { format: 'png' })
    const file = resolve(ROOT, `tmp/game-boot-${shotName}.png`)
    writeFileSync(file, Buffer.from(shot.data, 'base64'))
    console.log(`  shot  ${file}`)
  }
  if (existsSync(LATEST)) {
    // A save wakes her where she left off, which need not be a site mountPlay preloads: the first hermitage's door.
    const key = JSON.parse(readFileSync(LATEST, 'utf8')).key
    const at = JSON.parse(readFileSync(resolve(ROOT, `public/world/${key}/world.json`), 'utf8')).places.hermitages[0].foot
    await page.evaluate(`(() => { const d = __game.play.game.snapshot(); d.pos = { x: ${at.x}, y: ${at.y}, z: ${at.z}, yaw: 0 }; localStorage.setItem('pocket.v5.save', JSON.stringify(d)) })()`)
    page.events.length = 0
    await page.send('Page.navigate', { url: `${BASE}/` })
    const ready = await waitFor(() => page.evaluate('window.__shot === true').catch(() => false), 120000)
    const p = ready ? await pose(page) : null
    const err = await page.evaluate("(() => { localStorage.removeItem('pocket.v5.save'); return document.getElementById('error').textContent })()").catch((e) => e.message)
    check(p !== null && Math.hypot(p.x - at.x, p.z - at.z) < 0.5, `baked package ${key}: a save away from every preloaded site boots her where it left her`, p === null ? err : JSON.stringify(p))
  }
} finally {
  for (const c of children) c.kill()
}
console.log(failures === 0 ? '\nall ok' : `\n${failures} FAILED`)
process.exit(failures === 0 ? 0 : 1)
