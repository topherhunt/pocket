// Packs the wardrobe for the client: each master's tier 0 tile (the top 512 rows) at 256 px, into one sheet per mesh, plus a manifest (design/pocket/systems/npc-skins.md).
//   node scripts/skins/pack.mjs
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'

const { looks } = JSON.parse(readFileSync('scripts/skins/looks.json', 'utf8'))
const TILE = 256, COLS = 6, MASTER = { w: 512, h: 896 }
const OUT = 'public/creatures/skins'
mkdirSync(OUT, { recursive: true })

for (const mesh of ['human-male-a', 'human-female-a']) {
  const worn = Object.entries(looks).filter(([, l]) => l.mesh === mesh).map(([name, l]) => ({ name, set: l.set, role: l.role }))
  const rows = Math.ceil(worn.length / COLS)
  const sheet = `${OUT}/${mesh}.webp`
  const args = ['-size', `${COLS * TILE}x${rows * TILE}`, 'xc:black']
  worn.forEach(({ name }, i) => {
    args.push('(', `tools/peoples/skins/${mesh}--${name}.webp`, '-crop', `${MASTER.w}x${MASTER.w}+0+0`, '+repage', '-resize', `${TILE}x${TILE}!`, ')', '-geometry', `+${(i % COLS) * TILE}+${Math.floor(i / COLS) * TILE}`, '-composite')
  })
  execFileSync('magick', [...args, '-quality', '90', sheet])
  writeFileSync(`${OUT}/${mesh}.json`, `${JSON.stringify({ tile: TILE, cols: COLS, vScale: MASTER.h / MASTER.w, looks: worn }, null, 1)}\n`)
  console.log(`${sheet}: ${worn.length} skins, ${(statSync(sheet).size / 1024).toFixed(0)} KB`)
}
