// Ships the marionettes of the roster and the peoples to public/creatures/marionettes/ (design/pocket/wildlife/far-creatures.md "Shipping"): photographs every form, and every people in every skin, in headless Chrome. Run it after export-rigs.mjs whenever the roster ships, and whenever a people's mesh, clips or skins do (scripts/skins/pack.mjs); scripts/check-marionettes.mjs fails until then.
//   node tools/creatures/marionette/bake.mjs
import { spawn, execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { Page, sleep } from '../../../scripts/lib/cdp.mjs'
import { SHIPPED, sourceHash } from './shipped.mjs'

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const ROOT = resolve(import.meta.dirname, '../../..'), PORT = 5497, CDP = 9497, WAIT_S = 120
const work = mkdtempSync(join(tmpdir(), 'marionette-bake-')), out = join(work, 'out')
mkdirSync(out)
const kids = []
const stop = () => { for (const k of kids) k.kill() }
process.on('exit', stop)
try {
  kids.push(spawn(process.execPath, [join(ROOT, 'node_modules/vite/bin/vite.js'), '--port', PORT, '--strictPort', '--host', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore', env: { ...process.env, POCKET_HTTP: '1' } }))
  const url = `http://127.0.0.1:${PORT}/tools/creatures/marionette/bake.html`
  const until = async (what, ask) => { for (const end = Date.now() + WAIT_S * 1000; Date.now() < end; await sleep(250)) { const got = await ask().catch(() => null); if (got) return got } throw new Error(`${what} not ready in ${WAIT_S} s`) }
  await until('Vite', () => fetch(url).then((r) => r.ok))
  // The alarm outlives even a killed driver.
  const chrome = spawn('/usr/bin/perl', ['-e', 'alarm shift; exec @ARGV', String(WAIT_S * 4), CHROME, '--headless=new', `--remote-debugging-port=${CDP}`, `--user-data-dir=${join(work, 'chrome')}`, '--no-first-run', '--use-angle=metal', 'about:blank'], { stdio: 'ignore' })
  kids.push(chrome)
  const page = await Page.attach(CDP, chrome)
  await page.send('Page.navigate', { url })
  const index = await until('the page', () => {
    const broke = page.events.find((e) => e.method === 'Runtime.exceptionThrown')
    if (broke) { const d = broke.params.exceptionDetails; console.error(d.exception?.description ?? d.text); process.exit(1) }
    return page.evaluate('window.__bake?.index')
  })
  const save = async (file, ask) => { const path = join(out, file); writeFileSync(path, Buffer.from(await page.evaluate(ask), 'base64')); return path }
  await save('table.bin', 'window.__bake.table')
  await save('poses.bin', 'window.__bake.poses')
  for (const name of ['colour', 'cover', 'bumps', 'glow']) {
    const png = await save(`${name}.png`, `window.__bake.sheet('${name}')`)
    execFileSync('cwebp', ['-quiet', ...(name === 'cover' || name === 'glow' ? ['-lossless', '-z', '9'] : ['-q', '90', '-m', '6', '-sharp_yuv']), png, '-o', join(out, `${name}.webp`)])
    rmSync(png)
  }
  writeFileSync(join(out, 'index.json'), JSON.stringify({ ...index, source: sourceHash() }))
  const files = ['index.json', 'table.bin', 'poses.bin', 'colour.webp', 'cover.webp', 'bumps.webp', 'glow.webp']
  mkdirSync(SHIPPED, { recursive: true })
  for (const f of files) renameSync(join(out, f), join(SHIPPED, f))
  console.log(`${index.kinds.length} marionettes, ${index.pictures} pictures on ${index.layers} layers: ${files.map((f) => `${f} ${Math.round(statSync(join(SHIPPED, f)).size / 1024)} KB`).join(', ')}`)
} finally {
  stop()
  await sleep(500)
  rmSync(work, { recursive: true, force: true })
}
