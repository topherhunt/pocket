// Parses design/pocket/creatures/roster.md, prints the tallies bible §6 sets
// quotas for, and writes tools/concept/creatures.json: one concept image per
// family, its stages side by side, and tools/concept/mesh-sources.json: one
// image per form. Spends nothing; generate.mjs does that.
//
// Usage: node tools/concept/roster-manifest.mjs [--check]   (--check: tallies only)

import { readFileSync, writeFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const TIERS = ['H', 'C', 'S', 'F', 'A']
const ELEMENTS = ['Fire', 'Water', 'Flora', 'Stone', 'Wind', 'Frost', 'Venom', 'Gloom', 'Sinew']
const SETTING = {
  Forest: 'a misty forest of towering conifers and oaks with ferns and mossy boulders',
  Swamp: 'a misty swamp of drowned trees, black water, reeds and hanging moss',
  Jungle: 'a dense jungle with layered canopy, vines, a waterfall and overgrown stone ruins',
  Desert: 'a desert of wind-carved rock, dunes and salt flats under hard sun',
  Canyon: 'a red rock canyon with sheer walls, mesas and pinnacles',
  Snow: 'a snowy mountainside with glaciers, jagged peaks and snow-laden pines',
  Caverns: 'a vast dark cavern lit by glowing blue-green fungus, with an underground lake',
  Waters: 'a clear rocky river pool under a small waterfall, ferns and mossy stones on the banks',
}
const STYLE = 'Painterly realistic fantasy creature concept art in the style of Horizon Zero Dawn production art. Mythical creatures with impossible combinations of features, rendered with believable anatomy, natural light, rich grounded palette, strong readable silhouettes, whole bodies in frame.'

function parseRoster() {
  const families = []
  let biome = null
  for (const line of readFileSync(resolve(ROOT, 'design/pocket/creatures/roster.md'), 'utf8').split('\n')) {
    const heading = line.match(/^## (\w+)$/)
    if (heading) { biome = heading[1]; continue }
    if (!biome || !line.startsWith('| ') || line.startsWith('| Family') || line.startsWith('|---')) continue
    const [family, stagesCol, lookCol, life, use, sound, egg] = line.slice(2, -2).split(' | ')
    if (!SETTING[biome]) throw new Error(`unknown biome heading "${biome}"`)
    const stages = stagesCol.split(' → ').map((s) => {
      const m = s.match(/^(\w+) \(([HCSFA]), (\w+)(?:\/(\w+))?\)$/)
      if (!m) throw new Error(`${family}: can't parse stage "${s}"`)
      const elements = [m[3], m[4]].filter(Boolean)
      for (const e of elements) if (!ELEMENTS.includes(e)) throw new Error(`${family}: unknown element ${e}`)
      return { name: m[1], tier: m[2], elements }
    })
    const drawn = !lookCol.startsWith('(')
    const looks = drawn ? lookCol.split(' / ') : []
    if (drawn && looks.length !== stages.length) throw new Error(`${family}: ${stages.length} stages but ${looks.length} looks`)
    families.push({ biome, family, stages, looks, life, use, sound, egg })
  }
  return families
}

function tallies(families) {
  const forms = families.flatMap((f) => f.stages.map((s) => ({ ...s, biome: f.biome })))
  console.log(`${forms.length} forms in ${families.length} families; ${forms.filter((s) => s.elements.length === 2).length} dual`)
  console.log(`\n${'biome'.padEnd(10)}${TIERS.map((t) => t.padStart(4)).join('')}  total`)
  for (const b of Object.keys(SETTING)) {
    const row = forms.filter((s) => s.biome === b)
    console.log(`${b.padEnd(10)}${TIERS.map((t) => String(row.filter((s) => s.tier === t).length).padStart(4)).join('')}  ${row.length}`)
  }
  console.log(`\n${'element'.padEnd(10)}${TIERS.map((t) => t.padStart(4)).join('')}  slots`)
  for (const e of ELEMENTS) {
    const row = forms.filter((s) => s.elements.includes(e))
    console.log(`${e.padEnd(10)}${TIERS.map((t) => String(row.filter((s) => s.tier === t).length).padStart(4)).join('')}  ${row.length}`)
  }
}

function prompt(f) {
  const where = SETTING[f.biome]
  if (f.looks.length === 1) return `A single creature, ${f.looks[0]}, in ${where}.`
  const order = ['first', 'second', 'third']
  const parts = f.looks.map((look, i) => `${order[i]}, ${look}`).join('; ')
  return `Evolution lineup of one fantasy creature family: ${f.looks.length} forms standing side by side left to right at true relative scale, in ${where}. Each form is a dramatic transformation of the one before: the first small, round, soft and cute; each later form larger, more angular, jagged and deadly, with new horns, spines, plates or limbs and a changed colouring. ${parts}.`
}

const families = parseRoster()
tallies(families)
if (!process.argv.includes('--check')) {
  const images = families.filter((f) => f.looks.length).map((f) => ({
    id: `${f.biome.toLowerCase()}-${f.family.toLowerCase()}`,
    aspect: f.looks.length === 1 ? '4:3' : '16:9',
    prompt: prompt(f),
  }))
  writeFileSync(resolve(ROOT, 'tools/concept/creatures.json'), JSON.stringify({ style: STYLE, images }, null, 2) + '\n')
  console.log(`\nwrote tools/concept/creatures.json: ${images.length} images`)

  // One image per form for image-to-3D. An id already in mesh-sources.json keeps its entry (prompt,
  // model), so a hand-tuned reroll survives regeneration; a roster look edit reaches it only if the entry is deleted.
  const meshPath = resolve(ROOT, 'tools/concept/mesh-sources.json')
  const mesh = JSON.parse(readFileSync(meshPath, 'utf8'))
  const tuned = new Map(mesh.images.map((img) => [img.id, img]))
  mesh.images = families.flatMap((f) => f.looks.map((look, i) => {
    const id = f.stages[i].name.toLowerCase()
    return tuned.get(id) || { id, prompt: `${look[0].toUpperCase()}${look.slice(1)}.` }
  }))
  writeFileSync(meshPath, JSON.stringify(mesh, null, 2) + '\n')
  console.log(`wrote tools/concept/mesh-sources.json: ${mesh.images.length} forms`)
}
