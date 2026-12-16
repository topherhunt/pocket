// The asset browser's index (assets.html): every creature, person and prop, shipped or planned. A planned asset is a slot: a row of
// design/pocket/creatures/roster.md (creatures) or an entry of a concept manifest below (people and props). How far a slot has got is read
// off its gitignored workspace, so a slot shows as soon as it exists and its mesh and clips as soon as they are built.

import fs from 'node:fs'
import path from 'node:path'
import { DATA as FORMS } from '../../src/pocket/stats-data.js'
import { CREATURES } from '../creatures/creature-roster.mjs'
import { PROPS } from '../props/gen/prop-roster.mjs'

const CREATURE_WORK = 'tools/creatures/work'
const PROP_WORK = 'tools/props/gen/work'
// Concept manifests whose entries are slots: the kind and set they hold, and where each entry's workspace lives.
const MANIFESTS = [
  { file: 'peoples-mesh', kind: 'npc', set: 'people', work: CREATURE_WORK },
  { file: 'props-mesh', kind: 'prop', set: 'village', work: PROP_WORK },
  { file: 'villages-mesh', kind: 'prop', set: 'building', work: PROP_WORK },
  { file: 'wrecks-mesh', kind: 'prop', set: 'wreck', work: PROP_WORK },
  { file: 'items-mesh', kind: 'prop', set: 'item', work: PROP_WORK },
  { file: 'aurora-items-mesh', kind: 'prop', set: 'item', work: PROP_WORK },
  { file: 'aurora-chest-mesh', kind: 'prop', set: 'item', work: PROP_WORK },
  { file: 'nests-mesh', kind: 'prop', set: 'nest', work: CREATURE_WORK, prefix: 'nest-' },
]
const PROP_BIOMES = ['forest', 'swamp', 'jungle', 'desert', 'canyon', 'snow']

const titleCase = (id) => id.replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase())

/** Every asset as { id, kind, name, set, biome, plan, stage, view, image, prompt, info }; `view` is null, { vat: rosterKey } or { glb: url }. */
export function assetIndex(root) {
  const has = (rel) => fs.existsSync(path.join(root, rel))
  const url = (rel) => '/' + rel
  const roster = JSON.parse(fs.readFileSync(path.join(root, 'public/creatures/roster/roster.json'), 'utf8')).forms
  const out = new Map()
  const add = (a) => { if (!out.has(a.id)) out.set(a.id, a) }

  // How far an unshipped slot has got: its newest workspace product, else its concept art.
  const progress = (work, art) => {
    for (const [stage, file] of [['rigged', 'rigged.glb'], ['mesh', 'meshes/0-adaptive.glb'], ['mesh', 'mesh.glb']]) {
      if (work && has(`${work}/${file}`)) return { stage, view: { glb: url(`${work}/${file}`) } }
    }
    return { stage: art ? 'image' : 'slot', view: null }
  }
  const firstOf = (...rels) => { const f = rels.find((r) => r && has(r)); return f ? url(f) : null }

  for (const f of FORMS) {
    const key = f.form.toLowerCase()
    const work = `${CREATURE_WORK}/${key}`
    const art = firstOf(`design/pocket/art/mesh-sources-toon/${key}-toon.jpg`, `${work}/source.png`)
    const body = roster[key]
    const rig = `tools/creatures/rigs/${key}.json`
    add({
      id: key, kind: 'creature', name: f.form, set: f.family, biome: f.biome,
      plan: body ? body.plan : has(rig) ? JSON.parse(fs.readFileSync(path.join(root, rig), 'utf8')).plan : null,
      ...(body ? { stage: 'shipped', view: { vat: key } } : progress(work, art)),
      image: art, prompt: null,
      info: { family: f.family, tier: f.tier, elements: f.elements.join('/'), ...(body ? { size: `${body.sizeM} m` } : {}) },
    })
  }

  for (const m of MANIFESTS) {
    for (const img of JSON.parse(fs.readFileSync(path.join(root, `tools/concept/${m.file}.json`), 'utf8')).images) {
      const id = (m.prefix ?? '') + img.id
      const work = `${m.work}/${id}`
      const shipped = m.kind === 'npc' ? `public/creatures/${id}.glb` : `public/gen-props/${id}.glb`
      const art = firstOf(`design/pocket/art/${m.file}/${img.id}.jpg`, `${work}/source.png`)
      add({
        id, kind: m.kind, name: titleCase(id), set: m.set,
        biome: m.set === 'wreck' ? 'coast' : PROP_BIOMES.find((b) => id.startsWith(b + '-')) ?? null,
        plan: m.kind === 'npc' ? 'biped' : null,
        ...(has(shipped) ? { stage: 'shipped', view: { glb: url(shipped) } } : progress(work, art)),
        image: art, prompt: img.prompt, info: {},
      })
    }
  }

  for (const p of PROPS) {
    const work = `${PROP_WORK}/${p.id}`
    const shipped = `public/gen-props/${p.id}.glb`
    const art = firstOf(`${work}/source.png`)
    add({
      id: p.id, kind: 'prop', name: p.label, set: p.category, biome: null, plan: null,
      ...(has(shipped) ? { stage: 'shipped', view: { glb: url(shipped) } } : progress(work, art)),
      image: art, prompt: p.description, info: { size: `${p.sizeM} m` },
    })
  }

  // Shipped files no slot names: the gen-props bench's own picks, and the classic creatures and people that predate the roster.
  for (const f of fs.readdirSync(path.join(root, 'public/gen-props')).filter((n) => n.endsWith('.glb'))) {
    const id = f.slice(0, -4)
    add({ id, kind: 'prop', name: titleCase(id), set: 'other', biome: PROP_BIOMES.find((b) => id.startsWith(b + '-')) ?? null, plan: null,
      stage: 'shipped', view: { glb: url(`public/gen-props/${f}`) }, image: firstOf(`${PROP_WORK}/${id}/source.png`), prompt: null, info: {} })
  }
  for (const f of fs.readdirSync(path.join(root, 'public/creatures')).filter((n) => n.endsWith('.glb') && !/-lod\d+\.glb$/.test(n))) {
    const id = f.slice(0, -4)
    const c = CREATURES.find((e) => e.id === id)
    if (!c) throw new Error(`assets: public/creatures/${f} is in no roster`)
    add({ id, kind: c.rigType === 'biped' ? 'npc' : 'creature', name: c.label ?? titleCase(id), set: 'classic', biome: null, plan: c.rigType,
      stage: 'shipped', view: { glb: url(`public/creatures/${f}`) }, image: firstOf(`${CREATURE_WORK}/${id}/source.png`), prompt: null, info: { size: `${c.sizeM} m` } })
  }
  return [...out.values()]
}
