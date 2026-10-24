// Loads every debug scenario (src/v2/debug/scenarios.js, design/pocket/systems/debug-scenarios.md) in a real headless game page, waits for it to settle, asserts its key condition, and screenshots it into tmp/scenarios/. Also holds the save-safety promise: a jump leaves the real save key untouched and "back to my game" returns her to where she was. Needs `npm run bake:v3`. Slow (a software-GL boot, then about 20 s a scenario, 40 s for the cave), so it is not part of check-pocket; run it by hand.
//
//   node scripts/check-scenarios-browser.mjs [scenario-id ...]
//
// Starts its own Vite on SCEN_VITE_PORT (default 5495) and Chrome on SCEN_CDP_PORT (default 9495).

import { spawn } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { launchChrome } from '../tmp/headless-chrome.mjs'
import { Page, sleep } from './lib/cdp.mjs'
import { SCENARIOS } from '../src/v2/debug/scenarios.js'

// Vite serves a self-signed certificate.
process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0'

const VITE_PORT = Number(process.env.SCEN_VITE_PORT ?? 5495)
const CDP_PORT = Number(process.env.SCEN_CDP_PORT ?? 9495)
const OUT = 'tmp/scenarios'
const ONLY = process.argv.slice(2)
const SETTLE_MS = { 'cave-mouth': 40000, 'forest-fight': 6000 } // the wild moves on: a defender left standing wanders into her
const SETTLE_DEFAULT_MS = 20000
const REAL_KEY = 'v2.save.2.island'
const SENTINEL = '{"sentinel":"real save, must survive"}'

let failures = 0
const check = (ok, label, detail = '') => {
  if (!ok) failures++
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${label}${detail ? `   ${detail}` : ''}`)
}
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)

const children = []
const cleanup = () => { for (const c of children) c.kill() }
process.on('exit', cleanup)
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => process.exit(130))

const vite = spawn('npx', ['vite', '--port', String(VITE_PORT), '--strictPort'], { env: { ...process.env, NODE_TLS_REJECT_UNAUTHORIZED: '0' }, stdio: ['ignore', 'pipe', 'pipe'] })
children.push(vite)
let viteText = ''
vite.stdout.on('data', (b) => { viteText += b })
vite.stderr.on('data', (b) => { viteText += b })
for (let i = 0; ; i++) {
  try { if ((await fetch(`https://127.0.0.1:${VITE_PORT}/`)).ok) break } catch {}
  if (i > 120) throw new Error(`vite never came up on ${VITE_PORT}:\n${viteText}`)
  await sleep(500)
}

const chrome = launchChrome({ port: CDP_PORT, profile: `claude-scen-profile-${CDP_PORT}`, lifetimeSec: 1500 })
children.push(chrome)
const page = await Page.attach(CDP_PORT, chrome)
await page.send('Emulation.setDeviceMetricsOverride', { width: 800, height: 600, deviceScaleFactor: 1, mobile: false })
await page.send('Page.addScriptToEvaluateOnNewDocument', { source: 'try { localStorage.clear() } catch {}' })
await page.send('Page.navigate', { url: `https://127.0.0.1:${VITE_PORT}/?world=island` })
for (let i = 0; ; i++) {
  const up = await page.evaluate(`!!document.getElementById('boot')?.classList.contains('gone') && !!window.v2wildCreatures && !!window.v2scenarios`).catch(() => false)
  if (up) break
  if (i > 300) throw new Error(`the game never booted; errors: ${page.errors().join(' | ')}`)
  await sleep(1000)
}
check(page.errors().length === 0, 'the game boots with the scenario panel built and no page error')

mkdirSync(OUT, { recursive: true })
const state = () => page.evaluate('v2scenarios.state()')
const shot = async (id) => writeFileSync(`${OUT}/${id}.png`, Buffer.from((await page.send('Page.captureScreenshot', { format: 'png' })).data, 'base64'))
const wildList = () => page.evaluate(`v2wildCreatures.world.list.filter((c) => c.dying === null).map((c) => ({ id: c.id, form: c.form, reaction: c.reaction, x: c.x, z: c.z, mode: c.mode }))`)

await page.evaluate(`localStorage.setItem(${JSON.stringify(REAL_KEY)}, ${JSON.stringify(SENTINEL)})`)
const before = await state()
const ids = await page.evaluate('v2scenarios.ids')
const run = ONLY.length ? ids.filter((id) => ONLY.includes(id)) : ids

async function scenario(id) {
  console.log(`\n-- ${id}`)
  await page.evaluate(`v2scenarios.jump(${JSON.stringify(id)})`)
  await sleep(SETTLE_MS[id] ?? SETTLE_DEFAULT_MS)
  const s = await state()
  const here = { x: s.feet.x, z: s.feet.z }
  check(s.active === id, `${id}: it is the active scenario`, s.active === id ? '' : `active ${s.active}, blocked: ${s.blocked}`)
  check(s.saveKey.endsWith('.scenario'), `${id}: it plays in the scenario slot, not the real one`, s.saveKey)
  if (!SCENARIOS.find((sc) => sc.id === id).enter) check(dist(here, s.place) < 2, `${id}: she stands at the resolved place`, `${dist(here, s.place).toFixed(2)} m off`)
  const want = SCENARIOS.find((sc) => sc.id === id).hour
  check(Math.abs(s.hour - want) < 1.2, `${id}: the clock reads its hour, the minute a world hour runs on`, `${s.hour.toFixed(2)} h, wanted ${want}`)

  if (id === 'forest-fight') {
    const around = (await wildList()).map((c) => ({ ...c, d: dist(here, c), dot: (s.place.fx * (c.x - here.x) + s.place.fz * (c.z - here.z)) / dist(here, c) })).filter((c) => c.d < 60)
    const ahead = around.filter((c) => ['defend', 'stalk'].includes(c.reaction) && c.d >= 20 && c.d <= 35 && c.dot > 0.9)
    check(ahead.length > 0, 'forest-fight: a hostile creature stands 20-35 m ahead', (ahead.length ? ahead : around).map((c) => `${c.form}/${c.reaction}/${c.mode} ${c.d.toFixed(1)} m dot ${c.dot.toFixed(2)}`).join(', '))
  }
  if (id === 'labyrinth-door') check(dist(here, s.place.gate) <= 14, 'labyrinth-door: the entrance is within 14 m', `${dist(here, s.place.gate).toFixed(1)} m`)
  if (id === 'cave-mouth') {
    const caves = await page.evaluate(`(() => { const c = v2caves(); return { in: c.cave !== null, mouths: c.sites.mouths.map((m) => ({ x: m.x, z: m.z })) } })()`)
    const nearest = Math.min(...caves.mouths.map((m) => dist(here, m)))
    check(!caves.in && nearest <= 11, 'cave-mouth: she stands at a cave mouth, not yet inside', `${nearest.toFixed(1)} m`)
  }
  if (id === 'vault-summit' || id === 'vault-hall') {
    check(new Set(s.forms).size === 6, `${id}: six distinct apex creatures are in her six`, s.forms.join(', '))
    check(s.walking.length === 3, `${id}: three walk beside her`)
  }
  if (id === 'vault-summit') {
    const v = await page.evaluate(`(() => { const o = v2settlements.sites.find((s) => s.id === 'vault'); return { x: o.x, z: o.z } })()`)
    check(dist(here, v) > 60 && dist(here, v) < 125, 'vault-summit: the Vault is in view and its door not yet reached', `${dist(here, v).toFixed(1)} m`)
  }
  if (id === 'vault-hall') check(s.indoors !== null && s.indoors.startsWith('vault'), 'vault-hall: she is inside the Vault hall', `${s.indoors}`)
  if (id === 'zone-guardian') {
    const g = s.guardians.filter((e) => dist(here, e) < 160)
    check(g.length > 0, 'zone-guardian: a Guardian stands within 160 m', g.map((e) => `${e.id} ${dist(here, e).toFixed(0)} m`).join(', '))
  }
  check(page.errors().length === 0, `${id}: no page error`)
  await shot(id)
  console.log(`   screenshot ${OUT}/${id}.png`)
}

// The fight scenario runs last: while one is on, nothing can jump or leave.
for (const id of run.filter((id) => id !== 'forest-fight')) await scenario(id)

const after = await page.evaluate(`localStorage.getItem(${JSON.stringify(REAL_KEY)})`)
check(after === SENTINEL, 'the real save key is untouched by every jump')
if (run.length) {
  await page.evaluate('v2scenarios.leave()')
  await sleep(8000)
  const back = await state()
  check(back.active === null && back.saveKey === REAL_KEY, 'back to my game leaves the scenario slot for the real one')
  check(dist(back.feet, before.feet) < 3, 'back to my game returns her to where she stood', `${dist(back.feet, before.feet).toFixed(2)} m off`)
  check(page.errors().length === 0, 'no page error returning')
  await shot('back-to-my-game')
}

if (run.includes('forest-fight')) {
  await scenario('forest-fight')
  console.log('\n-- forest-fight, walking forward')
  const s = await state()
  const here = { x: s.feet.x, z: s.feet.z }
  check(!s.fighting, 'forest-fight: no fight starts until she walks forward')
  const lead = (await wildList()).filter((c) => c.reaction === 'defend').sort((a, b) => dist(here, a) - dist(here, b))[0]
  let fought = false, at = here
  for (let k = 0; k < 40 && !fought; k++) {
    at = { x: at.x + s.place.fx * 2, z: at.z + s.place.fz * 2 }
    await page.evaluate(`v2player.teleportTo(${at.x}, ${at.z})`)
    await sleep(1200)
    fought = (await state()).fighting
  }
  check(fought, 'forest-fight: walking forward starts a fight', `${lead.form}, stepped ${dist(at, here).toFixed(0)} m`)
  await shot('forest-fight-engaged')
}

console.log(failures === 0 ? '\nall scenario browser checks passed' : `\n${failures} scenario browser checks FAILED`)
process.exit(failures === 0 ? 0 : 1)
