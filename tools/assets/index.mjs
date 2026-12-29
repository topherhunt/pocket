// The asset browser's index (models.html): every creature, person, building, prop, item and natural thing, shipped or planned. A planned asset is a slot: a row of
// design/pocket/creatures/roster.md (creatures) or an entry of a concept manifest below (people and props). How far a slot has got is read
// off its gitignored workspace, so a slot shows as soon as it exists and its mesh and clips as soon as they are built. A meshed asset's grid
// still is drawn once by the page and kept in tmp/asset-thumbs/, named by a key of the files its view reads, so a rebuild draws it again.

import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { batchOf } from './batch.mjs'
import { sharedClips } from './shared-clips.mjs'
import { DATA as FORMS } from '../../src/pocket/stats-data.js'
import { SKIN_PX, eggShape } from '../../src/pocket/egg-look.js'
import { CREATURES } from '../creatures/creature-roster.mjs'
import { PROPS } from '../props/gen/prop-roster.mjs'
import { frontOf } from '../../src/v2/render/building-card.js'
import { natureList } from '../../src/props/nature.js'
import { METHOD } from '../mesh/adaptive/stamp.mjs'
import { webpSize } from '../tripo-pack.mjs'

const CREATURE_WORK = 'tools/creatures/work'
const PROP_WORK = 'tools/props/gen/work'
// Concept manifests whose entries are slots: the kind and set they hold, the public/ folder they ship to, and where each entry's workspace lives. With `picks`, only the entries given a triangle budget count; the rest are drafts.
const MANIFESTS = [
  { file: 'peoples-mesh', kind: 'npc', dir: 'creatures', set: 'people', work: CREATURE_WORK },
  { file: 'props-mesh', kind: 'prop', dir: 'gen-props', set: 'village', work: PROP_WORK },
  { file: 'town-props-mesh', kind: 'prop', dir: 'gen-props', set: 'town', work: PROP_WORK },
  { file: 'villages-mesh', kind: 'building', dir: 'gen-buildings', set: 'village', work: PROP_WORK },
  { file: 'leafkin-mesh', kind: 'building', dir: 'gen-buildings', set: 'village', work: PROP_WORK },
  { file: 'windsworn-mesh', kind: 'building', dir: 'gen-buildings', set: 'village', work: PROP_WORK },
  { file: 'items-mesh', kind: 'item', dir: 'gen-props', set: 'item', work: PROP_WORK },
  { file: 'nests-mesh', kind: 'nature', dir: 'gen-props', set: 'nest', work: PROP_WORK, prefix: 'nest-' },
  { file: 'old-ones-mesh', kind: 'building', dir: 'gen-props', set: 'old ones', work: PROP_WORK, picks: true },
]
// Props drawn by code, not generated: the module that draws each, and its size.
const CODE_MADE = [
  { id: 'egg', set: 'nest', file: 'src/pocket/egg-look.js', tris: eggShape().index.length / 3, texPx: SKIN_PX, prompt: 'One shape, its skin drawn from each egg\'s seed: the marks wear the colour of its kind of animal, and the pattern and the shell\'s tint vary egg by egg.' },
]
// Ones the prop roster or a bare file names that are no prop: [kind, set].
const NOT_PROPS = {
  'log-fallen': ['nature', 'deadwood'], 'stump-rotting': ['nature', 'deadwood'], 'crystal-cluster': ['nature', 'rock'], 'skeleton-deer': ['nature', 'bones'], 'skull-elk': ['nature', 'bones'], 'cave-mouth': ['nature', 'cave'],
  carrot: ['item', 'item'], 'flare-gun': ['item', 'item'],
}
const PROP_BIOMES = ['forest', 'swamp', 'jungle', 'desert', 'canyon', 'snow']

const titleCase = (id) => id.replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase())

export const THUMBS = 'tmp/asset-thumbs'
// Raise it when models-main.js draws its stills differently: every key changes, so every still is drawn again.
const THUMB_REV = 2

/** Local YYYY-MM-DD. */
const day = (ms) => new Date(ms).toLocaleDateString('sv')

/** Pixel width of a WebP, PNG or JPEG from its header. */
function imageWidth(b) {
  if (b.toString('latin1', 0, 4) === 'RIFF') return webpSize(b).width
  if (b.toString('latin1', 1, 4) === 'PNG') return b.readUInt32BE(16)
  if (b.readUInt16BE(0) !== 0xffd8) throw new Error('assets: a map that is neither WebP, PNG nor JPEG')
  for (let at = 2; ; at += 2 + b.readUInt16BE(at + 2)) if (b[at + 1] >= 0xc0 && b[at + 1] <= 0xc3) return b.readUInt16BE(at + 7)
}

/** What a GLB's headers say, read without its geometry: `{ tris, texPx, uris, stamp }`, `uris` the image files beside it, `stamp` its adaptive build's or null. */
function glbFacts(file) {
  const fd = fs.openSync(file, 'r')
  const read = (at, n) => { const b = Buffer.alloc(n); return b.subarray(0, fs.readSync(fd, b, 0, n, at)) }
  try {
    const head = read(0, 20)
    if (head.toString('latin1', 0, 4) !== 'glTF') throw new Error(`assets: ${file} is not a GLB`)
    const jsonLen = head.readUInt32LE(12)
    const j = JSON.parse(read(20, jsonLen).toString('utf8'))
    const tris = j.meshes.flatMap((m) => m.primitives).reduce((n, p) => n + j.accessors[p.indices ?? p.attributes.POSITION].count / 3, 0)
    const colour = j.materials?.[0]?.pbrMetallicRoughness?.baseColorTexture
    let texPx = null
    if (colour) {
      const t = j.textures[colour.index], img = j.images[t.source ?? t.extensions.EXT_texture_webp.source]
      texPx = imageWidth(img.uri ? fs.readFileSync(path.join(path.dirname(file), img.uri)) : read(28 + jsonLen + (j.bufferViews[img.bufferView].byteOffset ?? 0), 1 << 16))
    }
    return { tris: Math.round(tris), texPx, uris: (j.images ?? []).map((i) => i.uri).filter(Boolean), stamp: j.asset.extras?.mesh ?? null }
  } finally { fs.closeSync(fd) }
}

/** The files a view reads: a GLB and the textures it names (`uris`), or the whole creature roster. */
function viewFiles(root, view, uris) {
  if (view.code) return [CODE_MADE.find((c) => c.id === view.code).file]
  if (view.vat) return fs.readdirSync(path.join(root, 'public/creatures/roster')).map((n) => `public/creatures/roster/${n}`)
  const rel = view.glb.slice(1)
  return [rel, ...uris.map((u) => path.posix.join(path.posix.dirname(rel), u))]
}

/** Keep `webp`, the page's still of `id` under `key`, in place of any older one. */
export function saveThumb(root, id, key, webp) {
  if (!/^[a-z0-9-]+$/.test(id) || !/^[0-9a-f]{12}$/.test(key)) throw new Error(`assets: bad thumb name ${id}@${key}`)
  const dir = path.join(root, THUMBS)
  fs.mkdirSync(dir, { recursive: true })
  for (const n of fs.readdirSync(dir)) if (n.startsWith(`${id}@`)) fs.rmSync(path.join(dir, n))
  fs.writeFileSync(path.join(dir, `${id}@${key}.webp`), webp)
}

/** Every asset as { id, kind, name, set, biome, plan, stage, view, image, prompt, info, batch, tris, texPx, remeshed, thumb, thumbKey, bytes, dense, card, marionette }.
 * `kind` is creature, npc, building, prop, item (what a player picks up or uses), tree, nature (every other natural thing), or discarded (a plant Topher turned down, kept for its contours); a `stage` of 'picked' is a tree he chose for a biome, 'candidate' one that awaits his pick or lost it.
 * `view` is null, { vat: rosterKey }, { glb: url }, { code: id } (CODE_MADE) or { nature: id } (nature.js), `tris` and `texPx` its triangles and map width; `remeshed` the day the current adaptive
 * build made it, or null where it never has; `thumb` the URL of its current still or null; `bytes` a GLB's size with its textures;
 * `oh` { glb, only } a creature's candidate clips (tools/creatures/oh): all in the file, or `only` those its recipe still lists once it `ships`, and null when none wait; `shared` its clips other creatures play too (shared-clips.mjs); `dense` the URL of the generation the adaptive build reduced; `card` its baked still card ('spun', 'heading', 'front'); `marionette` whether it has one, as every moving being the game keeps does; a meshed
 * village building's `front` the wall its card and its door face (building-card.js). */
export function assetIndex(root) {
  const has = (rel) => fs.existsSync(path.join(root, rel))
  const url = (rel) => '/' + rel
  const { forms: roster, atlas } = JSON.parse(fs.readFileSync(path.join(root, 'public/creatures/roster/roster.json'), 'utf8'))
  const shared = sharedClips(root, roster)
  const out = new Map()
  const add = (a) => { if (!out.has(a.id)) out.set(a.id, a) }

  // How far an unshipped slot has got: its newest workspace product, else its concept art.
  // A build newer than the shipped file is a remake under review, and shows in its place.
  const progress = (work, art) => {
    for (const [stage, file] of [['rigged', 'rigged.glb'], ['mesh', 'meshes/0-adaptive.glb'], ['mesh', 'mesh.glb']]) {
      if (work && has(`${work}/${file}`)) return { stage, view: { glb: url(`${work}/${file}`) } }
    }
    return { stage: art ? 'image' : 'slot', view: null }
  }
  const newer = (a, b) => has(a) && fs.statSync(path.join(root, a)).mtimeMs > fs.statSync(path.join(root, b)).mtimeMs
  const firstOf = (...rels) => { const f = rels.find((r) => r && has(r)); return f ? url(f) : null }

  for (const f of FORMS) {
    const key = f.form.toLowerCase()
    const work = `${CREATURE_WORK}/${key}`
    const art = firstOf(`design/pocket/art/mesh-sources-toon/${key}-toon.jpg`, `${work}/source.png`)
    const body = roster[key]
    const rig = `tools/creatures/rigs/${key}.json`
    const { ships, candidates } = body ? JSON.parse(fs.readFileSync(path.join(root, `tools/creatures/oh/creatures/${key}.json`), 'utf8')) : {}
    const oh = ships && !candidates ? null : firstOf(`${work}/oh.glb`)
    add({
      id: key, kind: 'creature', name: f.form, set: f.family, biome: f.biome,
      plan: body ? body.plan : has(rig) ? JSON.parse(fs.readFileSync(path.join(root, rig), 'utf8')).plan : null,
      ...(body ? { stage: 'shipped', view: { vat: key } } : progress(work, art)),
      oh: oh && { glb: oh, only: ships ? candidates : null },
      shared: shared.get(key) ?? {},
      image: art, prompt: null,
      info: { family: f.family, tier: f.tier, elements: f.elements.join('/'), ...(body ? { size: `${body.sizeM} m` } : {}) },
    })
  }

  const buildings = new Map() // a village building's id -> its manifest entry
  for (const m of MANIFESTS) {
    for (const img of JSON.parse(fs.readFileSync(path.join(root, `tools/concept/${m.file}.json`), 'utf8')).images) {
      if (m.picks && !img.tris) continue
      const id = (m.prefix ?? '') + img.id
      const work = `${m.work}/${id}`
      const shipped = `public/${m.dir}/${id}.glb`
      const art = firstOf(`design/pocket/art/${m.file}/${img.id}.jpg`, `${work}/source.png`)
      add({
        id, kind: m.kind, name: titleCase(id), set: m.set,
        biome: PROP_BIOMES.find((b) => id.startsWith(b + '-')) ?? null,
        plan: m.kind === 'npc' ? 'biped' : null,
        ...(has(shipped) && !newer(`${work}/meshes/0-adaptive.glb`, shipped) ? { stage: 'shipped', view: { glb: url(shipped) } } : progress(work, art)),
        image: art, prompt: img.prompt, info: {},
      })
      if (m.dir === 'gen-buildings') buildings.set(id, img)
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

  for (const c of CODE_MADE) {
    add({ id: c.id, kind: 'item', name: titleCase(c.id), set: c.set, biome: null, plan: null, stage: 'shipped', view: { code: c.id }, image: null, prompt: c.prompt, info: { 'made by': c.file } })
  }

  const nature = new Map(natureList(JSON.parse(fs.readFileSync(path.join(root, 'public/flora/flora.json'), 'utf8'))).map((n) => [n.id, n]))
  for (const n of nature.values()) {
    if (out.has(n.id)) throw new Error(`assets: ${n.id} is both a natural thing and a ${out.get(n.id).kind}`)
    add({ id: n.id, kind: n.kind, name: n.name, set: n.set, biome: n.biome, plan: null, stage: n.stage, view: { nature: n.id }, image: null, prompt: n.note, info: { height: `${n.heightM.toFixed(n.heightM < 1 ? 2 : 1)} m`, ...(n.picked.length && { 'picked for': n.picked.join(' and ') }) } })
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
  for (const [id, [kind, set]] of Object.entries(NOT_PROPS)) {
    if (!out.has(id)) throw new Error(`assets: no asset ${id} to call ${kind}`)
    Object.assign(out.get(id), { kind, set })
  }
  const batches = batchOf()
  for (const a of out.values()) {
    a.batch = batches.get(a.id) ?? null
    Object.assign(a, { tris: null, texPx: null, remeshed: null, thumb: null, thumbKey: null, bytes: null, dense: null, card: null, marionette: false, lods: 1 })
    if (!a.view) continue
    const glb = a.view.glb && glbFacts(path.join(root, a.view.glb))
    const build = [PROP_WORK, CREATURE_WORK].map((w) => `${w}/${a.id}/meshes/0-adaptive.glb`).find(has)
    const natural = a.view.nature ? nature.get(a.id) : null
    const files = (natural?.files ?? viewFiles(root, a.view, glb?.uris)).map((f) => [f, fs.statSync(path.join(root, f))])
    a.thumbKey = crypto.createHash('sha1').update(JSON.stringify([THUMB_REV, files.map(([f, s]) => [f, s.mtimeMs, s.size])])).digest('hex').slice(0, 12)
    if (has(`${THUMBS}/${a.id}@${a.thumbKey}.webp`)) a.thumb = `/__assets/thumb/${a.id}@${a.thumbKey}.webp`
    const made = natural ?? (a.view.code && CODE_MADE.find((c) => c.id === a.view.code))
    a.tris = glb ? glb.tris : made ? made.tris : roster[a.view.vat].lods[0].tris
    a.texPx = glb ? glb.texPx : made ? made.texPx : atlas.tile
    // A build's own date where its workspace is here; a shipped mesh without one goes by its stamp.
    const built = build ?? (glb?.stamp ? a.view.glb.slice(1) : null)
    if (built && glbFacts(path.join(root, built)).stamp?.method === METHOD) a.remeshed = day(fs.statSync(path.join(root, built)).mtimeMs)
    if (natural?.mesh?.method === METHOD) a.remeshed = day(files[0][1].mtimeMs)
    if (glb) a.bytes = files.reduce((n, [, s]) => n + s.size, 0)
    const dense = [`${PROP_WORK}/${a.id}/meshes/0.glb`, `${CREATURE_WORK}/${a.id}/meshes/0.glb`].find(has)
    if (dense && url(dense) !== a.view.glb) a.dense = url(dense)
    a.card = natural ? (natural.card ? 'spun' : null) : a.view.code ? null : a.view.vat ? 'heading' : a.kind === 'npc' ? (a.set === 'classic' ? null : 'front') : a.kind === 'creature' ? null : 'spun'
    a.marionette = Boolean(a.view.vat) || (a.kind === 'npc' && a.set !== 'classic' && a.stage === 'shipped')
    if (natural) a.lods = natural.lods
    if (buildings.has(a.id)) a.front = frontOf(buildings.get(a.id))
  }
  return [...out.values()]
}
