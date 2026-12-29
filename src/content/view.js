// The content planning page (content-planning.html): the v19 viewer with the game's own content on its ground. Everything the viewer's URL takes works here; w= is the whole island unless given, and trees=0 leaves the trees and boulders out. Design: design/pocket/27-placing-content.md "Where to look at it".
import THREE from '../three-instance.js'
import { sharedCardsFor } from '../game/world/card-pool.js'
import { Boulders } from '../game/world/boulders.js'
import { Trees, loadTreeArt, photographTrees } from '../game/world/trees.js'
import { setHeadEye } from '../head-eye.js'
import { setPropClock } from '../material.js'
import { guests } from '../v19/guests.js'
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
    shader.uniforms.uHaze = sky.uHaze
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', `uniform vec3 uHaze;\n${glsl}\nvoid main() {`)
      .replace(end, 'gl_FragColor.rgb = tone( haze( gl_FragColor.rgb, cameraPosition - vViewPosition * mat3( viewMatrix ), cameraPosition, uHaze ) );') // tone() gives display colour, so nothing is left to convert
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
let trees = null, boulders = null, told = 0, planted = 0 // planted: how many packs' trees stand

if (q.get('trees') !== '0') {
  guests.trees = true
  line.textContent = 'trees: loading'
  const art = await loadTreeArt()
  const r = await fetch('/world-v19/content.bin')
  if (!r.ok) fail(`no baked trees and boulders (${r.status})`)
  const placed = decodePlaced(await r.arrayBuffer())
  /** Plants what the bake holds for `packs`, the ones loaded. */
  const plant = (packs) => {
    const own = packs.map(({ name, index }) => {
      const p = placed.get(name)
      if (p?.stamp !== stampOf(index)) fail(`the trees and boulders were not baked on ${name} as it is now`)
      return p
    })
    trees.plant(own.flatMap((p) => p.trees))
    boulders.place(own.flatMap((p) => p.boulders))
  }
  guests.frame = (view) => {
    const { renderer, scene, camera, packs, sky } = view, now = performance.now()
    setHeadEye(camera.position.x, camera.position.y, camera.position.z)
    setPropClock(now / 1000)
    if (!trees) {
      // The sun and sky of the viewer's ground shader (src/v19/view.js), times PI because three's diffuse divides by it.
      const sun = new THREE.DirectionalLight(new THREE.Color(1, 0.9, 0.72), 1.5 * Math.PI), hemi = new THREE.HemisphereLight(new THREE.Color(0.5, 0.64, 0.9), new THREE.Color(0.3, 0.36, 0.5), 0.6 * Math.PI)
      sun.position.copy(sky.uSun.value)
      scene.add(sun, hemi)
      const cards = sharedCardsFor(scene, CARDS)
      toned(cards.material, view)
      trees = new Trees(art, photographTrees(renderer, art, cards), MAX, { near: NEAR })
      boulders = new Boulders(renderer, art.atlas, cards, STONES)
      for (const m of new Set([...trees.meshes.meshes, ...boulders.meshes.meshes].map((mesh) => mesh.material))) toned(m, view)
      scene.add(trees.group, boulders.group)
    }
    if (packs.length > planted && !view.loading) { planted = packs.length; plant(packs) }
    trees.group.visible = boulders.group.visible = trees.photos.cards.group.visible = view.finished
    trees.update(camera.position)
    boulders.update(camera.position)
    if (now - told < 500) return
    told = now
    const n = trees.stats, b = boulders.stats
    line.textContent = `trees: ${n.trees} planted, ${n.meshes + n.cards + n.clumps} drawn: ${n.meshes} meshes, ${n.cards} cards, ${n.clumps} clump cards; boulders: ${b.boulders} placed, ${b.meshes} meshes, ${b.cards} cards`
  }
}

await import('../v19/view.js')
window.__content = { get trees() { return trees }, get boulders() { return boulders }, get planted() { return planted } }
