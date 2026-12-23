// The far cards are complete and the production build serves them from the cache (src/props/card-cache.js, scripts/bake-cards.mjs).
//
//   npm run build && node scripts/check-cards.mjs
//
// 1. The completeness rule rejects a missing, an unknown and a doubled species (scripts/lib/card-species.mjs).
// 2. Runs the bake on the build in dist and parses dist/cards.bin.
// 3. Serves dist (and public/world/<key> for the package) and runs check-flora-budget.mjs against it: budgets, the 1,000-card ceiling and a walk, with every card from the cache and none baked live.
// 4. Boots the whole game from the cache with none baked live: the flora's cards, and the six creatures' on the Vault's door.
// 5. Serves a cards.bin with its first card removed and expects the boot to throw "no pre-baked card for flora/mangrove-3" instead of baking live.
import { spawn, spawnSync } from 'node:child_process'
import { createServer } from 'node:http'
import { existsSync, readFileSync } from 'node:fs'
import { extname, join, resolve } from 'node:path'
import { gunzipSync, gzipSync } from 'node:zlib'
import { launchChrome } from '../tmp/headless-chrome.mjs'
import { Page, sleep } from './lib/cdp.mjs'
import { assertCardsComplete, expectedCards } from './lib/card-species.mjs'

const ROOT = resolve(import.meta.dirname, '..')
const DIST = resolve(ROOT, 'dist')
const PORT = Number(process.env.CARDS_SERVE_PORT ?? 5712), CDP = Number(process.env.CARDS_CDP_PORT ?? 9712)
let failures = 0
const check = (ok, label, detail = '') => {
  if (!ok) failures++
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${label}${detail ? `   ${detail}` : ''}`)
}
const throws = (fn) => { try { fn() } catch (e) { return e.message } return null }

const { all, distinct } = expectedCards()
check(assertCardsComplete(all) === all.length, `the full set is accepted`, `${all.length} species`)
check(throws(() => assertCardsComplete(all.slice(1)))?.includes(`not photographed: ${all[0]}`), 'a species with no card is rejected by name')
check(throws(() => assertCardsComplete([...all, 'flora/nope']))?.includes('flora/nope'), 'a card for no species on disk is rejected by name')
check(throws(() => assertCardsComplete([...all, all[0]]))?.includes('photographed twice'), 'a species photographed twice is rejected')

if (!existsSync(join(DIST, 'index.html'))) throw new Error('check-cards: no dist/index.html; run `npm run build` first')
const bake = spawnSync('node', ['scripts/bake-cards.mjs'], { cwd: ROOT, encoding: 'utf8' })
console.log(bake.stdout.trim())
check(bake.status === 0, 'scripts/bake-cards.mjs succeeds', bake.status === 0 ? '' : bake.stderr.split('\n').slice(0, 6).join(' | '))
if (bake.status !== 0) process.exit(1)

const bin = gunzipSync(readFileSync(join(DIST, 'cards.bin')))
const head = bin.readUInt32LE(0)
const index = JSON.parse(bin.subarray(4, 4 + head).toString())
check(index.length === distinct && index.every(([, n]) => n > 0), 'cards.bin holds one non-empty card per distinct species', `${index.length} cards`)
const repack = (entries) => {
  const idx = Buffer.from(JSON.stringify(entries.map(([k, n]) => [k, n])))
  const h = Buffer.alloc(4)
  h.writeUInt32LE(idx.length)
  let at = 4 + head
  const parts = []
  for (const [, n] of index) parts.push(bin.subarray(at, at += n))
  const keep = new Set(entries.map(([k]) => k))
  return gzipSync(Buffer.concat([h, idx, ...parts.filter((_, i) => keep.has(index[i][0]))]))
}
const withoutFirst = repack(index.slice(1))

const latest = JSON.parse(readFileSync(join(ROOT, 'public/world/latest.json'), 'utf8')).key
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.bin': 'application/octet-stream' }
let broken = false
const server = createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname)
  if (path === '/cards.bin' && broken) { res.writeHead(200, { 'content-type': 'application/octet-stream' }); res.end(withoutFirst); return }
  const file = path.startsWith('/public/world/') ? join(ROOT, path) : join(DIST, path === '/' ? 'index.html' : path)
  if (!file.startsWith(ROOT) || !existsSync(file) || file.endsWith('/')) { res.writeHead(404); res.end(); return }
  res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream' })
  res.end(readFileSync(file))
})
await new Promise((res, rej) => { server.once('error', rej); server.listen(PORT, '127.0.0.1', res) })
const children = []
process.on('exit', () => { for (const c of children) c.kill() })

const base = `http://127.0.0.1:${PORT}`
const run = await new Promise((res) => {
  const c = spawn('node', ['scripts/check-flora-budget.mjs'], { cwd: ROOT, env: { ...process.env, FLORA_BASE_URL: base }, stdio: ['ignore', 'pipe', 'pipe'] })
  children.push(c)
  let out = ''
  c.stdout.on('data', (b) => { out += b })
  c.stderr.on('data', (b) => { out += b })
  c.on('exit', (code) => res({ code, out }))
})
const lines = run.out.trim().split('\n')
console.log(lines.filter((l) => /FAIL|walk|cache|all ok|FAILED|Error/.test(l)).join('\n'))
check(run.code === 0, 'check-flora-budget passes on the production build with cards from the cache', run.code === 0 ? '' : lines.slice(-4).join(' | '))

const chrome = launchChrome({ port: CDP, profile: 'claude-cards-profile', lifetimeSec: 600 })
children.push(chrome)
const page = await Page.attach(CDP, chrome)
const pkgUrl = `pkg=${encodeURIComponent(`/public/world/${latest}/`)}`

// The whole game: every flora species and the door's six creatures served from the cache.
await page.send('Page.navigate', { url: `${base}/?save=off&${pkgUrl}` })
let booted = false
for (let i = 0; i < 400 && !booted; i++) {
  await sleep(300)
  booted = await page.evaluate('window.__shot === true').catch(() => false)
}
const boxText = await page.evaluate(`document.getElementById('error').textContent`)
const cs = await page.evaluate('window.__cards.stats()')
check(booted && boxText === '', 'the production game boots with play on', boxText.split('\n')[0])
check(cs.mode === 'use' && cs.live === 0 && cs.baked >= all.filter((l) => l.startsWith('flora/')).length + 6, 'every flora card and the door\'s creatures came from the cache', JSON.stringify(cs))

broken = true
await page.send('Page.navigate', { url: `${base}/?save=off&play=off&${pkgUrl}` })
let message = ''
for (let i = 0; i < 100 && !message; i++) {
  await sleep(300)
  message = await page.evaluate(`document.getElementById('error').textContent`).catch(() => '')
}
check(message.includes('no pre-baked card for flora/mangrove-3'), 'a cards.bin missing a species throws at boot, naming it', message.split('\n')[0])
page.close()
server.close()
console.log(failures === 0 ? '\nall ok' : `\n${failures} FAILED`)
process.exit(failures === 0 ? 0 : 1)
