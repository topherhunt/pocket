// creature-calls.html in a real browser: every roster creature shows its picture, name and tier and plays its own call; the filters narrow the
// list; a comment copies out as JSON.
//
//   node scripts/check-creature-calls-browser.mjs        (CALLS_BASE=http://localhost:6271 to use a running dev server; CALLS_SHOT=<file.png> for a picture)
//
// Otherwise starts its own Vite on CALLS_VITE_PORT and a headless Chrome on CALLS_CDP_PORT, and kills both.

import { spawn } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { launchChrome } from '../tmp/headless-chrome.mjs'
import { Page, sleep } from './lib/cdp.mjs'
import { FORMS } from '../src/pocket/stats.js'

const VITE_PORT = Number(process.env.CALLS_VITE_PORT ?? 5493)
const CDP_PORT = Number(process.env.CALLS_CDP_PORT ?? 9493)
const BASE = process.env.CALLS_BASE ?? `http://127.0.0.1:${VITE_PORT}`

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

if (!process.env.CALLS_BASE) {
  if (await up(`${BASE}/`)) throw new Error(`port ${VITE_PORT} is in use; set CALLS_VITE_PORT`)
  children.push(spawn('npx', ['vite', '--port', String(VITE_PORT), '--strictPort', '--host', '127.0.0.1'], { stdio: 'ignore', env: { ...process.env, POCKET_HTTP: '1' } }))
  if (!(await waitFor(() => up(`${BASE}/`), 90000))) throw new Error('vite did not come up')
}
try {
  const chrome = launchChrome({ port: CDP_PORT, profile: 'claude-calls-profile', lifetimeSec: 300 })
  children.push(chrome)
  const page = await Page.attach(CDP_PORT, chrome)
  await page.send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false })
  const js = (expr) => page.evaluate(expr)
  await page.send('Page.navigate', { url: `${BASE}/creature-calls.html` })
  const forms = Object.keys(FORMS).length
  check(await waitFor(() => js(`document.querySelectorAll('.qa-call-tile').length === ${forms}`).catch(() => false), 60000), 'every form in the roster has a tile', `${forms} forms`)
  const bare = await js(`(async () => {
    const out = []
    await Promise.all([...document.querySelectorAll('.qa-call-tile')].map(async (t) => {
      const img = t.querySelector('img')
      if (!img) return t.querySelector('.note')?.textContent === 'No mesh yet' || out.push(t.dataset.id)
      img.loading = 'eager'
      await img.decode().catch(() => out.push(t.dataset.id))
    }))
    return out
  })()`)
  check(bare.length === 0, 'every tile shows a picture, or says there is no mesh to picture', bare.join(', '))
  const untold = await js(`[...document.querySelectorAll('.qa-call-tile')].filter((t) => !t.querySelector('.cap b').textContent || !t.querySelector('.qa-tile-tier').textContent).map((t) => t.dataset.id)`)
  check(untold.length === 0, 'every tile names the creature and its tier', untold.join(', '))
  const dumb = await js(`(async () => {
    const ctx = new OfflineAudioContext(1, 1, 44100), out = []
    await Promise.all([...document.querySelectorAll('.qa-call-tile')].map(async ({ dataset: { id } }) => {
      try {
        const b = await ctx.decodeAudioData(await (await fetch('/sounds/creatures/' + id + '.mp3')).arrayBuffer())
        if (!b.getChannelData(0).some((v) => Math.abs(v) > 0.03)) out.push(id)
      } catch { out.push(id) }
    }))
    return out
  })()`)
  check(dumb.length === 0, 'every creature has a call that is not silence', dumb.join(', '))

  const heard = await js(`(async () => {
    const played = []
    HTMLMediaElement.prototype.play = function () { played.push(new URL(this.src).pathname); return Promise.resolve() }
    const t = document.querySelector('.qa-call-tile[data-id="sproutfawn"]')
    t.querySelector('.qa-play').click()
    t.querySelector('.qa-shared').click()
    return { played, lit: t.classList.contains('playing'), title: t.querySelector('.qa-shared').title }
  })()`)
  check(heard.played[0] === '/sounds/creatures/sproutfawn.mp3' && heard.lit, 'a picture plays its own creature\'s call and lights up', heard.played[0])
  check(heard.played[1] === '/sounds/creatures/shared-leaf-rustle.mp3' && heard.title.includes('Sproutfawn'), 'a shared sound plays and says who shares it', heard.title)

  const apex = await js(`(() => { const s = document.querySelector('.qa-tier'); s.value = 'A'; s.dispatchEvent(new Event('change')); const n = [...document.querySelectorAll('.qa-call-tile')].filter((t) => t.offsetParent).length; s.value = ''; s.dispatchEvent(new Event('change')); return n })()`)
  check(apex === Object.values(FORMS).filter((f) => f.tier === 'A').length, 'the tier filter shows that tier alone', `${apex} apex`)

  const copied = await js(`(async () => {
    let text = null
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t) => { text = t } } })
    window.confirm = () => false
    const t = document.querySelector('.qa-call-tile[data-id="sproutfawn"]')
    t.querySelector('.qa-comment').click()
    const box = t.querySelector('.qa-comment-text')
    box.value = 'too deep for its size'
    box.dispatchEvent(new Event('input'))
    t.querySelector('.qa-comment-done').click()
    document.querySelector('.qa-copy-comments').click()
    await new Promise((r) => setTimeout(r, 100))
    return JSON.parse(text)
  })()`)
  check(copied.length === 1 && copied[0].asset === 'sproutfawn' && copied[0].text === 'too deep for its size', 'the top button copies the comments as JSON', JSON.stringify(copied))
  if (process.env.CALLS_SHOT) writeFileSync(process.env.CALLS_SHOT, Buffer.from((await page.send('Page.captureScreenshot', { format: 'png' })).data, 'base64'))
  const errors = page.errors()
  check(errors.length === 0, 'the page throws nothing', errors.join('\n'))
  page.close()
} finally { for (const c of children) c.kill() }
console.log(failures ? `\n${failures} FAIL` : '\nall ok')
process.exit(failures ? 1 : 0)
