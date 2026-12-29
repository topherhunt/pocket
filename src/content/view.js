// The content planning page (content-planning.html): the v19 viewer with the game's own content on its ground. Everything the viewer's URL takes works here; w= is the whole island unless given, trees=0 leaves all the content out, cover=0 the grass, ferns, bushes and pebbles, and air=plain gives the viewer's own thin haze for the thick one. Design: design/pocket/27-placing-content.md "Where to look at it".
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
import { CoverGround, decodeCover } from './cover-ground.js'
import { Cover } from './cover-view.js'
import { standsOf } from './cover.js'
import { treeSizes } from './tree-sizes.js'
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

let trees = null, boulders = null, cover = null, told = 0, planted = 0 // planted: how many packs' trees stand
setAir()

if (q.get('trees') !== '0') {
  guests.trees = true
  guests.skyline = 'skyline-content'
  line.textContent = 'trees: loading'
  const art = await loadTreeArt()
  const baked = async (name) => { const r = await fetch(`/world-v19/${name}`); if (!r.ok) fail(`no ${name} is baked (${r.status})`); return r.arrayBuffer() }
  const [placed, masks, relief] = await Promise.all([baked('content.bin').then(decodePlaced), baked('cover.bin').then(decodeCover), baked('relief.bin').then((b) => new Relief(new Int16Array(b), HALF))]), sizes = treeSizes(art.species)
  /** One of a pack's maps, its `image` as CoverGround reads it, between its texels as the ground shader does. Its squares are read back as they are asked for, BLOCK pixels a side, and HELD of them kept: a whole one is 25 MB. */
  const BLOCK = 64, HELD = 48, side = BLOCK + 1, desk = new OffscreenCanvas(side, side).getContext('2d', { willReadFrequently: true })
  const readerOf = (image, map) => {
    const blocks = new Map()
    return (x, z) => {
      const u = Math.min(map.w - 1, Math.max(0, (x - map.x0) / map.res)), v = Math.min(map.h - 1, Math.max(0, (z - map.z0) / map.res)), bi = Math.floor(u / BLOCK), bj = Math.floor(v / BLOCK), key = bj * 4096 + bi
      let px = blocks.get(key)
      if (!px) {
        desk.clearRect(0, 0, side, side)
        desk.drawImage(image, -bi * BLOCK, -bj * BLOCK)
        px = desk.getImageData(0, 0, side, side).data
        blocks.set(key, px)
        if (blocks.size > HELD) blocks.delete(blocks.keys().next().value)
      }
      const i = Math.floor(u) - bi * BLOCK, j = Math.floor(v) - bj * BLOCK, fu = Math.floor(u) < map.w - 1 ? u % 1 : 0, fv = Math.floor(v) < map.h - 1 ? v % 1 : 0, o = 4 * (j * side + i), r = 4 * side
      return [0, 1, 2].map((k) => ((px[o + k] * (1 - fu) + px[o + 4 + k] * fu) * (1 - fv) + (px[o + r + k] * (1 - fu) + px[o + r + 4 + k] * fu) * fv) / 255)
    }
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
    cover?.settle(new CoverGround(packs.map((k) => ({ index: k.index, land: k.land, mask: masks.get(k.name), floor: readerOf(k.floor, k.index.map), light: readerOf(k.light, k.index.map), owns: (x, z) => owns(k, x, z) }))), standsOf(own.flatMap((p) => p.trees), own.flatMap((p) => p.boulders), sizes))
  }
  guests.frame = (view) => {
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
      if (q.get('cover') !== '0') { cover = new Cover(renderer, art, cards); scene.add(cover.group) }
      for (const m of new Set([...trees.meshes.meshes, ...boulders.meshes.meshes, ...(cover?.group.children ?? [])].map((mesh) => mesh.material))) toned(m, view)
      scene.add(trees.group, boulders.group)
    }
    if (packs.length > planted && !view.loading) { planted = packs.length; plant(view) }
    trees.group.visible = boulders.group.visible = trees.photos.cards.group.visible = view.finished
    trees.update(camera.position)
    boulders.update(camera.position)
    if (cover) { cover.group.visible = view.finished; cover.update(camera) }
    if (now - told < 500) return
    told = now
    const n = trees.stats, b = boulders.stats
    line.textContent = `trees: ${n.trees} planted, ${n.meshes + n.cards + n.clumps} drawn: ${n.meshes} meshes, ${n.cards} cards, ${n.clumps} clump cards, ${n.culled} far cards left out; boulders: ${b.boulders} placed, ${b.meshes} meshes, ${b.cards} cards${cover ? `; ${Object.entries(cover.stats).map(([k, s]) => `${k}: ${s.meshes}${s.cards ? ` and ${s.cards} cards` : ''}`).join(', ')}` : ''}`
  }
}

await import('../v19/view.js')
window.__content = { get trees() { return trees }, get boulders() { return boulders }, get cover() { return cover }, get planted() { return planted } }
