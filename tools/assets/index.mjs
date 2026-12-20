// The asset browser's index (models.html): every creature, person, prop and building, shipped or planned. A planned asset is a slot: a row of
// design/pocket/creatures/roster.md (creatures) or an entry of a concept manifest below (people and props). How far a slot has got is read
// off its gitignored workspace, so a slot shows as soon as it exists and its mesh and clips as soon as they are built. A meshed asset's grid
// still is drawn once by the page and kept in tmp/asset-thumbs/, named by a key of the files its view reads, so a rebuild draws it again.

import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { batchOf } from './batch.mjs'
import { DATA as FORMS } from '../../src/pocket/stats-data.js'
import { CREATURES } from '../creatures/creature-roster.mjs'
import { PROPS } from '../props/gen/prop-roster.mjs'
import { frontOf } from '../../src/v2/render/building-card.js'

const CREATURE_WORK = 'tools/creatures/work'
const PROP_WORK = 'tools/props/gen/work'
// Concept manifests whose entries are slots: the kind and set they hold, and where each entry's workspace lives.
const MANIFESTS = [
  { file: 'peoples-mesh', kind: 'npc', set: 'people', work: CREATURE_WORK },
  { file: 'props-mesh', kind: 'prop', set: 'village', work: PROP_WORK },
  { file: 'villages-mesh', kind: 'building', set: 'village', work: PROP_WORK },
  { file: 'wrecks-mesh', kind: 'prop', set: 'wreck', work: PROP_WORK },
  { file: 'items-mesh', kind: 'prop', set: 'item', work: PROP_WORK },
  { file: 'aurora-items-mesh', kind: 'prop', set: 'item', work: PROP_WORK },
  { file: 'aurora-chest-mesh', kind: 'prop', set: 'item', work: PROP_WORK },
  { file: 'nests-mesh', kind: 'prop', set: 'nest', work: CREATURE_WORK, prefix: 'nest-' },
]
const PROP_BIOMES = ['forest', 'swamp', 'jungle', 'desert', 'canyon', 'snow']

const titleCase = (id) => id.replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase())

export const THUMBS = 'tmp/asset-thumbs'
// Raise it when models-main.js draws its stills differently: every key changes, so every still is drawn again.
const THUMB_REV = 1

/** The image files a GLB names beside it, read from its JSON chunk alone. */
function glbImages(file) {
  const fd = fs.openSync(file, 'r')
  try {
    const head = Buffer.alloc(20)
    fs.readSync(fd, head, 0, 20, 0)
    if (head.toString('latin1', 0, 4) !== 'glTF') throw new Error(`assets: ${file} is not a GLB`)
    const json = Buffer.alloc(head.readUInt32LE(12))
    fs.readSync(fd, json, 0, json.length, 20)
    return (JSON.parse(json.toString('utf8')).images ?? []).map((i) => i.uri).filter(Boolean)
  } finally { fs.closeSync(fd) }
}

/** The files a view reads: a GLB and the textures it names, or the whole creature roster. */
function viewFiles(root, view) {
  if (view.vat) return fs.readdirSync(path.join(root, 'public/creatures/roster')).map((n) => `public/creatures/roster/${n}`)
  const rel = view.glb.slice(1)
  return [rel, ...glbImages(path.join(root, rel)).map((u) => path.posix.join(path.posix.dirname(rel), u))]
}

/** Keep `webp`, the page's still of `id` under `key`, in place of any older one. */
export function saveThumb(root, id, key, webp) {
  if (!/^[a-z0-9-]+$/.test(id) || !/^[0-9a-f]{12}$/.test(key)) throw new Error(`assets: bad thumb name ${id}@${key}`)
  const dir = path.join(root, THUMBS)
  fs.mkdirSync(dir, { recursive: true })
  for (const n of fs.readdirSync(dir)) if (n.startsWith(`${id}@`)) fs.rmSync(path.join(dir, n))
  fs.writeFileSync(path.join(dir, `${id}@${key}.webp`), webp)
}

/** Every asset as { id, kind, name, set, biome, plan, stage, view, image, prompt, info, batch, thumb, thumbKey, bytes, dense, card }.
 * `view` is null, { vat: rosterKey } or { glb: url }; `thumb` the URL of its current still or null; `bytes` a GLB's size with its textures;
 * `dense` the URL of the generation the adaptive build reduced; `card` the far card the game draws for it ('spun', 'heading', 'front'); a meshed
 * building's `front` the wall its card and its door face (building-card.js). */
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

  const buildings = new Map() // id -> its manifest entry
  for (const m of MANIFESTS) {
    for (const img of JSON.parse(fs.readFileSync(path.join(root, `tools/concept/${m.file}.json`), 'utf8')).images) {
      const id = (m.prefix ?? '') + img.id
      const work = `${m.work}/${id}`
      const shipped = `public/${{ npc: 'creatures', building: 'gen-buildings', prop: 'gen-props' }[m.kind]}/${id}.glb`
      const art = firstOf(`design/pocket/art/${m.file}/${img.id}.jpg`, `${work}/source.png`)
      add({
        id, kind: m.kind, name: titleCase(id), set: m.set,
        biome: m.set === 'wreck' ? 'coast' : PROP_BIOMES.find((b) => id.startsWith(b + '-')) ?? null,
        plan: m.kind === 'npc' ? 'biped' : null,
        ...(has(shipped) ? { stage: 'shipped', view: { glb: url(shipped) } } : progress(work, art)),
        image: art, prompt: img.prompt, info: {},
      })
      if (m.kind === 'building') buildings.set(id, img)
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
  const batches = batchOf()
  for (const a of out.values()) {
    a.batch = batches.get(a.id) ?? null
    Object.assign(a, { thumb: null, thumbKey: null, bytes: null, dense: null, card: null })
    if (!a.view) continue
    const files = viewFiles(root, a.view).map((f) => [f, fs.statSync(path.join(root, f))])
    a.thumbKey = crypto.createHash('sha1').update(JSON.stringify([THUMB_REV, files.map(([f, s]) => [f, s.mtimeMs, s.size])])).digest('hex').slice(0, 12)
    if (has(`${THUMBS}/${a.id}@${a.thumbKey}.webp`)) a.thumb = `/__assets/thumb/${a.id}@${a.thumbKey}.webp`
    if (a.view.glb) a.bytes = files.reduce((n, [, s]) => n + s.size, 0)
    const dense = [`${PROP_WORK}/${a.id}/meshes/0.glb`, `${CREATURE_WORK}/${a.id}/meshes/0.glb`].find(has)
    if (dense && url(dense) !== a.view.glb) a.dense = url(dense)
    a.card = a.view.vat ? 'heading' : a.kind === 'prop' || a.kind === 'building' ? 'spun' : a.kind === 'npc' && a.set !== 'classic' ? 'front' : null
    if (a.kind === 'building') a.front = frontOf(buildings.get(a.id))
  }
  return [...out.values()]
}
