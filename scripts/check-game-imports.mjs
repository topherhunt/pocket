// The M3 cutover holds (design/pocket/systems/v5-client.md §B Reuse): index.html boots src/game/main.js, whose static import walk never reaches A-Frame or the old client; the old client's entry files stay deleted; and no page, script, tool or module imports a file that does not exist, which is how a deleted v2 file left imported would show.
//
//   node scripts/check-game-imports.mjs
import { readFileSync, existsSync, readdirSync } from 'node:fs'
import { dirname, join, resolve, relative } from 'node:path'

const ROOT = resolve(import.meta.dirname, '..')
const ENTRY = resolve(ROOT, 'src/game/main.js')
// three-instance.js alone may name AFRAME: it picks A-Frame's three when a page loaded it.
const MAY_NAME_AFRAME = resolve(ROOT, 'src/three-instance.js')
const FORBIDDEN_PATH = [
  [/^src\/v2\/main\.js$/, 'the v2 client'],
  [/^src\/v3\//, 'the v3 runtime'],
  [/(^|\/)quest-?main[^/]*\.js$/i, 'a quest entry point'],
  [/(^|\/)questv\d+-main\.js$/i, 'a quest entry point'],
  [/(^|\/)xr-controls\.js$/, 'the A-Frame controls'],
]
const DELETED = ['src/v2/main.js', 'src/quest-main.js', 'src/quest-main-v2.js', 'src/questv3-main.js', 'src/xr-controls.js', 'quest.html', 'questv2.html', 'questv3.html', 'game.html']
const SPEC = /(?:\bimport\s+(?:[^'"()]*?\bfrom\s*)?|\bexport\s+[^'"()]*?\bfrom\s*|\bimport\s*\(\s*)(['"])([^'"]+)\1/g
// Comments quote import lines as prose; only code imports count.
const code = (text) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[\s;{}(),])\/\/.*$/gm, '$1')
const target = (file, spec) => (spec.startsWith('/') ? resolve(ROOT, spec.slice(1)) : resolve(dirname(file), spec))

const problems = []
const ok = (label, detail = '') => console.log(`  ok   ${label}${detail ? `   ${detail}` : ''}`)

const html = readFileSync(resolve(ROOT, 'index.html'), 'utf8')
const modules = [...html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)].map((m) => m[1])
if (modules.length !== 1 || modules[0] !== '/src/game/main.js') problems.push(`index.html loads ${modules.join(', ') || 'no script'}, not only /src/game/main.js`)
else ok('index.html boots /src/game/main.js and nothing else')

for (const f of DELETED) if (existsSync(resolve(ROOT, f))) problems.push(`${f} is back; the old client was deleted at M3`)

const seen = new Set()
const stack = [ENTRY]
while (stack.length) {
  const file = stack.pop()
  if (seen.has(file)) continue
  seen.add(file)
  const rel = relative(ROOT, file)
  const text = readFileSync(file, 'utf8')
  if (file !== MAY_NAME_AFRAME && /\bAFRAME\b|\ba-scene\b/.test(text)) problems.push(`${rel}: names A-Frame`)
  for (const m of code(text).matchAll(SPEC)) {
    const spec = m[2]
    if (/aframe|a-frame/i.test(spec)) { problems.push(`${rel}: imports ${spec}`); continue }
    if (!spec.startsWith('.') && !spec.startsWith('/')) continue
    const tr = relative(ROOT, target(file, spec))
    const hit = FORBIDDEN_PATH.find(([re]) => re.test(tr))
    if (hit) problems.push(`${rel}: imports ${tr} (${hit[1]})`)
    else if (/\.m?js$/.test(tr) && existsSync(resolve(ROOT, tr))) stack.push(resolve(ROOT, tr))
  }
}
ok(`walked ${seen.size} modules from src/game/main.js`)

const walk = (d) => readdirSync(join(ROOT, d), { withFileTypes: true }).flatMap((e) => (e.name === 'node_modules' || e.name.startsWith('.') || (d === 'scripts' && e.name === 'tmp') ? [] : e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]))
const files = [...readdirSync(ROOT).filter((f) => f.endsWith('.html') || f === 'vite.config.js'), ...['src', 'scripts', 'tools', 'server/src'].flatMap(walk).filter((f) => /\.(m?js|html)$/.test(f))]
let dangling = 0
for (const f of files) {
  const abs = resolve(ROOT, f)
  const text = readFileSync(abs, 'utf8')
  const specs = f.endsWith('.html') ? [...text.replace(/<!--[\s\S]*?-->/g, '').matchAll(/<script\b[^>]*\bsrc="(\/[^"]+)"/g)].map((m) => m[1]) : [...code(text).matchAll(SPEC)].map((m) => m[2])
  for (const spec of specs) {
    if (!spec.startsWith('.') && !spec.startsWith('/')) continue
    if (!existsSync(target(abs, spec.split('?')[0]))) { problems.push(`${f}: imports ${spec}, which does not exist`); dangling++ }
  }
}
if (dangling === 0) ok(`no page, script, tool or module imports a missing file`, `${files.length} files`)

for (const p of problems) console.log(` FAIL ${p}`)
console.log(problems.length === 0 ? '\nall ok' : `\n${problems.length} FAILED`)
process.exit(problems.length === 0 ? 0 : 1)
