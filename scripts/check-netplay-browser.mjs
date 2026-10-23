// Two real game pages in one relay room, standing together, diffed on what each shows (design/pocket/systems/netplay.md, "The browser harness").
//
//   node scripts/check-netplay-browser.mjs [--keep-going]
//
// Starts a private relay and a private Vite dev server (so no peer's server is touched), launches two headless Chromes through tmp/headless-chrome.mjs on ports 9311 and 9312, boots page A, lets the room's clock run, boots page B late, and stands both players side by side at each scenario's spot. Every subsystem in scripts/lib/netplay-dumps.mjs is dumped from both and compared over the creatures within RANGE_M of both players.
// Slow (two software-GL game boots, about two minutes) and memory hungry, so it is not part of check-pocket; run it by hand.

import { spawn } from 'node:child_process'
import { launchChrome } from '../tmp/headless-chrome.mjs'
import { Page, sleep } from './lib/cdp.mjs'
import { DUMPS } from './lib/netplay-dumps.mjs'
import { diffRows, persistent } from './lib/netplay-diff.mjs'

const RELAY_PORT = Number(process.env.TWINS_RELAY_PORT ?? 3311)
const VITE_PORT = Number(process.env.TWINS_VITE_PORT ?? 5311)
const PORTS = [9311, 9312]
const ROOM = `twins-${Date.now().toString(36)}`
// Players this far apart, comparing what is within RANGE_M of both: inside every layer's cull range.
const APART_M = 6
const RANGE_M = 24
const SETTLE_MS = 9000
const SAMPLES = Number(process.env.TWINS_SAMPLES ?? 3)
// Run only the scenarios whose name contains this text.
const ONLY = process.env.TWINS_ONLY ?? ''

let failures = 0
const check = (ok, label, detail = '') => {
  if (!ok) failures++
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${label}${detail ? `   ${detail}` : ''}`)
}

const children = []
const run = (cmd, args, env) => {
  const child = spawn(cmd, args, { env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] })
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

const waitFor = async (what, fn, ms) => {
  const t0 = Date.now()
  while (Date.now() - t0 < ms) { if (await fn()) return; await sleep(500) }
  throw new Error(`timed out waiting for ${what}`)
}
const up = async (url) => { try { return (await fetch(url)).ok } catch { return false } }

async function bootPage(port, profile) {
  const chrome = launchChrome({ port, profile, lifetimeSec: 900 })
  children.push(chrome)
  const page = await Page.attach(port, chrome)
  await page.send('Emulation.setDeviceMetricsOverride', { width: 640, height: 400, deviceScaleFactor: 1, mobile: false })
  await page.send('Page.navigate', { url: `http://127.0.0.1:${VITE_PORT}/?room=${ROOM}` })
  await waitFor('the game to boot', () => page.evaluate(`!!document.getElementById('boot')?.classList.contains('gone') && !!window.v2creatureNet`), 240000)
  return page
}

const standAt = (page, x, z) => page.evaluate(`(() => { const p = v2player; p.setFlying(true); p.rig.position.set(${x}, v2walk.heightAt(${x}, ${z}) + 2.5, ${z}) })()`)
const position = (page) => page.evaluate(`(() => ({ x: v2player.rig.position.x, z: v2player.rig.position.z }))()`)

/** One sample of every subsystem from `page`, with the room's second it was taken at and where its player stands. */
async function sample(page) {
  const out = { dumps: {} }
  out.t = await page.evaluate('v2creatureNet.clock.seconds')
  out.at = await position(page)
  for (const [name, { expr }] of Object.entries(DUMPS)) out.dumps[name] = await page.evaluate(expr)
  return out
}

/** The first row of subsystem `name` page `page` holds after standing at each of `probes`, or null: a creature for the scenario to stand beside. */
async function focusOn(page, name, probes) {
  for (const [x, z] of probes) {
    await standAt(page, x, z)
    await sleep(SETTLE_MS)
    const rows = await page.evaluate(DUMPS[name].expr)
    if (rows && rows.length) return rows[0]
  }
  return null
}

const pages = []
try {
  if (await up(`http://127.0.0.1:${VITE_PORT}/`) || await up(`http://127.0.0.1:${RELAY_PORT}/`)) throw new Error(`port ${VITE_PORT} or ${RELAY_PORT} is already in use; set TWINS_VITE_PORT and TWINS_RELAY_PORT`)
  const relay = run('node', ['server/src/main.js'], { PORT: String(RELAY_PORT) })
  const vite = run('npx', ['vite', '--config', 'tmp/vite-twins.config.mjs'], { TWINS_RELAY_PORT: String(RELAY_PORT), TWINS_VITE_PORT: String(VITE_PORT) })
  await waitFor('the relay', () => /listening/.test(relay.text), 20000)
  await waitFor('vite', () => up(`http://127.0.0.1:${VITE_PORT}/`), 60000)

  const A = await bootPage(PORTS[0], 'claude-twins-a')
  pages.push(A)
  console.log(`A booted at room second ${(await A.evaluate('v2creatureNet.clock.seconds')).toFixed(1)}`)
  const spot = await A.evaluate(`JSON.stringify(v2towns.towns[0])`).then((s) => JSON.parse(s))
  await standAt(A, spot.x, spot.z)
  await sleep(20000)
  const B = await bootPage(PORTS[1], 'claude-twins-b')
  pages.push(B)
  console.log(`B booted at room second ${(await B.evaluate('v2creatureNet.clock.seconds')).toFixed(1)}`)
  check(await A.evaluate('v2creatureNet.netplay.id') !== await B.evaluate('v2creatureNet.netplay.id'), 'the two pages are two clients of the relay')
  await waitFor('each to see the other', async () => (await A.evaluate('v2creatureNet.netplay.snapshots.at(-1)?.peers.length ?? 0')) > 0 && (await B.evaluate('v2creatureNet.netplay.snapshots.at(-1)?.peers.length ?? 0')) > 0, 30000)
  check(Math.abs((await A.evaluate('v2creatureNet.clock.seconds')) - (await B.evaluate('v2creatureNet.clock.seconds'))) < 0.5, 'both read the same room clock to half a second')

  // Each scenario stands the two players beside the first `focus` creature page A finds at the probes, or at a fixed spot.
  const scenarios = [
    { name: `town ${spot.name}`, spot },
    { name: 'wildlife', focus: 'wildlife', probes: [[spot.x + 60, spot.z + 60], [spot.x - 80, spot.z + 40], [spot.x + 120, spot.z - 90]] },
    { name: 'wild striders', focus: 'wildStriders', probes: [[spot.x - 110, spot.z - 7], [spot.x + 30, spot.z + 170]] },
    { name: 'wild roster', focus: 'wildCreatures', probes: [[0, 0], [-500, 200], [400, -300]] },
    { name: 'dragons', focus: 'dragons', probes: [[-804, -191], [-1824, -928], [-1700, -800]] },
    { name: 'snowmen', focus: 'snowmen', probes: [[-1824, -928], [-1500, -600], [-2000, -1200]] },
  ]
  for (const sc of scenarios.filter((x) => x.name.includes(ONLY))) {
    console.log(`\nscenario: ${sc.name}`)
    let at = sc.spot
    if (sc.focus) {
      at = await focusOn(A, sc.focus, sc.probes)
      if (!at) { console.log(`  --   no ${sc.focus} found at the probes`); continue }
      console.log(`  standing beside ${at.key} (${at.kind}) at ${at.x.toFixed(0)}, ${at.z.toFixed(0)}`)
    }
    await standAt(A, at.x + 3, at.z)
    await standAt(B, at.x + 3 + APART_M, at.z)
    await sleep(SETTLE_MS)
    const diffs = Object.fromEntries(Object.keys(DUMPS).map((n) => [n, []]))
    const held = Object.fromEntries(Object.keys(DUMPS).map((n) => [n, 0]))
    const timeline = []
    for (let n = 0; n < SAMPLES; n++) {
      const [a, b] = await Promise.all([sample(A), sample(B)])
      timeline.push([a, b])
      for (const [name, { speed }] of Object.entries(DUMPS)) {
        if (a.dumps[name] === null || b.dumps[name] === null) continue
        diffs[name].push(diffRows({ t: a.t, at: a.at, rows: a.dumps[name] }, { t: b.t, at: b.at, rows: b.dumps[name] }, { range: RANGE_M, speed }))
        held[name] = Math.max(held[name], diffs[name].at(-1).common)
      }
      await sleep(3000)
    }
    // TWINS_PROBE is a page expression whose result is printed for each page after the samples, to see why a difference sticks.
    if (process.env.TWINS_PROBE) for (const [label, page] of [['A', A], ['B', B]]) console.log(`  probe ${label}: ${await page.evaluate(process.env.TWINS_PROBE)}`)
    for (const [name, list] of Object.entries(diffs)) {
      if (list.length === 0) { console.log(`  --   ${name}: not booted here`); continue }
      const p = persistent(list)
      const bad = Object.entries(p).filter(([, v]) => v.length)
      check(bad.length === 0, `${name}: both clients show the same ${held[name]} creatures in the same state and place`, bad.map(([k, v]) => `${k}: ${v.slice(0, 4).join('; ')}`).join(' | '))
      // Each sample's rows for the differing keys, A beside B, so a state that flips can be told from one that sticks.
      for (const key of new Set(bad.flatMap(([, v]) => v.map((e) => e.split(' ')[0])))) {
        for (const [a, b] of timeline) {
          const row = (s) => { const r = s.dumps[name].find((q) => q.key === key); return r ? `${r.state} @${r.x.toFixed(1)},${r.z.toFixed(1)}` : 'absent' }
          console.log(`         ${key} t=${a.t.toFixed(1)}/${b.t.toFixed(1)}  A ${row(a)}  |  B ${row(b)}`)
        }
      }
    }
  }
  for (const p of [A, B]) for (const e of p.errors()) check(false, 'the page threw', e)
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
