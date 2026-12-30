// The content planning page (content-planning.html): the v19 viewer with the game's own content on its ground. Everything the viewer's URL takes works here; w= is the whole island unless given, survey= colours the floors by the land survey (survey.js VIEWS) and leaves the plants and boulders out meanwhile, villages=0 leaves the villages out, roads=0 the roads (their cyan lines show with the paths), markers=1 marks them from afar, trees=0 leaves all the content out, cover=0 the grass, ferns, bushes and pebbles, and air=plain gives the viewer's own thin haze for the thick one. Design: design/pocket/27-placing-content.md "Where to look at it".
import THREE from '../three-instance.js'
import { sharedCardsFor } from '../game/world/card-pool.js'
import { Boulders } from '../game/world/boulders.js'
import { Relief } from '../game/world/far-cull.js'
import { Trees, loadTreeArt, photographTrees } from '../game/world/trees.js'
import { setHeadEye } from '../head-eye.js'
import { setPropClock } from '../material.js'
import { guests } from '../v19/guests.js'
import { HALF } from '../v19/world.js'
import { setAurora } from './aurora-air.js'
import { CoverLand } from './cover-brief.js'
import { CoverGround, decodeCover } from './cover-ground.js'
import { Cover } from './cover-view.js'
import { standsOf } from './cover.js'
import { PATH_HALF, RoadLines } from './road-lines.js'
import { decodeRoadGround } from './road-ground.js'
import { Crossings } from './crossings.js'
import { SurveyView } from './survey-view.js'
import { treeSizes } from './tree-sizes.js'
import { Villages } from './villages.js'
import { REBAKE, decodePlaced, stampOf } from './placed.js'
import shell from '../../v19.html?raw'

const MAX = 40000, STONES = 6000 // trees and boulders; the whole island is planted at once
const NEAR = 1000, CARDS = 16384 // meshes of one species, and far cards, drawn at once

const q = new URLSearchParams(location.search)
if (!q.has('w')) { q.set('w', 'all'); history.replaceState(null, '', `?${q}`) }

/** Finishes a prop material as the viewer finishes its ground: its haze and its tone curve, on top of whatever else patches it. */
function toned(material, { sky, glsl }) {
  const inner = material.onBeforeCompile, key = material.customProgramCacheKey.bind(material), end = '#include <colorspace_fragment>'
  material.onBeforeCompile = (shader, renderer) => {
    inner.call(material, shader, renderer)
    if (!shader.fragmentShader.includes(end)) throw new Error('content: the prop shader has no place for the haze')
    for (const name of ['uHaze', 'uAurora', 'uAuroraAir', 'uAuroraLand']) shader.uniforms[name] = sky[name]
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', `uniform vec3 uHaze;\n${glsl}\nvoid main() {`)
      .replace(end, 'gl_FragColor.rgb = finish( gl_FragColor.rgb, cameraPosition - vViewPosition * mat3( viewMatrix ), cameraPosition, uHaze, 1.0 / gl_FragCoord.w );') // finish() gives display colour, so nothing is left to convert
  }
  material.customProgramCacheKey = () => `${key()}-toned`
}

// view.js looks its page's parts up by name, so they are v19.html's own, with a line for the content.
const page = new DOMParser().parseFromString(shell, 'text/html'), line = document.createElement('div')
for (const script of page.querySelectorAll('script')) script.remove()
document.head.append(...page.querySelectorAll('style'))
document.body.replaceChildren(...page.body.childNodes)
line.className = 'qa-content'
document.querySelector('.qa-canyon').before(line)
const fail = (why) => { line.textContent = `${why}. Run: ${REBAKE}`; told = Infinity; throw new Error(`content: ${line.textContent}`) }
// The haze: the button, or air= in the URL.
const airBar = document.createElement('div'), airButton = document.createElement('button')
let aurora = q.get('air') !== 'plain', air = null // air: the viewer's uniforms, once it draws
function setAir() {
  if (air) setAurora(air, aurora)
  if (trees) trees.culling = aurora
  const now = new URLSearchParams(location.search)
  if (aurora) now.delete('air'); else now.set('air', 'plain')
  history.replaceState(null, '', `?${now}`)
  airButton.textContent = aurora ? 'thick' : 'thin'
}
airBar.className = 'qa-air'; airBar.textContent = 'haze: '; airButton.type = 'button'
airButton.addEventListener('click', () => { aurora = !aurora; setAir() })
airBar.append(airButton)
line.after(airBar)
const survey = new SurveyView(airBar)
guests.parts = () => [['trees', trees?.group], ['boulders', boulders?.group], ['grass and cover', cover?.group], ['houses', villages?.houses], ['props', villages?.props.group], ['signposts', villages?.posts.group], ['bridges and ladders', crossings?.group], ['far cards', trees?.photos.cards.group]].filter(([, o]) => o)
guests.sees = (point) => survey.sees(point)
let surveyed = false
guests.frame = (view) => { if (!surveyed && !view.loading) { surveyed = true; survey.start(view) } }

let trees = null, boulders = null, cover = null, villages = null, crossings = null, roads = null, told = 0, planted = 0 // planted: how many packs' trees stand
setAir()

if (q.get('trees') !== '0') {
  guests.trees = guests.crossings = true
  guests.skyline = 'skyline-content'
  line.textContent = 'trees: loading'
  const art = await loadTreeArt()
  const baked = async (name) => { const r = await fetch(`/world-v19/${name}`); if (!r.ok) fail(`no ${name} is baked (${r.status})`); return r.arrayBuffer() }
  const [placed, masks, relief, paved, towns, laid] = await Promise.all([baked('content.bin').then(decodePlaced), baked('cover.bin').then(decodeCover), baked('relief.bin').then((b) => new Relief(new Int16Array(b), HALF)), baked('road-ground.bin').then(decodeRoadGround), ...['towns.json', 'roads.json'].map((n) => baked(n).then((b) => JSON.parse(new TextDecoder().decode(b))))]), sizes = treeSizes(art.species)
  const lines = q.get('roads') === '0' ? null : new RoadLines({ roads: [...laid.roads, ...towns.towns.flatMap((t) => t.paths.map((p) => ({ ...p, half: PATH_HALF })))], plazas: laid.plazas })
  if (lines) {
    const segments = laid.roads.flatMap(({ pts }) => pts.flatMap((v, i) => (i < 3 ? [] : i % 3 ? [] : [pts[i - 3], pts[i - 2] + 0.6, pts[i - 1], v, pts[i + 1] + 0.6, pts[i + 2]])))
    roads = { km: laid.roads.reduce((s, r) => s + r.long, 0) / 1000, signs: laid.signs.length }
    guests.roads = { lines: segments, tile: (t) => paved.tiles.get(t.pack.name)?.get(t.at)?.lay(t, t.land) ?? null }
  }
  /** Cuts squares out of one of a pack's maps, its `image`, for CoverLand. */
  const desk = new OffscreenCanvas(96, 96).getContext('2d', { willReadFrequently: true })
  const cutter = (image, { x0, z0, w, h, res }) => (x, z, side) => {
    const a = Math.min(w - 1, Math.max(0, Math.floor((x - x0) / res))), b = Math.min(h - 1, Math.max(0, Math.floor((z - z0) / res))), cw = Math.min(w - a, Math.ceil(side / res) + 2), ch = Math.min(h - b, Math.ceil(side / res) + 2)
    desk.clearRect(0, 0, cw, ch)
    desk.drawImage(image, a, b, cw, ch, 0, 0, cw, ch)
    return { data: desk.getImageData(0, 0, cw, ch).data, w: cw, h: ch, x0: x0 + a * res, z0: z0 + b * res, res }
  }
  /** Plants what the bake holds for `packs`, the ones loaded. */
  const plant = ({ packs, owns }) => {
    const own = packs.map(({ name, index }) => {
      const p = placed.get(name)
      if (p?.stamp !== stampOf(index) || masks.get(name)?.stamp !== p.stamp) fail(`the trees, boulders and ground cover were not baked on ${name} as it is now`)
      return p
    })
    trees.plant(own.flatMap((p) => p.trees))
    boulders.place(own.flatMap((p) => p.boulders))
    cover?.settle(new CoverLand(packs.map((k) => ({ index: k.index, land: k.land, mask: masks.get(k.name), floor: cutter(k.floor, k.index.map), light: cutter(k.light, k.index.map), owns: (x, z) => owns(k, x, z) })), standsOf(own.flatMap((p) => p.trees), own.flatMap((p) => p.boulders), sizes), lines))
  }
  /** Stands the villages, on the ground of `packs`, once every pack is loaded. */
  const settle = async ({ packs, owns, scene, renderer, sky, glsl }) => {
    if (packs.some((k) => towns.stamps[k.name] !== stampOf(k.index))) fail('the villages were not laid out on the ground as it is now')
    if (packs.some((k) => laid.stamps[k.name] !== stampOf(k.index))) fail('the roads were not laid on the ground as it is now')
    if (packs.some((k) => paved.stamps[k.name] !== stampOf(k.index))) fail('the ground under the roads was not baked on the ground as it is now')
    const ground = new CoverGround(packs.map((k) => ({ index: k.index, land: k.land, owns: (x, z) => owns(k, x, z) }))), out = []
    const surface = (x, z) => { const pack = ground.packs.find((p) => p.owns(x, z)); if (!pack || !ground.surface(pack, x, z, out)) throw new Error(`content: a village's prop at ${x}, ${z} has no ground`); return out[0] }
    const made = await Villages.create({ scene, renderer, cards: sharedCardsFor(scene), towns: towns.towns, signs: roads ? laid.signs : [], surface })
    for (const m of made.materials) toned(m, { sky, glsl })
    scene.add(made.group)
    villages = made
  }
  const surveying = guests.frame
  guests.frame = (view) => {
    surveying(view)
    const { renderer, scene, camera, packs, sky } = view, now = performance.now()
    setHeadEye(camera.position.x, camera.position.y, camera.position.z)
    setPropClock(now / 1000)
    if (!air) { air = sky; setAir() }
    if (!trees) {
      // The sun and sky of the viewer's ground shader (src/v19/view.js), times PI because three's diffuse divides by it.
      const sun = new THREE.DirectionalLight(new THREE.Color(1, 0.9, 0.72), 1.5 * Math.PI), hemi = new THREE.HemisphereLight(new THREE.Color(0.5, 0.64, 0.9), new THREE.Color(0.3, 0.36, 0.5), 0.6 * Math.PI)
      sun.position.copy(sky.uSun.value)
      scene.add(sun, hemi)
      const cards = sharedCardsFor(scene, CARDS)
      toned(cards.material, view)
      trees = new Trees(art, photographTrees(renderer, art, cards), MAX, { near: NEAR, relief })
      trees.culling = aurora
      boulders = new Boulders(renderer, art.atlas, cards, STONES)
      crossings = new Crossings(renderer, cards, view.wood)
      if (q.get('cover') !== '0') { cover = new Cover(renderer, art, cards); scene.add(cover.group) }
      for (const m of new Set([...trees.meshes.meshes, ...boulders.meshes.meshes, ...(cover?.group.children ?? [])].map((mesh) => mesh.material))) toned(m, view)
      scene.add(trees.group, boulders.group, crossings.group)
    }
    if (packs.length > planted && !view.loading) { planted = packs.length; plant(view); crossings.place(view); if (q.get('villages') !== '0' && planted === placed.size) settle(view).catch((e) => fail(e.message)) }
    trees.group.visible = boulders.group.visible = crossings.group.visible = trees.photos.cards.group.visible = view.finished && !survey.on
    trees.update(camera.position)
    boulders.update(camera.position)
    crossings.update(camera.position, now)
    if (villages) { villages.visible = view.finished && !survey.on; villages.update(camera.position, now) }
    if (cover) { cover.group.visible = view.finished && !survey.on; cover.update(camera) }
    if (now - told < 500) return
    told = now
    const n = trees.stats, b = boulders.stats
    line.textContent = `trees: ${n.trees} planted, ${n.meshes + n.cards + n.clumps} drawn: ${n.meshes} meshes, ${n.cards} cards, ${n.clumps} clump cards, ${n.culled} far cards left out; boulders: ${b.boulders} placed, ${b.meshes} meshes, ${b.cards} cards${cover ? `; ${Object.entries(cover.stats).map(([k, s]) => `${k}: ${s.meshes}${s.cards ? ` and ${s.cards} cards` : ''}`).join(', ')}` : ''}${villages ? `; villages: ${villages.stats.villages}, ${villages.stats.houses} houses` : ''}${roads ? `; roads: ${roads.km.toFixed(1)} km, ${roads.signs} signposts` : ''}`
  }
}

await import('../v19/view.js')
window.__content = { survey, get trees() { return trees }, get boulders() { return boulders }, get cover() { return cover }, get villages() { return villages }, get crossings() { return crossings }, get roads() { return roads }, get planted() { return planted } }
