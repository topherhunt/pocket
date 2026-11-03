// The v5 pages open in a real browser: the hand-written lab in each biome, one baked room per biome in the lab, the island viewer and the world viewer each reach window.__shot and keep rendering with no page exception, console error or failed request. check-v5-lab.mjs judges the terrain; this catches the page around it breaking.
//
//   node scripts/check-v5-lab-browser.mjs
//
// Starts its own Vite on V5_VITE_PORT (strictPort) and a headless Chrome on V5_CDP_PORT, and kills both. Needs the island bake (node scripts/bake-v5-island.mjs).

import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { launchChrome } from '../tmp/headless-chrome.mjs'
import { Page, sleep } from './lib/cdp.mjs'

const VITE_PORT = Number(process.env.V5_VITE_PORT ?? 5487)
const CDP_PORT = Number(process.env.V5_CDP_PORT ?? 9487)
const BASE = `http://127.0.0.1:${VITE_PORT}`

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
  while (Date.now() - t0 < ms) { if (await fn()) return true; await sleep(500) }
  return false
}

const bake = JSON.parse(readFileSync(new URL('../public/world-v5/index.json', import.meta.url), 'utf8'))
const firstOf = new Map()
for (const r of bake.rooms) if (!firstOf.has(r.biome)) firstOf.set(r.biome, r.id)
const pages = [
  // The hand-written lab has no neighbours to plant bank trees, so its canyon and desert are the only pages with a tree bank that never gets a tree.
  ...[...firstOf.keys()].map((biome) => [`the hand-written lab (${biome})`, `/v5-lab.html?biome=${biome}`]),
  ...[...firstOf].map(([biome, id]) => [`lab room ${id} (${biome})`, `/v5-lab.html?seed=${bake.seed}&rooms=${bake.rooms.length}&room=${id}`]),
  ['the island viewer', '/v5-island.html'],
  ['the world viewer', `/v5-world.html?seed=${bake.seed}&rooms=${bake.rooms.length}`],
]

if (await up(`${BASE}/`)) throw new Error(`port ${VITE_PORT} is in use; set V5_VITE_PORT`)
const vite = spawn('npx', ['vite', '--port', String(VITE_PORT), '--strictPort', '--host', '127.0.0.1'], { stdio: 'ignore', env: { ...process.env, POCKET_HTTP: '1' } })
children.push(vite)
try {
  if (!(await waitFor(() => up(`${BASE}/`), 90000))) throw new Error('vite did not come up')
  const chrome = launchChrome({ port: CDP_PORT, profile: 'claude-v5-lab-profile', lifetimeSec: 900 })
  children.push(chrome)
  const page = await Page.attach(CDP_PORT, chrome)
  await page.send('Network.enable')
  await page.send('Emulation.setDeviceMetricsOverride', { width: 900, height: 560, deviceScaleFactor: 1, mobile: false })
  for (const [label, path] of pages) {
    page.events.length = 0
    await page.send('Page.navigate', { url: BASE + path })
    const ready = await waitFor(() => page.evaluate('window.__shot === true').catch(() => false), 180000)
    await sleep(3000) // a per-frame throw only shows once the animation loop has run
    const problems = []
    for (const e of page.events) {
      if (e.method === 'Runtime.exceptionThrown') problems.push(`threw: ${e.params.exceptionDetails.exception?.description?.split('\n').slice(0, 2).join(' ') ?? e.params.exceptionDetails.text}`)
      else if (e.method === 'Runtime.consoleAPICalled' && e.params.type === 'error') problems.push(`console.error: ${e.params.args.map((a) => a.value ?? a.description).join(' ').slice(0, 300)}`)
      else if (e.method === 'Network.responseReceived' && e.params.response.status >= 400 && !e.params.response.url.endsWith('/favicon.ico')) problems.push(`${e.params.response.status} ${e.params.response.url.replace(BASE, '')}`)
      else if (e.method === 'Network.loadingFailed' && !e.params.canceled) problems.push(`failed ${e.params.errorText}`)
    }
    check(ready && problems.length === 0, `${label} renders cleanly`, [ready ? '' : 'never reached __shot', ...[...new Set(problems)].slice(0, 6)].filter(Boolean).join(' | '))
  }
} finally {
  for (const c of children) c.kill()
}
console.log(failures === 0 ? '\nall ok' : `\n${failures} FAILED`)
process.exit(failures === 0 ? 0 : 1)
