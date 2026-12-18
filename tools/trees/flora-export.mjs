// Writes public/flora/ (<id>.bin, flora.json, <layer>.webp) from tools/trees/flora-export.html, booted in
// headless Chrome against the running dev server. A generated plant ships only from its current build, whose stamp goes in its row.
//
//   node tools/trees/flora-export.mjs [origin=http://localhost:6271]

import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { currentStamp, encodeMap, glbJson } from '../mesh/adaptive/stamp.mjs'

const ROOT = resolve(import.meta.dirname, '../..')
const ORIGIN = process.argv[2] ?? 'http://localhost:6271'
const CDP_PORT = 9363
const DEADLINE_MS = 300000
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const PROFILE = '/tmp/aurora-flora-export-profile'
const OUT = resolve(ROOT, 'public/flora')

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
rmSync(PROFILE, { recursive: true, force: true })
// Chrome dies with this script, and under a perl alarm that outlives even a SIGKILLed driver.
const chrome = spawn('/usr/bin/perl', ['-e', 'alarm shift; exec @ARGV', String(DEADLINE_MS / 1000 + 60), CHROME,
  '--headless=new', `--remote-debugging-port=${CDP_PORT}`, `--user-data-dir=${PROFILE}`,
  '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--window-size=800,600', 'about:blank'], { stdio: 'ignore' })
process.on('exit', () => chrome.kill())
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => process.exit(130))

async function poll(what, fn, ms) {
  const end = Date.now() + ms
  while (Date.now() < end) {
    const v = await fn().catch(() => null)
    if (v) return v
    await sleep(500)
  }
  throw new Error(`flora-export: timed out waiting for ${what}`)
}

const page = await poll('Chrome', async () => (await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`)).json()).find((t) => t.type === 'page'), 30000)
const ws = new WebSocket(page.webSocketDebuggerUrl)
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej })
let id = 0
const pending = new Map()
ws.onmessage = (e) => {
  const m = JSON.parse(e.data)
  if (!m.id || !pending.has(m.id)) return
  const p = pending.get(m.id)
  pending.delete(m.id)
  m.error ? p.rej(new Error(JSON.stringify(m.error))) : p.res(m.result)
}
const send = (method, params = {}) => new Promise((res, rej) => {
  const n = ++id
  pending.set(n, { res, rej })
  ws.send(JSON.stringify({ id: n, method, params }))
})
const evaluate = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
  if (r.exceptionDetails) throw new Error(`flora-export: page threw: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`)
  return r.result.value
}

await send('Page.navigate', { url: `${ORIGIN}/tools/trees/flora-export.html` })
const state = await poll('the export', async () => {
  const s = await evaluate('window.FLORA_EXPORT_STATE')
  return s === 'done' || s === 'error' ? s : null
}, DEADLINE_MS)
if (state === 'error') throw new Error(`flora-export: ${await evaluate('window.FLORA_EXPORT_ERR')}`)

const { species, layers } = await evaluate('window.FLORA_EXPORT')
mkdirSync(OUT, { recursive: true })
// Merged into the file, not rewritten: tools/trees/flora-ground.mjs owns rows here too. A species dropped
// from flora-species.js keeps its row until it is deleted by hand.
const metaPath = resolve(OUT, 'flora.json')
const meta = existsSync(metaPath) ? JSON.parse(readFileSync(metaPath, 'utf8')) : {}
for (const [sid, { bin, meta: m }] of Object.entries(species)) {
  if (m.mesh) {
    const built = currentStamp(sid, glbJson(resolve(ROOT, `tools/creatures/work/flora-${sid}/meshes/0-adaptive.glb`)))
    if (JSON.stringify(built) !== JSON.stringify(currentStamp(sid, { asset: { extras: { mesh: m.mesh } } }))) throw new Error(`${sid}: the page painted another build than the one installed`)
  }
  writeFileSync(resolve(OUT, `${sid}.bin`), Buffer.from(bin, 'base64'))
  meta[sid] = m
  console.log(`${sid}: ${m.vertices} vertices, ${m.indices / 3} tris, ${m.height} m tall, ${m.radius} m reach`)
}
for (const [name, url] of Object.entries(layers)) {
  writeFileSync(resolve(OUT, `${name}.webp`), encodeMap(Buffer.from(url.split(',')[1], 'base64')))
  rmSync(resolve(OUT, `${name}.png`), { force: true })
}
writeFileSync(metaPath, `${JSON.stringify(meta, null, 1)}\n`)
console.log(`${Object.keys(layers).length} layers -> ${OUT}`)
ws.close()
process.exit(0)
