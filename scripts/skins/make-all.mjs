// Makes every look in looks.json that has no skin yet, three at a time. PAID: ~$0.05 per look.
//   node --env-file=.env scripts/skins/make-all.mjs --budget=4 [--redo=f-herbalist,f-ranger]
import { execFile } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'

const POOL = 3
const arg = (k) => process.argv.find((a) => a.startsWith(`--${k}=`))?.split('=')[1]
const budget = arg('budget')
if (!(Number(budget) > 0)) throw new Error('--budget=<usd> is required')
const redo = new Set((arg('redo') ?? '').split(',').filter(Boolean))
const { looks } = JSON.parse(readFileSync(new URL('./looks.json', import.meta.url), 'utf8'))
const todo = Object.entries(looks).filter(([id, l]) => redo.has(id) || !existsSync(`tools/peoples/skins/${l.mesh}--${id}.webp`)).map(([id]) => id)
console.log(`${todo.length} looks, about $${(todo.length * 0.048).toFixed(2)}`)
const failed = []
const worker = async () => {
  for (let id = todo.shift(); id !== undefined; id = todo.shift()) {
    await new Promise((done) => execFile('node', ['--env-file=.env', 'scripts/skins/make-skin.mjs', `--look=${id}`, `--budget=${budget}`], (e, out) => {
      if (e) { failed.push(id); console.log(`FAILED ${id}: ${e.message.split('\n')[0]}`) } else console.log(out.trim().split('\n').at(-1).slice(0, 90))
      done()
    }))
  }
}
await Promise.all(Array.from({ length: POOL }, worker))
if (failed.length > 0) throw new Error(`failed: ${failed.join(', ')}`)
