// A real game page in a cave hermit's grove (design/pocket/peoples/dwellings.md, Hermitages): his hut stands in the grove with the hermit drawn before it, walking into the hut's door opens his room with him seated in it, and leaving it returns her to the grove in front of the same door, not to the surface.
//
//   node scripts/check-hermitage-caves-browser.mjs     (writes tmp/hermitage-cave-door.png)
//
// Starts its own Vite on VITE_PORT (strictPort) and a headless Chrome on CDP_PORT, and kills both. Slow (a software-GL game boot, about two minutes), so it is not part of check-pocket; run it by hand.

import { spawn } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { launchChrome } from '../tmp/headless-chrome.mjs'
import { Page, sleep } from './lib/cdp.mjs'

const VITE_PORT = Number(process.env.HERMIT_VITE_PORT ?? 5485)
const CDP_PORT = Number(process.env.HERMIT_CDP_PORT ?? 9485)
const CAVE_OY = -2000

let failures = 0
const check = (ok, label, detail = '') => {
  if (!ok) failures++
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${label}${detail ? `   ${detail}` : ''}`)
}

const children = []
process.on('exit', () => { for (const c of children) c.kill() })
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => process.exit(130))
const up = async (url) => { try { return (await fetch(url)).ok } catch { return false } }
const waitFor = async (what, fn, ms) => {
  const t0 = Date.now()
  console.log(`  ... waiting for ${what}`)
  while (Date.now() - t0 < ms) { if (await fn()) return; await sleep(500) }
  throw new Error(`timed out waiting for ${what}`)
}

if (await up(`https://127.0.0.1:${VITE_PORT}/`)) throw new Error(`port ${VITE_PORT} is in use; set HERMIT_VITE_PORT`)
process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0'
const vite = spawn('npx', ['vite', '--port', String(VITE_PORT), '--strictPort', '--host', '127.0.0.1'], { stdio: 'ignore' })
children.push(vite)
try {
  await waitFor('vite', () => up(`https://127.0.0.1:${VITE_PORT}/`), 90000)
  const chrome = launchChrome({ port: CDP_PORT, profile: 'claude-hermit-profile', lifetimeSec: 900 })
  children.push(chrome)
  const page = await Page.attach(CDP_PORT, chrome)
  await page.send('Emulation.setDeviceMetricsOverride', { width: 900, height: 560, deviceScaleFactor: 1, mobile: false })
  await page.send('Page.navigate', { url: `https://127.0.0.1:${VITE_PORT}/?world=island` })
  await waitFor('the game to boot', () => page.evaluate(`!!document.getElementById('boot')?.classList.contains('gone') && !!window.v2caves && !!window.v2dwelling`), 300000)
  const logs = () => page.events.filter((e) => e.method === 'Runtime.consoleAPICalled').map((e) => e.params.args.map((a) => a.value).join(' '))
  const state = async () => JSON.parse(await page.evaluate(`JSON.stringify({ cave: v2caves().cave === null ? null : { sys: v2caves().cave.sys.id, door: v2caves().cave.door }, feet: (({ x, y, z }) => ({ x, y, z }))(v2player.originPosition()) })`))
  const settle = async (ms = 9000) => { await sleep(ms) }

  const hermits = JSON.parse(await page.evaluate(`JSON.stringify(v2caves().sites.hermits.map((h) => ({ ...h, mouths: v2caves().sites.systems[h.system].mouths, cellars: v2caves().sites.systems[h.system].cellars })))`))
  check(hermits.length === 2, 'the booted island sites two cave hermits', hermits.map((h) => `${h.id} in system ${h.system}`).join(', '))
  const h = hermits[0]
  const door = h.mouths.length + h.cellars.length

  // In by the system's first mouth, then to the hermit's door: 3 m from it, facing it.
  await page.evaluate(`v2cave(${h.mouths[0]})`)
  await waitFor('the cave to open', () => page.evaluate('v2caves().cave !== null'), 120000)
  await settle(4000)
  const plan = JSON.parse(await page.evaluate(`JSON.stringify(v2caves().build.plan.doors[${door}])`))
  const place = (back) => page.evaluate(`(() => { const p = v2player, d = ${JSON.stringify(plan)}; p.teleportTo(d.x + d.dx * ${back - 3.5}, d.z + d.dz * ${back - 3.5}, d.y + ${CAVE_OY}); p.rig.rotateY(Math.atan2(-d.dx, -d.dz) - p.headYaw()); 0 })()`)
  await place(3.5)
  await settle(3000)
  const shot = await page.send('Page.captureScreenshot', { format: 'png' })
  writeFileSync(new URL('../tmp/hermitage-cave-door.png', import.meta.url), Buffer.from(shot.data, 'base64'))
  const before = await state()
  check(before.cave !== null && before.cave.sys === h.system && before.feet.y < CAVE_OY / 2, 'she stands in the hermit\'s cave before his door', JSON.stringify(before.cave))
  const grove = JSON.parse(await page.evaluate(`JSON.stringify(v2caves().build.plan.graph.nodes.filter((n) => n.grove === true).map((n) => ({ i: n.i, entry: n.entry })))`))
  check(grove.length === 1 && grove[0].entry === door, 'the cave\'s hermit door is its grove\'s hut door', JSON.stringify(grove))
  const drawn = () => page.evaluate(`(() => { const c = v2townsfolk.guestFolk.get('speaker:${h.id}'); return c === undefined ? null : { y: c.pose.y, hidden: c.hidden, puppet: !!c.puppet } })()`)
  await waitFor('the hermit to be drawn', async () => (await drawn()) !== null, 120000).catch(() => {})
  const figure = await drawn()
  check(figure !== null && figure.y < CAVE_OY / 2 && figure.y > CAVE_OY - 5, 'the hermit is drawn standing in the grove under the cave\'s heights', JSON.stringify(figure))

  // Walk at the door: the cave's door test opens his room.
  page.events.length = 0
  const key = (type) => page.send('Input.dispatchKeyEvent', { type, key: 'w', code: 'KeyW', windowsVirtualKeyCode: 87 })
  await key('keyDown')
  await sleep(7500)
  await key('keyUp')
  await waitFor('his room to open', () => page.evaluate('v2caves().cave === null'), 60000).catch(() => {})
  await settle(4000)
  const inside = await state()
  console.log('  after the walk, feet', JSON.stringify(inside.feet))
  check(logs().some((t) => t.includes(`dwelling ${h.id}:0 hermit`)) && inside.cave === null, 'walking into the door opens the hermit\'s room and leaves the cave', logs().filter((t) => t.includes('dwelling')).join(' | '))
  check(inside.feet.y > -1000, 'his room stands in the overworld\'s heights, not under the cave\'s', `y ${inside.feet.y.toFixed(0)}`)
  await waitFor('the hermit to be drawn in his room', async () => (await drawn()) !== null, 60000).catch(() => {})
  const seated = await drawn()
  check(seated !== null && Math.abs(seated.y - inside.feet.y) < 3, 'he sits in his room with her', JSON.stringify(seated))

  // Out: back into the same cave by the same door, under the rock.
  page.events.length = 0
  if (inside.cave !== null) throw new Error('stopped: the walk did not take her through the door')
  await page.evaluate('v2dwelling(null)')
  await waitFor('the cave to open again', () => page.evaluate('v2caves().cave !== null'), 120000).catch(() => {})
  await settle(4000)
  const out = await state()
  check(out.cave !== null && out.cave.sys === h.system && out.cave.door === door, 'leaving his room returns her to the same cave door', JSON.stringify(out.cave))
  check(out.feet.y < CAVE_OY / 2 && Math.hypot(out.feet.x - plan.x, out.feet.z - plan.z) < 1.5, 'she stands where she came in, under the cave', `${Math.hypot(out.feet.x - plan.x, out.feet.z - plan.z).toFixed(2)} m from the door's arrival`)
  check(page.errors().length === 0, 'no page errors on the round trip', page.errors().join(' | '))
} finally {
  for (const c of children) c.kill()
}
console.log(failures === 0 ? '\nall ok' : `\n${failures} FAILED`)
process.exit(failures === 0 ? 0 : 1)
