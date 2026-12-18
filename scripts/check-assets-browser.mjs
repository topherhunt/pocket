// models.html in a real browser: the batch filter shows the newest batch alone, each of its tiles is a still the page drew and the dev
// server kept, and the detail page of a building, a creature and a person switches between LOD0, far card and source mesh with their
// triangle counts, and pans on a shift-drag.
//
//   node scripts/check-assets-browser.mjs        (ASSETS_BASE=http://localhost:6271 to use a running dev server)
//
// Otherwise starts its own Vite on ASSETS_VITE_PORT and a headless Chrome on ASSETS_CDP_PORT, and kills both.

import { spawn } from 'node:child_process'
import { launchChrome } from '../tmp/headless-chrome.mjs'
import { Page, sleep } from './lib/cdp.mjs'
import { readBatches } from '../tools/assets/batch.mjs'
import { assetIndex } from '../tools/assets/index.mjs'

const VITE_PORT = Number(process.env.ASSETS_VITE_PORT ?? 5491)
const CDP_PORT = Number(process.env.ASSETS_CDP_PORT ?? 9491)
const BASE = process.env.ASSETS_BASE ?? `http://127.0.0.1:${VITE_PORT}`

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
  while (Date.now() - t0 < ms) { if (await fn()) return true; await sleep(250) }
  return false
}

const batches = readBatches()
const latest = batches.at(-1)
const assets = assetIndex(process.cwd())
const pick = (test, what) => { const a = assets.find(test); if (!a) throw new Error(`check-assets-browser: no ${what} to open`); return a }
const building = pick((a) => a.set === 'building' && a.view && a.dense, 'meshed building')
const creature = pick((a) => a.view?.vat, 'roster creature')
const person = pick((a) => a.card === 'front', 'person')

if (!process.env.ASSETS_BASE) {
  if (await up(`${BASE}/`)) throw new Error(`port ${VITE_PORT} is in use; set ASSETS_VITE_PORT`)
  children.push(spawn('npx', ['vite', '--port', String(VITE_PORT), '--strictPort', '--host', '127.0.0.1'], { stdio: 'ignore', env: { ...process.env, POCKET_HTTP: '1' } }))
  if (!(await waitFor(() => up(`${BASE}/`), 90000))) throw new Error('vite did not come up')
}
try {
  const chrome = launchChrome({ port: CDP_PORT, profile: 'claude-assets-profile', lifetimeSec: 600 })
  children.push(chrome)
  const page = await Page.attach(CDP_PORT, chrome)
  await page.send('Network.enable')
  await page.send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false })
  const js = (expr) => page.evaluate(expr)
  const until = (expr, ms = 60000) => waitFor(() => js(expr).catch(() => false), ms)

  await page.send('Page.navigate', { url: `${BASE}/models.html?batch=${latest.n}` })
  check(await until('!!window.__assets'), 'the page loads its index')
  const options = await js(`[...document.querySelectorAll('.qa-batch option')].map((o) => o.textContent)`)
  check(options[1]?.startsWith(`Batch ${latest.n} (latest)`), 'the batch filter lists the newest batch first', options.slice(0, 3).join(' | '))
  const visible = await js(`[...document.querySelectorAll('.qa-tile')].filter((t) => t.style.display !== 'none').map((t) => t.dataset.id).sort().join()`)
  check(visible === [...latest.ids].sort().join(), `?batch=${latest.n} shows that batch alone`, visible)
  const drawn = await until(`window.__assets.queued === 0 && [...document.querySelectorAll('.qa-tile')].filter((t) => t.style.display !== 'none').every((t) => t.querySelector('.qa-still')?.naturalWidth > 0)`, 120000)
  check(drawn, 'every tile of the batch shows a still')
  const index = await (await fetch(`${BASE}/__assets`)).json()
  const kept = index.assets.filter((a) => latest.ids.includes(a.id) && a.view && !a.thumb).map((a) => a.id)
  check(kept.length === 0, 'the dev server keeps each still it was handed', kept.join(', '))
  const still = index.assets.find((a) => a.id === latest.ids[0]).thumb
  const head = still && await fetch(`${BASE}${still}`)
  check(head?.ok && head.headers.get('content-type') === 'image/webp', 'a kept still is served as WebP', still ?? 'none')

  // One asset's detail in `mode`: its stats line once its view is up.
  const open = async (a, mode) => {
    await js(`location.hash = ''`)
    await sleep(100)
    await js(`location.hash = ${JSON.stringify(a.id)}`)
    await until(`window.__assets.detailViews.length > 0`)
    // The page keeps the chosen LOD from one asset to the next, so pick it every time.
    await js(`document.querySelector('.qa-lod-${mode}').click()`)
    await until(`window.__assets.mode === ${JSON.stringify(mode)} && window.__assets.detailViews.length > 0`)
    await sleep(300)
    return js(`document.querySelector('.qa-stats').textContent`)
  }
  const lods = async (a) => { await open(a, 'lod0'); return js(`[...document.querySelectorAll('.qa-lods button')].map((b) => b.className.match(/qa-lod-(\\w+)/)[1]).join()`) }

  check(await lods(building) === 'lod0,card,dense', `${building.id} offers LOD0, far card and source mesh`)
  const lod0 = await open(building, 'lod0')
  check(/^LOD0: [\d,]+ triangles · texture \d+×\d+/.test(lod0), `${building.id}'s LOD0 gives its triangles and texture size`, lod0)
  const card = await open(building, 'card')
  check(/^far card, spun: 2 triangles · picture 128×128$/.test(card), `${building.id}'s far card is the game's 2-triangle spun card`, card)
  const dense = await open(building, 'dense')
  const n = (s) => Number(s.match(/([\d,]+) triangles/)[1].replace(/,/g, ''))
  check(n(dense) > n(lod0), `${building.id}'s source mesh has more triangles than its LOD0`, dense)

  await open(building, 'lod0')
  const box = await js(`JSON.stringify(document.querySelector('.qa-clip').getBoundingClientRect())`).then(JSON.parse)
  const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  const before = await js(`window.__assets.orbit.panX`)
  await page.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...at, button: 'left', buttons: 1, clickCount: 1, modifiers: 8 })
  await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at.x + 60, y: at.y, button: 'left', buttons: 1, modifiers: 8 })
  await page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: at.x + 60, y: at.y, button: 'left', buttons: 0, clickCount: 1, modifiers: 8 })
  const theta = await js(`window.__assets.orbit.theta`)
  const after = await js(`window.__assets.orbit.panX`)
  check(after > before && Math.abs(theta - 0.75) < 1e-9, 'a shift-drag pans the view without turning it', `panX ${before} -> ${after}, theta ${theta}`)
  await js(`document.querySelector('.qa-wire').click()`)
  check(await js(`window.__assets.detailViews.some((v) => { let w = false; v.body.root.traverse((o) => { w ||= !!o.userData.wire }); return w })`), '"show triangles" lays the wireframe over a static mesh')
  await js(`document.querySelector('.qa-wire').click()`)

  const creatureCard = await open(creature, 'card')
  check(/^far card, heading: 2 triangles/.test(creatureCard), `${creature.id}'s far card is its heading card`, creatureCard)
  const creatureLod = await open(creature, 'lod0')
  check(/^LOD0: [\d,]+ triangles · texture: a 256 px tile/.test(creatureLod), `${creature.id}'s LOD0 gives its triangles and its atlas tile`, creatureLod)
  const personCard = await open(person, 'card')
  check(/^far card, spun front/.test(personCard), `${person.id}'s far card is its spun front`, personCard)
  await js(`location.hash = ${JSON.stringify(person.id)}`)
  await page.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'l', code: 'KeyL', text: 'l' })
  check(await until(`window.__assets.mode === 'dense'`, 10000), 'L steps to the next LOD')

  const problems = []
  for (const e of page.events) {
    if (e.method === 'Runtime.exceptionThrown') problems.push(`threw: ${e.params.exceptionDetails.exception?.description?.split('\n').slice(0, 2).join(' ') ?? e.params.exceptionDetails.text}`)
    else if (e.method === 'Runtime.consoleAPICalled' && e.params.type === 'error') problems.push(`console.error: ${e.params.args.map((a) => a.value ?? a.description).join(' ').slice(0, 300)}`)
    else if (e.method === 'Network.responseReceived' && e.params.response.status >= 400 && !e.params.response.url.endsWith('/favicon.ico')) problems.push(`${e.params.response.status} ${e.params.response.url}`)
  }
  check(problems.length === 0, 'no errors on the way', [...new Set(problems)].slice(0, 6).join(' | '))
} finally {
  for (const c of children) c.kill()
}
console.log(failures === 0 ? '\ncheck-assets-browser: all ok' : `\ncheck-assets-browser: ${failures} FAILED`)
process.exit(failures === 0 ? 0 : 1)
