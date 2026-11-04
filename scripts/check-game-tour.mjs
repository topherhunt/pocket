// A scripted tour of the baked world in a real browser (design/pocket/systems/v5-client.md Testing layer 4): teleports into TOUR_ROOMS different rooms and walks a leg, with the world view alone (src/game/world/tour.html). At each stop and 4 headings renderer.info stays inside the Quest budget, and no package file 404s, in the page or in the decode worker. Writes a screenshot per stop to tmp/.
//
//   node scripts/check-game-tour.mjs          the package public/world/latest.json names, or GAME_PKG=<dir under public/>
//
// Starts its own Vite on GAME_TOUR_VITE_PORT (strictPort, localhost) and a headless Chrome on GAME_TOUR_CDP_PORT, and kills both. Chrome draws in software, so a stop waits on the view going idle, not on time.
import { spawn } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { launchChrome } from '../tmp/headless-chrome.mjs'
import { Page, sleep } from './lib/cdp.mjs'
import { TRI_BUDGET, CALL_BUDGET, INSTANCE_BUDGET } from '../src/budget.js'

const ROOT = resolve(import.meta.dirname, '..')
const VITE_PORT = Number(process.env.GAME_TOUR_VITE_PORT ?? 5489)
const CDP_PORT = Number(process.env.GAME_TOUR_CDP_PORT ?? 9489)
const BASE = `http://127.0.0.1:${VITE_PORT}`
const TOUR_ROOMS = 8
const HEADINGS = 4
const STALL_MS = 30_000 // a settle fails after this long with no file read, chunk or triangle change
const WALK_STEP_M = 8
const WALK_STEPS = 20
const TERRAIN_BUDGET = 120_000

let failures = 0
const check = (ok, label, detail = '') => {
  if (!ok) failures++
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${label}${detail ? `   ${detail}` : ''}`)
}

const key = process.env.GAME_PKG ?? JSON.parse(readFileSync(resolve(ROOT, 'public/world/latest.json'), 'utf8')).key
const pkgDir = process.env.GAME_PKG ?? `public/world/${key}`
const world = JSON.parse(readFileSync(resolve(ROOT, pkgDir, 'world.json'), 'utf8'))

// One node per room, rooms spread evenly through the sorted list, the spawn's room first.
const byRoom = new Map()
for (const n of [...world.walk.nodes].sort((a, b) => a.id.localeCompare(b.id))) {
  if (!byRoom.has(n.room)) byRoom.set(n.room, [])
  byRoom.get(n.room).push(n)
}
const rooms = [...byRoom.keys()].sort((a, b) => a - b)
const picks = [world.places.spawn.room]
for (let k = 0; picks.length < Math.min(TOUR_ROOMS, rooms.length); k++) {
  const r = rooms[Math.floor((k * rooms.length) / TOUR_ROOMS)]
  if (!picks.includes(r)) picks.push(r)
}
const stops = picks.map((r) => ({ room: r, node: r === world.places.spawn.room ? { x: world.places.spawn.x, y: world.places.spawn.y, z: world.places.spawn.z } : byRoom.get(r)[Math.floor(byRoom.get(r).length / 2)] }))
check(stops.length >= 6, `the tour visits at least 6 rooms`, `${stops.length}: ${stops.map((s) => s.room).join(' ')}`)

const children = []
process.on('exit', () => { for (const c of children) c.kill() })
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => process.exit(130))
const up = async (url) => { try { return (await fetch(url)).ok } catch { return false } }
const waitFor = async (fn, ms) => {
  const t0 = Date.now()
  while (Date.now() - t0 < ms) { if (await fn()) return true; await sleep(300) }
  return false
}

if (await up(`${BASE}/`)) throw new Error(`port ${VITE_PORT} is in use; set GAME_TOUR_VITE_PORT`)
const vite = spawn('node', ['node_modules/vite/bin/vite.js', '--port', String(VITE_PORT), '--strictPort', '--host', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore', env: { ...process.env, POCKET_HTTP: '1' } })
children.push(vite)
mkdirSync(resolve(ROOT, 'tmp'), { recursive: true })
const worst = { tris: 0, calls: 0, instances: 0, terrain: 0 }
const note = (m) => {
  worst.tris = Math.max(worst.tris, m.tris); worst.calls = Math.max(worst.calls, m.calls)
  worst.instances = Math.max(worst.instances, m.instances); worst.terrain = Math.max(worst.terrain, m.stats.terrainTris)
}
try {
  if (!(await waitFor(() => up(`${BASE}/`), 90000))) throw new Error('vite did not come up')
  const chrome = launchChrome({ port: CDP_PORT, profile: 'claude-tour-profile', lifetimeSec: 1500 })
  children.push(chrome)
  const page = await Page.attach(CDP_PORT, chrome)
  await page.send('Network.enable')
  await page.send('Emulation.setDeviceMetricsOverride', { width: 320, height: 200, deviceScaleFactor: 1, mobile: false })
  const url = `${BASE}/src/game/world/tour.html${process.env.GAME_PKG ? `?pkg=/${process.env.GAME_PKG}/` : ''}`
  // A cold Vite pre-bundles dependencies and reloads the page once; take that before judging.
  await page.send('Page.navigate', { url })
  await waitFor(() => page.evaluate('window.__tourReady === true').catch(() => false), 120000)
  page.events.length = 0
  await page.send('Page.navigate', { url })
  const ready = await waitFor(() => page.evaluate('window.__tourReady === true').catch(() => false), 120000)
  check(ready, 'the tour page boots and opens the package')
  if (!ready) {
    const why = page.events.filter((e) => e.method === 'Runtime.exceptionThrown' || (e.method === 'Runtime.consoleAPICalled' && e.params.type === 'error') || (e.method === 'Network.responseReceived' && e.params.response.status >= 400))
    console.log(why.slice(0, 6).map((e) => JSON.stringify(e.params).slice(0, 500)).join('\n'))
    throw new Error('page did not boot')
  }

  const settle = (x, y, z, yaw) => page.evaluate(`__tour.settle(${x}, ${y}, ${z}, ${yaw}, ${STALL_MS})`)
  const frame = (x, y, z, yaw) => page.evaluate(`__tour.frame(${x}, ${y}, ${z}, ${yaw})`)
  let sawFlora = false, sawChunks = 0
  for (const [n, { room, node }] of stops.entries()) {
    const m = await settle(node.x, node.y, node.z, 0)
    check(m.settled, `room ${room}: the view settles at its node`, `${m.waitedMs} ms`)
    const views = [m]
    for (let h = 1; h < HEADINGS; h++) views.push(await frame(node.x, node.y, node.z, (h * 2 * Math.PI) / HEADINGS))
    for (const v of views) note(v)
    const w = views.reduce((a, v) => (v.tris > a.tris ? v : a))
    check(w.tris > 0 && w.tris <= TRI_BUDGET, `room ${room}: triangles ${w.tris} within ${TRI_BUDGET} at ${HEADINGS} headings`, `terrain ${w.stats.terrainTris} flora ${w.stats.floraTris}`)
    check(w.calls > 0 && w.calls <= CALL_BUDGET, `room ${room}: draw calls ${w.calls} within ${CALL_BUDGET}`)
    check(w.instances <= INSTANCE_BUDGET, `room ${room}: instances ${w.instances} within ${INSTANCE_BUDGET}`)
    check(m.stats.chunks > 0, `room ${room}: terrain chunks are drawn`, `${m.stats.chunks} chunks, ${m.stats.resident} tiles resident`)
    if (m.instances > 0) sawFlora = true
    sawChunks += m.stats.chunks
    const shot = await page.send('Page.captureScreenshot', { format: 'png' })
    writeFileSync(resolve(ROOT, `tmp/game-tour-${n}-room${room}.png`), Buffer.from(shot.data, 'base64'))
  }
  check(sawFlora, 'flora instances are drawn at one stop at least')

  // A walk: the head moves and the view streams behind it without ever exceeding the budget.
  const a = stops[0].node, b = stops[1].node
  const len = Math.hypot(b.x - a.x, b.z - a.z), ux = (b.x - a.x) / len, uz = (b.z - a.z) / len
  const yaw = Math.atan2(-ux, -uz)
  let walkWorst = { tris: 0, calls: 0, instances: 0 }
  for (let s = 0; s <= WALK_STEPS; s++) {
    const m = await frame(a.x + ux * WALK_STEP_M * s, a.y, a.z + uz * WALK_STEP_M * s, yaw)
    note(m)
    walkWorst = { tris: Math.max(walkWorst.tris, m.tris), calls: Math.max(walkWorst.calls, m.calls), instances: Math.max(walkWorst.instances, m.instances) }
    await sleep(40)
  }
  check(walkWorst.tris <= TRI_BUDGET && walkWorst.calls <= CALL_BUDGET && walkWorst.instances <= INSTANCE_BUDGET, `a ${WALK_STEP_M * WALK_STEPS} m walk stays in budget while streaming`, `worst tris ${walkWorst.tris} calls ${walkWorst.calls} instances ${walkWorst.instances}`)

  // Revisit the first stop: the files now come from Cache Storage.
  const before = (await page.evaluate('__tour.requests().length'))
  const again = await settle(stops[0].node.x, stops[0].node.y, stops[0].node.z, 0)
  const fresh = (await page.evaluate(`__tour.requests().slice(${before})`))
  check(again.settled, 'the first stop settles again after the tour')
  check(fresh.every((r) => r.cached), 'revisiting the first stop reads every file from Cache Storage', `${fresh.length} reads, ${fresh.filter((r) => !r.cached).length} from the network`)
  const caches = await page.evaluate(`caches.keys()`)
  check(caches.length === 1 && caches[0] === `pocket-world-${key}`, 'one Cache Storage cache exists, named for the package key', caches.join(','))

  // No file of the package may fail, in the page or in the worker.
  const reqs = await page.evaluate('__tour.requests()')
  const bad = reqs.filter((r) => r.status >= 400)
  check(reqs.length > 0 && bad.length === 0, 'no package file request failed in the decode worker', `${reqs.length} requests${bad.length ? `, failed: ${bad.slice(0, 4).map((r) => `${r.status} ${r.path}`).join(' ')}` : ''}`)
  const perPath = new Map()
  for (const r of reqs) perPath.set(r.path, (perPath.get(r.path) ?? 0) + 1)
  const worstPaths = [...perPath].sort((p, q) => q[1] - p[1]).slice(0, 3)
  console.log(`  requests: ${reqs.length} reads of ${perPath.size} files; most read: ${worstPaths.map(([p, n]) => `${p} x${n}`).join(', ')}`)
  const problems = []
  for (const e of page.events) {
    if (e.method === 'Runtime.exceptionThrown') problems.push(`threw: ${e.params.exceptionDetails.exception?.description?.split('\n').slice(0, 2).join(' ') ?? e.params.exceptionDetails.text}`)
    else if (e.method === 'Runtime.consoleAPICalled' && e.params.type === 'error') problems.push(`console.error: ${e.params.args.map((x) => x.value ?? x.description).join(' ').slice(0, 300)}`)
    else if (e.method === 'Network.responseReceived' && e.params.response.status >= 400 && !e.params.response.url.endsWith('/favicon.ico')) problems.push(`${e.params.response.status} ${e.params.response.url.replace(BASE, '')}`)
    else if (e.method === 'Network.loadingFailed' && !e.params.canceled) problems.push(`failed ${e.params.errorText}`)
  }
  check(problems.length === 0, 'no exception, console error or 404 in the page', [...new Set(problems)].slice(0, 6).join(' | '))
  console.log(`  measured: worst triangles ${worst.tris}, draw calls ${worst.calls}, instances ${worst.instances}, terrain triangles held ${worst.terrain} (limit ${TERRAIN_BUDGET}); ${sawChunks} chunks over ${stops.length} stops`)
  check(worst.terrain <= TERRAIN_BUDGET, `terrain triangles held stay under ${TERRAIN_BUDGET}`, `${worst.terrain}`)
} finally {
  for (const c of children) c.kill()
}
console.log(failures === 0 ? '\nall ok' : `\n${failures} FAILED`)
process.exit(failures === 0 ? 0 : 1)
