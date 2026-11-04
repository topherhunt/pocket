// One command from mesh + clothing prompt to a skin atlas: control sheet -> paid restyle -> back-projection -> webp.
//   node --env-file=.env scripts/skins/make-skin.mjs --look=m-farmer [--budget=2]       (a look from looks.json)
//   node --env-file=.env scripts/skins/make-skin.mjs --mesh=human-male-a --name=x --clothes="..." [--who="stocky man"]
// Writes tools/peoples/skins/<mesh>--<name>.webp (the atlas, same 512x896 layout as <mesh>.webp) and keeps the
// styled sheet at tmp/skins/sheets/<name>.png. --reuse skips the paid call when that sheet exists. Costs ~$0.05 unless reused.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { readRgba, writePng } from './lib.mjs'
import { renderSheet, composeGrid } from './render-control.mjs'
import { projectSheet } from './project.mjs'

const args = Object.fromEntries(process.argv.slice(2).filter((a) => a.startsWith('--')).map((a) => { const i = a.indexOf('='); return i < 0 ? [a.slice(2), true] : [a.slice(2, i), a.slice(i + 1)] }))
const cfg = JSON.parse(readFileSync(new URL('./looks.json', import.meta.url), 'utf8'))
const look = args.look ? cfg.looks[args.look] : { mesh: args.mesh, who: args.who ?? 'stocky person', clothes: args.clothes }
if (!look?.mesh || !look.clothes) throw new Error('name a --look from looks.json or give --mesh and --clothes')
const name = args.look ?? args.name
if (!name) throw new Error('--name is required without --look')
mkdirSync('tmp/skins/sheets', { recursive: true }); mkdirSync('tools/peoples/skins', { recursive: true })

const control = `tmp/skins/sheets/${look.mesh}-control.png`
if (!existsSync(control)) writePng(control, composeGrid(renderSheet(look.mesh, 512), 2, 512))
const sheet = `tmp/skins/sheets/${name}.png`
if (!(args.reuse && existsSync(sheet))) {
  const prompt = cfg.head.replace('{who}', look.who) + look.clothes + cfg.tail
  writeFileSync(`tmp/skins/sheets/${name}.prompt.txt`, prompt)
  const a = ['--env-file=.env', 'scripts/skins/restyle.mjs', control, sheet, `--prompt-file=tmp/skins/sheets/${name}.prompt.txt`, `--budget=${args.budget ?? 2}`]
  console.log(execFileSync('node', a, { encoding: 'utf8' }).trim())
}
const { image, stats } = projectSheet(look.mesh, readRgba(sheet))
const out = `tools/peoples/skins/${look.mesh}--${name}.webp`
const png = `tmp/skins/sheets/${name}-atlas.png`
writePng(png, image)
execFileSync('magick', [png, '-quality', '88', '-define', 'webp:method=6', out])
console.log(`wrote ${out}`, JSON.stringify(stats))
