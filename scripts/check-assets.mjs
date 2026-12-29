// The asset browser's index (tools/assets/index.mjs, drawn by models.html) lists every shipped creature, person, building, prop, item and natural thing, each under its own type, and every path
// it hands the page exists, and every meshed one is in exactly one review batch (tools/assets/batch.mjs); and a building's far card is turned
// to show its front and left walls (src/v2/render/building-card.js).
import fs from 'node:fs'
import path from 'node:path'
import { assetIndex } from '../tools/assets/index.mjs'
import { BIOME_BUSHES, BIOME_TREES } from '../src/props/nature.js'
import { RAGGED_TREES } from '../src/props/ragged/index.js'
import { readBatches } from '../tools/assets/batch.mjs'
import THREE from '../src/three-instance.js'
import { buildingCard } from '../src/v2/render/building-card.js'

const root = path.resolve(import.meta.dirname, '..')
const assets = assetIndex(root)
const byId = new Map(assets.map((a) => [a.id, a]))
let fails = 0
const check = (ok, msg) => { console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) fails++ }

const roster = JSON.parse(fs.readFileSync(path.join(root, 'public/creatures/roster/roster.json'), 'utf8')).forms
const missingForms = Object.keys(roster).filter((k) => byId.get(k)?.view?.vat !== k)
check(missingForms.length === 0, `every roster form shows as its VAT body (${Object.keys(roster).length})${missingForms.length ? ': missing ' + missingForms.join(', ') : ''}`)

const shippedGlbs = [
  ...['gen-props', 'gen-buildings'].flatMap((d) => fs.readdirSync(path.join(root, 'public', d)).filter((n) => n.endsWith('.glb')).map((n) => `/public/${d}/${n}`)),
  ...fs.readdirSync(path.join(root, 'public/creatures')).filter((n) => n.endsWith('.glb') && !/-lod\d+\.glb$/.test(n)).map((n) => `/public/creatures/${n}`),
]
const shown = new Set(assets.map((a) => a.view?.glb).filter(Boolean))
// A prop's newer build shows in its shipped file's place until it ships too.
const mtime = (u) => fs.statSync(path.join(root, u)).mtimeMs
const remade = (u) => {
  const build = `/tools/props/gen/work/${path.basename(u, '.glb')}/meshes/0-adaptive.glb`
  return u.startsWith('/public/gen-props/') && shown.has(build) && mtime(build) > mtime(u)
}
const unshown = shippedGlbs.filter((u) => !shown.has(u) && !remade(u))
check(unshown.length === 0, `every shipped prop, building and creature GLB shows, or its newer build does (${shippedGlbs.length})${unshown.length ? ': missing ' + unshown.join(', ') : ''}`)

const dead = assets.flatMap((a) => [a.view?.glb, a.image].filter(Boolean)).filter((u) => !fs.existsSync(path.join(root, u)))
check(dead.length === 0, `every GLB and image path exists${dead.length ? ': ' + dead.join(', ') : ''}`)

const badStage = assets.filter((a) => (a.stage === 'shipped') !== (a.view?.vat !== undefined || a.view?.code !== undefined || (a.view?.nature !== undefined && !['candidate', 'picked'].includes(a.stage)) || /^\/public\//.test(a.view?.glb ?? '')))
check(badStage.length === 0, `"shipped" means a VAT body, a public/ GLB or a shape made in code${badStage.length ? ': ' + badStage.map((a) => a.id).join(', ') : ''}`)

const unmeasured = assets.filter((a) => a.view && !(a.tris > 0 && a.texPx > 0)).map((a) => a.id)
check(unmeasured.length === 0, `every meshed asset says its triangles and texture size${unmeasured.length ? ': ' + unmeasured.join(', ') : ''}`)

const kinds = Object.groupBy(assets, (a) => a.kind)
check(Object.keys(kinds).sort().join() === 'building,creature,discarded,item,nature,npc,prop,tree', `assets are buildings, creatures, discarded plants, items, natural things, npcs, props and trees (${Object.entries(kinds).map(([k, v]) => `${v.length} ${k}`).join(', ')})`)

const bushes = new Set(Object.values(BIOME_BUSHES).flat())
// Topher's rulings on where things go and which plants he approved (design/pocket/00-requirements.md "One committed asset browser").
const misplaced = Object.entries({
  tree: ['joshua-proc', 'candelabra-1', 'wellbarrel-1', 'stonecup-1', ...RAGGED_TREES.filter((t) => !t.discarded && !bushes.has(t.id)).map((t) => t.id)],
  nature: [...bushes, 'gulletwort-3', 'snapjaw-1', 'trumpetbloom-1', 'flamebract-1', 'fiddlecrown-1', 'stripeleaf-1', 'padlily-1', 'fern', 'boulder', 'crystal-cluster', 'nest-bird'],
  discarded: ['mangrove-3', 'strangler-proc', 'lanternfruit-4', 'juniper-2', 'bristlecone-1', 'antlerbush-1', 'mistpuff-1', 'saltspire-4', 'snowcandle-1', 'oak-proc', 'drowned-1', 'dead-crookback', 'dead-gallows', 'dead-hag', 'dead-claw', 'mangrove-wall', 'mangrove-tangle', 'jungle-pagoda', 'jungle-rain', 'jungle-star', 'thorn-fountain', 'juniper-wind', 'mangrove-walker', 'dead-cypress', 'palm-proc', 'oak-copper', 'bristlecone-bare-a', 'bristlecone-bare-b', 'juniper-old'],
  building: ['vault-gem-door', 'portal-split-hex'],
  item: ['builder-relic', 'coin-pile', 'flask', 'egg', 'carrot'],
}).flatMap(([kind, ids]) => ids.filter((id) => byId.get(id)?.kind !== kind).map((id) => `${id} is ${byId.get(id)?.kind}, not ${kind}`))
check(misplaced.length === 0, `trees, plants, rocks, discarded plants, items and the Old Ones' pieces each stand under their type${misplaced.length ? ': ' + misplaced.join(', ') : ''}`)
const picks = new Set(Object.values(BIOME_TREES).flat()), lostPicks = [...picks].filter((id) => byId.get(id)?.kind !== 'tree')
check(lostPicks.length === 0, `every tree picked for a biome is under trees (${picks.size})${lostPicks.length ? ': not ' + lostPicks.join(', ') : ''}`)
const judged = assets.filter((a) => (a.kind === 'discarded' || RAGGED_TREES.some((t) => t.id === a.id)) && a.stage !== (picks.has(a.id) || bushes.has(a.id) ? 'picked' : 'candidate')).map((a) => a.id)
check(judged.length === 0, `new trees are picked or candidates and discarded plants candidates, none shipped${judged.length ? ': ' + judged.join(', ') : ''}`)
const woody = assets.filter((a) => a.kind === 'tree' || (a.kind === 'discarded' && a.set === 'tree')), unled = woody.filter((a) => !a.name.toLowerCase().startsWith(`${a.biome} - `)).map((a) => a.id)
check(woody.length > 30 && unled.length === 0, `every tree's name leads with its biome (${woody.length})${unled.length ? ': ' + unled.join(', ') : ''}`)

const untagged = assets.filter((a) => a.view && a.batch === null).map((a) => a.id)
check(untagged.length === 0, `every meshed asset is in a review batch${untagged.length ? ': tag ' + untagged.join(' ') + ' with node tools/assets/batch.mjs' : ''}`)
const strays = readBatches().flatMap((b) => b.ids).filter((id) => !byId.get(id)?.view)
check(strays.length === 0, `every batched id is a meshed asset${strays.length ? ': ' + strays.join(', ') : ''}`)

// A box 4 wide and 2 deep, its wall on each side tagged by its normal: whichever is the front, the card's eye (+z) sees it on the right of the picture and the wall left of it on the left.
const LEFT_OF = { '+z': '-x', '-x': '-z', '-z': '+x', '+x': '+z' }
const NORMAL = { '+z': [0, 0, 1], '-z': [0, 0, -1], '+x': [1, 0, 0], '-x': [-1, 0, 0] }
const askew = Object.keys(LEFT_OF).filter((front) => {
  const { geometry, bounds } = buildingCard(new THREE.BoxGeometry(4, 3, 2).translate(0, 1.5, 0), front)
  const at = new THREE.BoxGeometry(4, 3, 2).getAttribute('normal'), to = geometry.getAttribute('normal')
  const turned = (wall) => { for (let i = 0; i < at.count; i++) if (NORMAL[wall].every((v, k) => v === at.array[i * 3 + k])) return [to.getX(i), to.getZ(i)]; throw new Error(wall) }
  const near = ([x, z], sx) => Math.abs(x - sx * Math.SQRT1_2) < 1e-6 && Math.abs(z - Math.SQRT1_2) < 1e-6
  return !near(turned(front), 1) || !near(turned(LEFT_OF[front]), -1) || Math.abs(bounds.halfX - 3 * Math.SQRT1_2) > 1e-6
})
check(askew.length === 0, `a building's far card shows its front wall on the right and its left wall on the left, each 45 degrees on${askew.length ? ': not with the front at ' + askew.join(', ') : ''}`)
const faceless = assets.filter((a) => a.kind === 'building' && a.set !== 'old ones' && a.view && !a.front).map((a) => a.id)
check(faceless.length === 0, `every meshed village building says which wall is its front${faceless.length ? ': ' + faceless.join(', ') : ''}`)

if (fails) { console.log(`check-assets: ${fails} failed`); process.exit(1) }
console.log('check-assets: all passed')
