// The shipped marionettes (design/pocket/wildlife/far-creatures.md "Shipping"): made from the roster, peoples and skins that ship, one for every form and every people in every skin, and every table row pointing at a picture that is there.
import { existsSync, readFileSync, statSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { BUMP, COLS, FAR, GONE, HEAD, MESH, PERSON_GONE_M, QUADS, ROUND, TILES, goneM, rungAt, swapM } from '../src/v2/render/marionettes.js'
import { PEOPLE_IDS, SHIPPED, sourceHash } from '../tools/creatures/marionette/shipped.mjs'
import { marionetteIndex, shippedMarionettes } from './lib/shipped-marionettes.mjs'

let bad = 0
const check = (ok, what, detail = '') => { console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? ` -- ${detail}` : ''}`); if (!ok) bad++ }

const index = marionetteIndex(), set = shippedMarionettes()
const { forms } = JSON.parse(readFileSync(new URL('../public/creatures/roster/roster.json', import.meta.url), 'utf8'))
check(index.source === sourceHash(), 'they were photographed from the roster, rigs, peoples, skins and builder on disk', 'else run node tools/creatures/marionette/bake.mjs')
const wanted = [...Object.keys(forms), ...PEOPLE_IDS]
const missing = wanted.filter((k) => !set.kindOf.has(k)), extra = [...set.kindOf.keys()].filter((k) => !wanted.includes(k))
check(missing.length === 0 && extra.length === 0 && PEOPLE_IDS.every((id) => set.people.has(id)), 'every form and every people has one and there are no others', [...missing, ...extra].join(', ') || `${Object.keys(forms).length} forms, ${PEOPLE_IDS.length} peoples' meshes`)
const bare = []
for (const id of PEOPLE_IDS) {
  const { looks } = set.people.get(id), skins = join(SHIPPED, `../skins/${id}.json`)
  const names = existsSync(skins) ? JSON.parse(readFileSync(skins, 'utf8')).looks.map((l) => l.name) : null
  if (names ? names.some((n) => !looks.some((l) => l.name === n)) : looks.length < 2 || looks.some((l) => !['skin', 'hair', 'cloth', 'accent'].every((c) => Number.isInteger(l[c])))) bare.push(id)
}
check(bare.length === 0, 'every skin of the humans is photographed, and several looks of each other people', bare.join(', ') || [...set.people].map(([id, p]) => `${id} ${p.looks.length}`).join(', '))
check(index.bump === BUMP && index.tiles === TILES && index.layers === Math.ceil(index.pictures / TILES ** 2) && index.bumpLayers <= index.layers && index.layers <= 256, 'the pictures are packed as the shader reads them, in no more layers than any headset must hold', `${index.pictures} pictures, ${index.layers} layers`)
const VIEWS = { 1: 4, 2: 2, 3: 2, 5: 8 }, wrong = []
let next = 0
for (const [id, k] of set.kindOf) {
  const { rows } = set.kinds[k], body = forms[id] ?? set.people.get(id), { joints } = body
  if (!rows.length || rows.length > QUADS) wrong.push(`${id}: ${rows.length} quads`)
  for (const r of rows) {
    const views = VIEWS[r[11]], layer = r[28]
    if (r.length !== COLS * 4 || !r.every(Number.isFinite) || !views || layer !== next || r[3] >= joints || r[7] >= joints || ((r[11] === ROUND || r[11] === HEAD) && !(r[29] > 0))) wrong.push(`${id}: mode ${r[11]}, picture ${layer} (want ${next}), joints ${r[3]} ${r[7]} of ${joints}`)
    next = layer + views
  }
  if (Boolean(body.glow) !== rows.some((r) => r[32] + r[33] + r[34] > 0)) wrong.push(`${id}: its glow`)
}
const firsts = next
for (const [id, k] of set.kindOf) {
  const { block, more } = set.kinds[k], looks = set.people.get(id)?.looks.length ?? 1
  if (looks === 1) continue
  if (set.kinds[k].rows[0][28] + more !== next) wrong.push(`${id}: its other looks start at ${set.kinds[k].rows[0][28] + more}, want ${next}`)
  next += block * (looks - 1)
}
check(wrong.length === 0 && next === index.pictures && index.bumpLayers === Math.ceil(firsts / TILES ** 2), 'every quad has its own pictures, bones its body has, and its glow if it has one', wrong.slice(0, 5).join('; ') || `${next} pictures used, the directions of ${firsts}`)
const astray = [...set.people].flatMap(([id, p]) => Object.entries(p.clips).filter(([, c]) => c.start + c.frames * p.joints * 2 > index.poses || c.dur <= 0).map(([name]) => `${id} ${name}`))
const short = [...set.people].flatMap(([id, p]) => ['idle', 'walk', 'threaten', 'sit-idle'].filter((c) => !p.clips[c]).map((c) => `${id} ${c}`))
check(astray.length + short.length === 0, 'the peoples have the clips the game plays, their poses all in poses.bin', [...astray, ...short].join(', ') || `${index.poses} texels`)
const wide = index.px * TILES
for (const [name, w, layers] of [['colour', wide, index.layers], ['cover', wide, index.layers], ['bumps', wide / BUMP, index.bumpLayers], ['glow', wide / BUMP, index.bumpLayers]]) {
  const tall = Math.ceil(layers / index.across)
  const file = join(SHIPPED, `${name}.webp`), info = execFileSync('webpinfo', [file], { encoding: 'utf8' })
  const got = [/Width: (\d+)/, /Height: (\d+)/].map((re) => Number(re.exec(info)?.[1]))
  check(got[0] === index.across * w && got[1] === tall * w && statSync(file).size > 0, `${name}.webp holds every layer`, `${got.join(' x ')}`)
}
check([[0.3, 11.6], [1.1, 21.2], [4.2, 58.4], [10.4, 60]].every(([size, m]) => Math.abs(swapM(size) - m) < 1e-9 && Math.abs(goneM(size) - 3 * m) < 1e-9), 'a creature is its mesh to 8 m + 12 x its size, 60 m at most, and a marionette to three times that')
check(rungAt(69, 1.75, FAR, PERSON_GONE_M) === FAR && rungAt(71, 1.75, FAR, PERSON_GONE_M) === GONE && rungAt(28, 1.75, MESH, PERSON_GONE_M) === MESH && rungAt(30, 1.75, MESH, PERSON_GONE_M) === FAR, 'a person changes over by the same size rule and vanishes at 70 m')
if (bad) { console.log(`check-marionettes: ${bad} FAILED`); process.exit(1) }
console.log('check-marionettes: ok')
