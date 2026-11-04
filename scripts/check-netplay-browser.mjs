// Two real v5 game pages in one relay room (design/pocket/systems/v5-client.md Netplay: two browsers; design/pocket/systems/netplay.md Twin clients): the same index.html game in two headless Chromes, B joining late, diffed on what each holds.
//
//   node scripts/check-netplay-browser.mjs
//
// Starts a private relay and a private Vite (POCKET_HTTP=1, strictPort, localhost) and two Chromes through tmp/headless-chrome.mjs, and kills only the processes it started. A page is `/?room=ROOM&relay=ws://...&save=off`; its game is window.__game, PocketGame is __game.play.game and the net layer __game.net. Checks: both read the room's clock; each sees the other and dresses it; the wild creatures within RANGE_M of both players agree in species, level and place (a difference counts only if it holds in every sample); a sleep waits for the other sleeper and then moves both clocks by the same hours; no page throws.
// Slow (two software-GL boots) and memory hungry: run it by hand.

import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { launchChrome } from '../tmp/headless-chrome.mjs'
import { Page, sleep } from './lib/cdp.mjs'

const ROOT = resolve(import.meta.dirname, '..')
const VITE_PORT = Number(process.env.NET_VITE_PORT ?? 5531)
const RELAY_PORT = Number(process.env.NET_RELAY_PORT ?? 3531)
const PORTS = [Number(process.env.NET_CDP_A ?? 9531), Number(process.env.NET_CDP_B ?? 9532)]
const ROOM = `twins-${Date.now().toString(36)}`
const BASE = `http://127.0.0.1:${VITE_PORT}`
const RELAY = `ws://127.0.0.1:${RELAY_PORT}/ws`
const APART_M = 4
const RANGE_M = 24
// Far enough from a creature that neither player sets off its reaction to her.
const CALM_M = 20
const LATE_MS = 20000
const SAMPLES = 3
const SAMPLE_GAP_MS = 2500
// A creature's place is closed-form in the room's second, so two samples taken apart differ by at most its speed times the gap.
const SPEED_MPS = 8
const BASE_TOL_M = 1

let failures = 0
const check = (ok, label, detail = '') => {
  if (!ok) failures++
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${label}${detail ? `   ${detail}` : ''}`)
}

const children = []
const spawned = (cmd, args, env) => {
  const child = spawn(cmd, args, { cwd: ROOT, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] })
  let out = ''
  child.stdout.on('data', (b) => { out += b })
  child.stderr.on('data', (b) => { out += b })
  Object.defineProperty(child, 'text', { get: () => out })
  children.push(child)
  return child
}
const cleanup = () => { for (const c of children) c.kill() }
process.on('exit', cleanup)
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => process.exit(130))

const waitFor = async (what, fn, ms, every = 300) => {
  const t0 = Date.now()
  while (Date.now() - t0 < ms) { if (await fn().catch(() => false)) return; await sleep(every) }
  throw new Error(`timed out waiting for ${what}`)
}
const up = async (url) => { try { return (await fetch(url)).ok } catch { return false } }

const GAME = '__game.play.game'

async function bootPage(port, profile) {
  const chrome = launchChrome({ port, profile, lifetimeSec: 900 })
  children.push(chrome)
  const page = await Page.attach(port, chrome)
  await page.send('Emulation.setDeviceMetricsOverride', { width: 640, height: 400, deviceScaleFactor: 1, mobile: false })
  await page.send('Page.navigate', { url: `${BASE}/?room=${ROOM}&relay=${encodeURIComponent(RELAY)}&save=off` })
  await waitFor('the game to boot into the room', () => page.evaluate('window.__game !== undefined && __game.net !== null && __game.net.netplay.time !== null && __game.fade.state === "clear"'), 300000, 500)
  return page
}

/** Stand her at (x, z) at `y` (default the ground there): the target's walk tile is made resident, the rig and the game's player both put there (the loop pulls the rig back to a player that disagrees). */
async function goTo(page, x, z, y = null) {
  await page.evaluate(`(async () => {
    const { tileOf } = await import('/src/world/format.js')
    const t = tileOf(${x}, ${z})
    await __game.walkTiles.load(t.i, t.j)
    if (!__game.walkTiles.update(${x}, ${z})) throw new Error('the tile under the target is not resident')
    const y = ${y === null ? `__game.ground.heightAt(${x}, ${z}, 300)` : y}
    __game.player.teleportTo(${x}, ${z}, y)
    ${GAME}.teleport(${x}, y, ${z})
  })()`)
  const off = () => page.evaluate('(() => { const r = __game.rig.position; return Math.hypot(r.x - ' + x + ', r.z - ' + z + ') })()')
  try { await waitFor(`her view at ${x.toFixed(0)}, ${z.toFixed(0)}`, async () => (await off()) < 1.5, 120000, 500) } catch (e) { throw new Error(`${e.message}; the view is ${(await off()).toFixed(1)} m off`) }
}

const here = (page) => page.evaluate(`(() => { const p = ${GAME}.player; return { x: p.x, z: p.z } })()`)

/** One sample: the room's second as this page's game reads it, where its player stands, and its wild creatures. */
const sample = (page) => page.evaluate(`(() => { const g = ${GAME}; return { seconds: g.clock.seconds, hour: g.clock.hour, at: { x: g.player.x, z: g.player.z }, creatures: g.wild.dump() } })()`)

/** Creatures within RANGE_M of both players, keyed by id; the differences between what each page shows of them. */
function diffSample(a, b) {
  const near = (s, p) => new Map(s.creatures.filter((c) => Math.hypot(c.x - p.x, c.z - p.z) <= RANGE_M).map((c) => [c.id, c]))
  const [na, nb] = [near(a, a.at), near(b, b.at)]
  const bothNear = (c, s) => Math.hypot(c.x - s.at.x, c.z - s.at.z) <= RANGE_M
  const tol = BASE_TOL_M + SPEED_MPS * Math.abs(a.seconds - b.seconds)
  const out = []
  let common = 0
  for (const [id, ca] of na) {
    const cb = b.creatures.find((c) => c.id === id)
    if (cb === undefined) { if (bothNear({ x: ca.x, z: ca.z }, b)) out.push(`${id} only on A`); continue }
    common++
    if (ca.species !== cb.species || ca.level !== cb.level) out.push(`${id} ${ca.species} L${ca.level} vs ${cb.species} L${cb.level}`)
    else if (Math.hypot(ca.x - cb.x, ca.z - cb.z) > tol) out.push(`${id} ${Math.hypot(ca.x - cb.x, ca.z - cb.z).toFixed(1)} m apart (tolerance ${tol.toFixed(1)}), ${ca.state} vs ${cb.state}`)
  }
  for (const [id, cb] of nb) if (!a.creatures.some((c) => c.id === id) && bothNear({ x: cb.x, z: cb.z }, a)) out.push(`${id} only on B`)
  return { out, common }
}

const pages = []
try {
  if (!existsSync(resolve(ROOT, 'public/world/latest.json'))) throw new Error('no public/world/latest.json; run node scripts/ensure-bake.mjs')
  if (await up(`${BASE}/`) || await up(`http://127.0.0.1:${RELAY_PORT}/`)) throw new Error(`port ${VITE_PORT} or ${RELAY_PORT} is in use; set NET_VITE_PORT and NET_RELAY_PORT`)
  const relay = spawned('node', ['server/src/main.js'], { PORT: String(RELAY_PORT) })
  const vite = spawned('node', ['node_modules/vite/bin/vite.js', '--port', String(VITE_PORT), '--strictPort', '--host', '127.0.0.1'], { POCKET_HTTP: '1' })
  await waitFor('the relay', async () => /listening/.test(relay.text), 20000)
  await waitFor('vite', () => up(`${BASE}/`), 90000)

  const A = await bootPage(PORTS[0], 'claude-net-a')
  pages.push(A)
  console.log(`A booted at room second ${(await A.evaluate(`${GAME}.clock.seconds`)).toFixed(1)}`)
  await sleep(LATE_MS)
  const B = await bootPage(PORTS[1], 'claude-net-b')
  pages.push(B)
  console.log(`B booted at room second ${(await B.evaluate(`${GAME}.clock.seconds`)).toFixed(1)}`)

  check(await A.evaluate('__game.net.netplay.id') !== await B.evaluate('__game.net.netplay.id'), 'the two pages are two clients of the relay')
  const sec = async () => (await Promise.all([A, B].map((p) => p.evaluate(`${GAME}.clock.seconds`))))
  const [sa, sb] = await sec()
  check(sa > LATE_MS / 1000 && Math.abs(sa - sb) < 1, `B joined ${LATE_MS / 1000} s late and both read the room's clock to a second`, `A ${sa.toFixed(2)} B ${sb.toFixed(2)}`)
  check(await A.evaluate(`${GAME}.log.some((e) => e.type === 'tick' && Number.isFinite(e.now))`), 'ticks carry the room\'s now')

  // Stand B beside A.
  const a0 = await here(A)
  await goTo(B, a0.x + APART_M, a0.z)
  await waitFor('each to see the other', async () => (await A.evaluate('__game.net.netplay.peers.size')) === 1 && (await B.evaluate('__game.net.netplay.peers.size')) === 1, 30000)
  check(true, 'each page sees one peer on the relay')
  await waitFor('each to dress the other', async () => (await Promise.all([A, B].map((p) => p.evaluate('[...__game.net.avatars.peers.values()].every((q) => q.body !== null) && __game.net.avatars.peers.size === 1')))).every(Boolean), 60000, 500)
  check(true, 'each page draws the other as a villager body')
  // How far each page's copy of the other's head is from where the other's own camera is.
  const headsApart = () => Promise.all([[A, B], [B, A]].map(async ([p, q]) => {
    const seen = await p.evaluate('(() => { const q = [...__game.net.netplay.peers.values()][0]; return { x: q.pose[0], z: q.pose[2] } })()')
    const real = await q.evaluate('(() => { const v = new (__game.camera.position.constructor)(); __game.camera.getWorldPosition(v); return { x: v.x, z: v.z } })()')
    return Math.hypot(seen.x - real.x, seen.z - real.z)
  }))
  await waitFor('each page to hold the other\'s head where the other stands', async () => (await headsApart()).every((d) => d < 1.5), 20000).catch(() => {})
  const apart = await headsApart()
  check(apart.every((d) => d < 1.5), 'each page holds the other\'s head where the other stands', apart.map((d) => d.toFixed(2)).join(' / '))

  // The wild they share, over the same spot.
  const wild = await A.evaluate(`(() => { const p = ${GAME}.player; return ${GAME}.wild.dump().map((c) => ({ ...c, d: Math.hypot(c.x - p.x, c.z - p.z) })).sort((a, b) => a.d - b.d)[0] ?? null })()`)
  check(wild !== null, 'the wild has a settled creature to stand beside')
  await goTo(A, wild.x, wild.z - CALM_M)
  await goTo(B, wild.x + APART_M, wild.z - CALM_M)
  await sleep(8000)
  const timeline = []
  for (let n = 0; n < SAMPLES; n++) {
    const [a, b] = await Promise.all([sample(A), sample(B)])
    timeline.push({ a, b, ...diffSample(a, b) })
    await sleep(SAMPLE_GAP_MS)
  }
  const stuck = timeline[0].out.filter((e) => timeline.every((t) => t.out.some((o) => o.split(' ')[0] === e.split(' ')[0])))
  const common = Math.max(...timeline.map((t) => t.common))
  check(common > 0 && stuck.length === 0, `both pages show the same ${common} wild creatures within ${RANGE_M} m of both, in species, level and place`, stuck.slice(0, 4).join('; '))
  check(timeline.every((t) => Math.abs(t.a.hour - t.b.hour) < 0.05), 'the clock hour agrees in every sample', timeline.map((t) => `${t.a.hour.toFixed(3)}/${t.b.hour.toFixed(3)}`).join(' '))

  // A sleep waits for the other sleeper, then both clocks move by the same hours.
  const bed = await A.evaluate(`(async () => { const { hutLayout } = await import('/src/v2/layers/hut.js'); const b = hutLayout(__game.play.game.world.places.hut).beds[0]; return { x: b.x, z: b.z, floor: b.floor } })()`)
  await goTo(A, bed.x + 1, bed.z, bed.floor)
  await goTo(B, bed.x + 1.5, bed.z, bed.floor)
  const skip0 = await A.evaluate(`${GAME}.clock.skipHours`)
  const hours = await A.evaluate(`(() => { try { return ${GAME}.sleep(0) } catch (e) { return e.message + ' (player ' + JSON.stringify(${GAME}.player) + ', rig ' + __game.rig.position.toArray() + ')' } })()`)
  if (typeof hours !== 'number') throw new Error(`A cannot sleep: ${hours}`)
  await sleep(3000)
  check(await A.evaluate(`${GAME}.sleeping !== null`) && await A.evaluate(`${GAME}.clock.skipHours`) === skip0, 'A asleep alone: the room\'s clock stands', `slept ${hours.toFixed(1)} h pending`)
  await B.evaluate(`${GAME}.sleep(0)`)
  await waitFor('the room to sleep through', async () => (await Promise.all([A, B].map((p) => p.evaluate(`${GAME}.sleeping === null && ${GAME}.clock.skipHours > ${skip0}`)))).every(Boolean), 30000)
  const [ka, kb] = await Promise.all([A, B].map((p) => p.evaluate(`({ skip: ${GAME}.clock.skipHours, hour: ${GAME}.clock.hour })`)))
  check(ka.skip === kb.skip && Math.abs(ka.skip - skip0 - hours) < 0.01 && Math.abs(ka.hour - kb.hour) < 0.05, `both asleep: both clocks moved ${(ka.skip - skip0).toFixed(1)} h to hour ${ka.hour.toFixed(2)}`, `A ${ka.hour.toFixed(3)} B ${kb.hour.toFixed(3)}`)

  for (const [label, p] of [['A', A], ['B', B]]) for (const e of p.errors()) check(false, `page ${label} threw`, e)
  check(true, 'no page threw')
  A.close()
  B.close()
} catch (err) {
  for (const p of pages) for (const e of p.errors()) console.log(`  page error: ${e}`)
  console.log(` FAIL  ${err.stack ?? err}`)
  failures++
}
cleanup()
console.log(failures ? `\n${failures} failing` : '\nall ok')
process.exit(failures ? 1 : 0)
