// The roster's shipped marionettes (design/pocket/wildlife/far-creatures.md "Shipping"): made from the roster that ships, one for every form, and every table row pointing at a picture that is there.
import { readFileSync, statSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { BUMP, COLS, HEAD, QUADS, ROUND, TILES, goneM, swapM } from '../src/v2/render/marionettes.js'
import { SHIPPED, sourceHash } from '../tools/creatures/marionette/shipped.mjs'
import { marionetteIndex, shippedMarionettes } from './lib/shipped-marionettes.mjs'

let bad = 0
const check = (ok, what, detail = '') => { console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? ` -- ${detail}` : ''}`); if (!ok) bad++ }

const index = marionetteIndex(), set = shippedMarionettes()
const { forms } = JSON.parse(readFileSync(new URL('../public/creatures/roster/roster.json', import.meta.url), 'utf8'))
check(index.source === sourceHash(), 'they were photographed from the roster, rigs and builder on disk', 'else run node tools/creatures/marionette/bake.mjs')
const missing = Object.keys(forms).filter((k) => !set.kindOf.has(k)), extra = [...set.kindOf.keys()].filter((k) => !forms[k])
check(missing.length === 0 && extra.length === 0, 'every form has one and there are no others', [...missing, ...extra].join(', ') || `${set.kindOf.size} forms`)
check(index.bump === BUMP && index.tiles === TILES && index.layers === Math.ceil(index.pictures / TILES ** 2) && index.layers <= 256, 'the pictures are packed as the shader reads them, in no more layers than any headset must hold', `${index.pictures} pictures, ${index.layers} layers`)
const VIEWS = { 1: 4, 2: 2, 3: 2, 5: 8 }, wrong = []
let next = 0
for (const [id, k] of set.kindOf) {
  const { rows } = set.kinds[k], joints = forms[id].joints
  if (!rows.length || rows.length > QUADS) wrong.push(`${id}: ${rows.length} quads`)
  for (const r of rows) {
    const views = VIEWS[r[11]], layer = r[28]
    if (r.length !== COLS * 4 || !r.every(Number.isFinite) || !views || layer !== next || r[3] >= joints || r[7] >= joints || ((r[11] === ROUND || r[11] === HEAD) && !(r[29] > 0))) wrong.push(`${id}: mode ${r[11]}, picture ${layer} (want ${next}), joints ${r[3]} ${r[7]} of ${joints}`)
    next = layer + views
  }
  if (Boolean(forms[id].glow) !== rows.some((r) => r[32] + r[33] + r[34] > 0)) wrong.push(`${id}: its glow`)
}
check(wrong.length === 0 && next === index.pictures, 'every quad has its own pictures, bones its body has, and its glow if it has one', wrong.slice(0, 5).join('; ') || `${next} pictures used`)
const wide = index.px * TILES, tall = Math.ceil(index.layers / index.across)
for (const [name, w] of [['colour', wide], ['cover', wide], ['bumps', wide / BUMP], ['glow', wide / BUMP]]) {
  const file = join(SHIPPED, `${name}.webp`), info = execFileSync('webpinfo', [file], { encoding: 'utf8' })
  const got = [/Width: (\d+)/, /Height: (\d+)/].map((re) => Number(re.exec(info)?.[1]))
  check(got[0] === index.across * w && got[1] === tall * w && statSync(file).size > 0, `${name}.webp holds every layer`, `${got.join(' x ')}`)
}
check([[0.3, 11.6], [1.1, 21.2], [4.2, 58.4], [10.4, 60]].every(([size, m]) => Math.abs(swapM(size) - m) < 1e-9 && Math.abs(goneM(size) - 3 * m) < 1e-9), 'a creature is its mesh to 8 m + 12 x its size, 60 m at most, and a marionette to three times that')
if (bad) { console.log(`check-marionettes: ${bad} FAILED`); process.exit(1) }
console.log('check-marionettes: ok')
