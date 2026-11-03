// The game must not reach the old client: a static import walk from src/game/main.js fails on A-Frame, v2/main.js, the v3 runtime and the quest entry points (design/pocket/systems/v5-client.md §B Reuse, deleted at M3).
//
//   node scripts/check-game-imports.mjs
import { readFileSync, existsSync } from 'node:fs'
import { dirname, resolve, relative } from 'node:path'

const ROOT = resolve(import.meta.dirname, '..')
const ENTRY = resolve(ROOT, process.argv[2] ?? 'src/game/main.js')
// three-instance.js alone may name AFRAME: it picks A-Frame's three when a page loaded it.
const MAY_NAME_AFRAME = resolve(ROOT, 'src/three-instance.js')
const FORBIDDEN_PATH = [
  [/^src\/v2\/main\.js$/, 'the v2 client'],
  [/^src\/v3\//, 'the v3 runtime'],
  [/(^|\/)quest-?main[^/]*\.js$/i, 'a quest entry point'],
  [/(^|\/)questv\d+-main\.js$/i, 'a quest entry point'],
  [/(^|\/)xr-controls\.js$/, 'the A-Frame controls'],
]
const SPEC = /(?:\bimport\s+(?:[^'"()]*?\bfrom\s*)?|\bexport\s+[^'"()]*?\bfrom\s*|\bimport\s*\(\s*)(['"])([^'"]+)\1/g

const seen = new Set()
const problems = []
const stack = [ENTRY]
while (stack.length) {
  const file = stack.pop()
  if (seen.has(file)) continue
  seen.add(file)
  const rel = relative(ROOT, file)
  const text = readFileSync(file, 'utf8')
  if (file !== MAY_NAME_AFRAME && /\bAFRAME\b|\ba-scene\b/.test(text)) problems.push(`${rel}: names A-Frame`)
  for (const m of text.matchAll(SPEC)) {
    const spec = m[2]
    if (/aframe|a-frame/i.test(spec)) { problems.push(`${rel}: imports ${spec}`); continue }
    if (!spec.startsWith('.') && !spec.startsWith('/')) continue
    const target = resolve(spec.startsWith('/') ? ROOT : dirname(file), spec.startsWith('/') ? spec.slice(1) : spec)
    const tr = relative(ROOT, target)
    const hit = FORBIDDEN_PATH.find(([re]) => re.test(tr))
    if (hit) { problems.push(`${rel}: imports ${tr} (${hit[1]})`); continue }
    if (!existsSync(target)) { problems.push(`${rel}: imports ${spec}, which does not exist`); continue }
    if (target.endsWith('.js') || target.endsWith('.mjs')) stack.push(target)
  }
}
console.log(`  walked ${seen.size} modules from ${relative(ROOT, ENTRY)}`)
for (const p of problems) console.log(` FAIL ${p}`)
console.log(problems.length === 0 ? '\nall ok' : `\n${problems.length} FAILED`)
process.exit(problems.length === 0 ? 0 : 1)
