// The foliage fits the Quest budget in a real browser (design/pocket/systems/v5-client.md §B Foliage): the game boots on a baked package, stands on a plain floor in one room of each biome, and renderer.info plus the flora's own counters stay under src/budget.js and flora.js BUDGET, with no page exception, console error or failed request.
//
//   node scripts/check-flora-budget.mjs         the package public/world/latest.json names
//   FLORA_PKG=tmp/wave5/pkg node scripts/check-flora-budget.mjs     any package directory under the repo root
//   FLORA_BASE_URL=http://127.0.0.1:5700 node scripts/check-flora-budget.mjs     an already running server (check-cards.mjs serves the production build); no Vite is started, and the far cards must all have come from the cache
//
// Starts its own Vite on FLORA_VITE_PORT (5612) and headless Chrome on FLORA_CDP_PORT (9612) and kills both. Software GL: frames are stepped by hand, never timed. Writes tmp/flora-budget-<biome>.png per room.
import { spawn } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { launchChrome } from '../tmp/headless-chrome.mjs'
import { Page, sleep } from './lib/cdp.mjs'
import { TRI_BUDGET, CALL_BUDGET, INSTANCE_BUDGET } from '../src/budget.js'
import { decodeWalkTile, tileName, TILE, COLUMNS } from '../src/world/format.js'

const ROOT = resolve(import.meta.dirname, '..')
const PORT = Number(process.env.FLORA_VITE_PORT ?? 5612), CDP = Number(process.env.FLORA_CDP_PORT ?? 9612), BASE = process.env.FLORA_BASE_URL ?? `http://127.0.0.1:${PORT}`
const latest = resolve(ROOT, 'public/world/latest.json')
const pkgDir = process.env.FLORA_PKG ?? (existsSync(latest) ? `public/world/${JSON.parse(readFileSync(latest, 'utf8')).key}` : null)
if (pkgDir === null) throw new Error('check-flora-budget: no FLORA_PKG and no public/world/latest.json')
const world = JSON.parse(readFileSync(resolve(ROOT, pkgDir, 'world.json'), 'utf8'))
const manifest = JSON.parse(readFileSync(resolve(ROOT, pkgDir, 'manifest.json'), 'utf8'))
const BIOMES = ['forest', 'swamp', 'desert', 'snow', 'jungle', 'canyon']
const REQUIRED = ['forest', 'swamp', 'desert', 'snow']
const FLORA_CARD_CAP = 1000 // flora.js BUDGET.cards; ferns' own cards ride above it (scatter.md)
const FERN_CARD_CAP = 500
const FLORA_LOD0_TRIS = 140_000

let failures = 0
const check = (ok, label, detail = '') => {
  if (!ok) failures++
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${label}${detail ? `   ${detail}` : ''}`)
}

// The floor column nearest each room's bounds centre whose 5x5 neighbourhood is single-span plain floor of the room.
function standPoint(room) {
  const b = world.roomBounds.find((r) => r.room === room)
  if (b === undefined) return null
  const mx = (b.x0 + b.x1) / 2, mz = (b.z0 + b.z1) / 2
  let best = null
  for (const t of manifest.tiles) {
    if (manifest.files[`tiles/${tileName(t.i, t.j)}.walk`] === undefined) continue
    const w = decodeWalkTile(new Uint8Array(readFileSync(resolve(ROOT, pkgDir, 'tiles', `${tileName(t.i, t.j)}.walk`))))
    for (let c = 0; c < COLUMNS; c++) {
      const cx = c % TILE, cz = Math.floor(c / TILE)
      if (w.region[c] !== room || cx < 3 || cz < 3 || cx > TILE - 4 || cz > TILE - 4) continue
      let plain = w.flags[c] === 0
      for (let dz = -2; dz <= 2 && plain; dz++) for (let dx = -2; dx <= 2; dx++) { const n = c + dz * TILE + dx; if (w.kind[n] !== 0 || w.start[n + 1] - w.start[n] !== 1 || w.region[n] !== room) plain = false }
      if (!plain) continue
      const x = t.i * TILE + cx + 0.5, z = t.j * TILE + cz + 0.5, d = Math.hypot(x - mx, z - mz)
      if (best === null || d < best.d) best = { x, z, y: w.top[w.start[c + 1] - 1], d }
    }
  }
  return best
}

const stands = {}
for (const biome of BIOMES) {
  for (const r of world.graph.rooms.filter((r) => r.biome === biome)) {
    const p = standPoint(r.id)
    if (p !== null) { stands[biome] = { room: r.id, ...p }; break }
  }
}
for (const b of REQUIRED) if (stands[b] === undefined) throw new Error(`check-flora-budget: package ${pkgDir} has no baked ${b} room with plain floor`)

const children = []
process.on('exit', () => { for (const c of children) c.kill() })
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => process.exit(130))
const up = async () => { try { return (await fetch(`${BASE}/`)).ok } catch { return false } }
if (process.env.FLORA_BASE_URL === undefined && await up()) throw new Error(`port ${PORT} is in use; set FLORA_VITE_PORT`)
if (process.env.FLORA_BASE_URL === undefined) children.push(spawn('node', ['node_modules/vite/bin/vite.js', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore', env: { ...process.env, POCKET_HTTP: '1' } }))
for (let i = 0; i < 300 && !(await up()); i++) await sleep(300)
if (!(await up())) throw new Error('vite did not come up')
const chrome = launchChrome({ port: CDP, profile: 'claude-flora-budget-profile', lifetimeSec: 900 })
children.push(chrome)
const page = await Page.attach(CDP, chrome)
await page.send('Network.enable')
await page.send('Emulation.setDeviceMetricsOverride', { width: 960, height: 600, deviceScaleFactor: 1, mobile: false })
const booted = async () => { for (let i = 0; i < 400; i++) { if (await page.evaluate('window.__shot === true').catch(() => false)) return true; await sleep(300) } return false }
const url = `${BASE}/?save=off&play=off&pkg=${encodeURIComponent(`/${pkgDir}/`)}`
await page.send('Page.navigate', { url }) // a cold Vite pre-bundles and reloads once
let ok = await booted()
if (!ok) { await page.send('Page.navigate', { url }); ok = await booted() }
check(ok, `package ${pkgDir} boots to a first frame`, ok ? '' : await page.evaluate("document.getElementById('error').textContent").catch(() => ''))
if (!ok) { console.log(`\n${failures} FAILED`); process.exit(1) }

// The page's own frame loop would query the old position between a teleport's tile swap and spawnAt; frames are stepped by hand from here.
await page.evaluate('__game.renderer.setAnimationLoop(null)')
for (const [biome, p] of Object.entries(stands)) {
  const at = `${biome} room ${p.room}`
  page.events.length = 0
  for (let k = 0; k < 150 && !(await page.evaluate(`(() => { const g = __game; g.walkTiles.update(${p.x}, ${p.z}); return g.ground.hasTile(${Math.floor(p.x / TILE)}, ${Math.floor(p.z / TILE)}) })()`)); k++) await sleep(200)
  await page.evaluate(`(() => { const g = __game; g.player.spawnAt(${p.x}, ${p.z}, ${p.y}); g.desktop.yaw = 0; g.desktop.pitch = 0 })()`)
  for (let k = 0; k < 150; k++) {
    await page.evaluate('(() => { for (let f = 0; f < 6; f++) __game.loop.step(1 / 72); return 0 })()')
    if (k > 4 && (await page.evaluate('__game.world.idle()'))) break
    await sleep(150)
  }
  const worst = { tris: 0, calls: 0, instances: 0, lod0Tris: 0, cards: 0, fernCards: 0, floraDraws: 0, grass: 0, considered: 0 }
  for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) { // four headings: the view cone retiers on the turn
    await page.evaluate(`(() => { const g = __game; g.desktop.yaw = ${yaw}; for (let f = 0; f < 24; f++) g.loop.step(1 / 72) })()`)
    const m = await page.evaluate('(() => { const g = __game, i = g.renderer.info.render, f = g.world.flora, s = f.stats(); return { tris: i.triangles, calls: i.calls, instances: f.instances(), lod0Tris: s.lod0Tris, cards: s.cards, fernCards: s.undergrowth.fernCards, floraDraws: f.draws(), grass: s.undergrowth.grass, considered: s.considered } })()')
    for (const k of Object.keys(worst)) worst[k] = Math.max(worst[k], m[k])
    if (yaw === 0) writeFileSync(resolve(ROOT, `tmp/flora-budget-${biome}.png`), Buffer.from((await page.send('Page.captureScreenshot', { format: 'png' })).data, 'base64'))
  }
  console.log(`  ${at}: ${JSON.stringify(worst)}`)
  check(worst.tris > 0 && worst.tris <= TRI_BUDGET, `${at}: triangles ${worst.tris} within ${TRI_BUDGET}`)
  check(worst.calls > 0 && worst.calls <= CALL_BUDGET, `${at}: draw calls ${worst.calls} within ${CALL_BUDGET}`)
  check(worst.instances <= INSTANCE_BUDGET, `${at}: instances ${worst.instances} within ${INSTANCE_BUDGET}`)
  check(worst.lod0Tris <= FLORA_LOD0_TRIS, `${at}: LOD0 triangles ${worst.lod0Tris} within ${FLORA_LOD0_TRIS}`)
  check(worst.cards <= FLORA_CARD_CAP && worst.fernCards <= FERN_CARD_CAP, `${at}: far cards ${worst.cards} within ${FLORA_CARD_CAP}, fern cards ${worst.fernCards} within ${FERN_CARD_CAP}`)
  if (biome !== 'desert') check(worst.considered > 0 && worst.floraDraws > 0, `${at}: foliage is drawn`, `considered ${worst.considered}, flora draws ${worst.floraDraws}`)
  if (biome === 'forest') check(worst.grass > 0, `${at}: grass blades are drawn`, `${worst.grass}`)
  const problems = []
  for (const e of page.events) {
    if (e.method === 'Runtime.exceptionThrown') problems.push(`threw: ${(e.params.exceptionDetails.exception?.description ?? e.params.exceptionDetails.text).split('\n').slice(0, 2).join(' ')}`)
    else if (e.method === 'Runtime.consoleAPICalled' && e.params.type === 'error') problems.push(`console.error: ${e.params.args.map((a) => a.value ?? a.description).join(' ').slice(0, 300)}`)
    else if (e.method === 'Network.responseReceived' && e.params.response.status >= 400 && !e.params.response.url.endsWith('/favicon.ico')) problems.push(`${e.params.response.status} ${e.params.response.url.replace(BASE, '')}`)
  }
  check(problems.length === 0, `${at}: no exception, console error or failed request`, [...new Set(problems)].slice(0, 4).join(' | '))
}
// A walk: forward input held in the forest, the budgets checked every few frames while the selection re-tiers on the way.
{
  const p = stands.forest
  for (let k = 0; k < 150 && !(await page.evaluate(`(() => { const g = __game; g.walkTiles.update(${p.x}, ${p.z}); return g.ground.hasTile(${Math.floor(p.x / TILE)}, ${Math.floor(p.z / TILE)}) })()`)); k++) await sleep(200)
  await page.evaluate(`(() => { const g = __game; g.player.spawnAt(${p.x}, ${p.z}, ${p.y}); g.desktop.yaw = 0; g.desktop.pitch = 0; g.desktop.intent = () => ({ move: 1, strafe: 0, lift: 0, aim: false, space: null }) })()`)
  const seen = new Set()
  const worst = { cards: 0, lod0Tris: 0, instances: 0, tris: 0, calls: 0 }
  let walked = 0
  for (let k = 0; k < 40; k++) {
    const m = await page.evaluate('(() => { const g = __game; for (let f = 0; f < 6; f++) g.loop.step(0.1); const i = g.renderer.info.render, f = g.world.flora, s = f.stats(); return { x: g.rig.position.x, z: g.rig.position.z, cards: s.cards, lod0: s.lod0, lod0Tris: s.lod0Tris, instances: f.instances(), tris: i.triangles, calls: i.calls } })()')
    walked = Math.hypot(m.x - p.x, m.z - p.z)
    seen.add(`${m.lod0}/${m.cards}`)
    for (const key of Object.keys(worst)) worst[key] = Math.max(worst[key], m[key])
  }
  console.log(`  forest walk: ${walked.toFixed(1)} m, ${seen.size} distinct lod0/card splits, ${JSON.stringify(worst)}`)
  check(walked >= 15, 'the walk covers at least 15 m', `${walked.toFixed(1)} m`)
  check(seen.size >= 2, 'the LOD0/card split changes as she walks', `${seen.size} splits`)
  check(worst.cards <= FLORA_CARD_CAP && worst.lod0Tris <= FLORA_LOD0_TRIS && worst.instances <= INSTANCE_BUDGET && worst.tris <= TRI_BUDGET && worst.calls <= CALL_BUDGET, 'budgets hold at every frame of the walk')
}
if (process.env.FLORA_BASE_URL !== undefined) {
  const cs = await page.evaluate('__cards.stats()')
  check(cs.mode === 'use' && cs.live === 0 && cs.baked > 0, 'every far card came from the cache', JSON.stringify(cs))
}
console.log(failures === 0 ? '\nall ok' : `\n${failures} FAILED`)
process.exit(failures === 0 ? 0 : 1)
