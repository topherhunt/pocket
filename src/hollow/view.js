// The hollow's page (hollow.html): the v19 viewer on the hollow's own pack (scripts/hollow-bake.mjs), with the content planning page's trees, boulders and ground cover. Everything the viewer's URL takes works here; trees=0 leaves the foliage out, cover=0 the ground cover, shaft=0 the shaft of light, air=plain thins the haze. Design: design/pocket/35-hollow.md.
import THREE from '../three-instance.js'
import { setAurora } from '../content/aurora-air.js'
import { CoverLand } from '../content/cover-brief.js'
import { decodeCover } from '../content/cover-ground.js'
import { Cover } from '../content/cover-view.js'
import { standsOf } from '../content/cover.js'
import { decodePlaced, stampOf } from '../content/placed.js'
import { treeSizes } from '../content/tree-sizes.js'
import { sharedCardsFor } from '../game/world/card-pool.js'
import { Boulders } from '../game/world/boulders.js'
import { Trees, loadTreeArt, photographTrees } from '../game/world/trees.js'
import { setHeadEye } from '../head-eye.js'
import { setPropClock } from '../material.js'
import { guests } from '../v19/guests.js'
import { MOUTH, SUN } from './field.js'
import { BASE } from './land.js'
import shell from '../../v19.html?raw'

const REBAKE = 'node scripts/hollow-bake.mjs', { start } = await (await fetch('/hollow/index.json')).json(), CAM = `${start[0]},${(start[1] + 2.2).toFixed(1)},${start[2]},-10,42,20` // where one stands unless cam= says
const q = new URLSearchParams(location.search)
// The viewer looks for its pack, water and seabed under /world-v19/, by name.
for (const [name, value] of [['w', '../hollow'], ['bed', '../hollow/bed'], ['cam', CAM]]) if (name !== 'cam' || !q.has('cam')) q.set(name, value)
history.replaceState(null, '', `?${q}`)

/** Finishes a prop material as the viewer finishes its ground: its haze and its tone curve, as src/content/view.js does. */
function toned(material, { sky, glsl }) {
  const inner = material.onBeforeCompile, key = material.customProgramCacheKey.bind(material), end = '#include <colorspace_fragment>'
  material.onBeforeCompile = (shader, renderer) => {
    inner.call(material, shader, renderer)
    if (!shader.fragmentShader.includes(end)) throw new Error('hollow: the prop shader has no place for the haze')
    for (const name of ['uHaze', 'uAurora', 'uAuroraAir', 'uAuroraLand']) shader.uniforms[name] = sky[name]
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', `uniform vec3 uHaze;\n${glsl}\nvoid main() {`)
      .replace(end, 'gl_FragColor.rgb = finish( gl_FragColor.rgb, cameraPosition - vViewPosition * mat3( viewMatrix ), cameraPosition, uHaze, 1.0 / gl_FragCoord.w );')
  }
  material.customProgramCacheKey = () => `${key()}-toned`
}

const page = new DOMParser().parseFromString(shell, 'text/html'), line = document.createElement('div')
for (const script of page.querySelectorAll('script')) script.remove()
document.head.append(...page.querySelectorAll('style'))
document.body.replaceChildren(...page.body.childNodes)
line.className = 'qa-content'
document.querySelector('.qa-canyon').before(line)
const airBar = document.createElement('div'), airButton = document.createElement('button')
let aurora = q.get('air') !== 'plain', air = null, trees = null, boulders = null, cover = null, planted = false, told = 0
function setAir() {
  if (air) setAurora(air, aurora)
  const now = new URLSearchParams(location.search)
  if (aurora) now.delete('air'); else now.set('air', 'plain')
  history.replaceState(null, '', `?${now}`)
  airButton.textContent = aurora ? 'thick' : 'thin'
}
airBar.className = 'qa-air'; airBar.textContent = 'haze: '; airButton.type = 'button'
airButton.addEventListener('click', () => { aurora = !aurora; setAir() })
airBar.append(airButton)
line.after(airBar)
setAir()

guests.trees = true // the viewer's own stand-ins stay out
guests.skyline = '../hollow/skyline'
const foliage = q.get('trees') !== '0', baked = async (name) => { const r = await fetch(`/hollow/${name}`); if (!r.ok) throw new Error(`hollow: no ${name}. Run: ${REBAKE}`); return r.arrayBuffer() }
const [art, placed, masks] = foliage ? await Promise.all([loadTreeArt(), baked('content.bin').then(decodePlaced), baked('cover.bin').then(decodeCover)]) : []

/** Cuts squares out of a map of the pack, its `image`, for CoverLand. */
const desk = new OffscreenCanvas(96, 96).getContext('2d', { willReadFrequently: true })
const cutter = (image, { x0, z0, w, h, res }) => (x, z, side) => {
  const a = Math.min(w - 1, Math.max(0, Math.floor((x - x0) / res))), b = Math.min(h - 1, Math.max(0, Math.floor((z - z0) / res))), cw = Math.min(w - a, Math.ceil(side / res) + 2), ch = Math.min(h - b, Math.ceil(side / res) + 2)
  desk.clearRect(0, 0, cw, ch)
  desk.drawImage(image, a, b, cw, ch, 0, 0, cw, ch)
  return { data: desk.getImageData(0, 0, cw, ch).data, w: cw, h: ch, x0: x0 + a * res, z0: z0 + b * res, res }
}
function plant({ packs: [p] }) {
  const own = placed.get('hollow'), mask = masks.get('hollow')
  if (own.stamp !== stampOf(p.index) || mask.stamp !== own.stamp) throw new Error(`hollow: the foliage was baked on other ground. Run: ${REBAKE}`)
  trees.plant(own.trees)
  boulders.place(own.boulders)
  // Cover grows on the highest ground over a place, which here must not be the roof: it is given the tiles' floors alone.
  cover?.settle(new CoverLand([{ index: p.index, land: floorsOf(p), mask, floor: cutter(p.floor, p.index.map), light: cutter(p.light, p.index.map), owns: () => true }], standsOf(own.trees, own.boulders, treeSizes(art.species)), null))
}
/** A copy of the pack's land whose triangles off the floor are folded to nothing. */
function floorsOf({ index, land }) {
  const out = land.slice(0)
  for (const t of index.tiles) {
    const floor = new Uint8Array(out, t.at + t.nv * 16, t.nv * 4), ix = new Uint16Array(out, t.at + t.nv * 20, t.ni)
    for (let i = 0; i < t.ni; i += 3) if (![0, 1, 2].every((k) => floor[ix[i + k] * 4 + 3])) ix[i + 1] = ix[i + 2] = ix[i]
  }
  return out
}

/** The light that falls through the opening: a faint tube along the sun's rays from the opening to the floor, brightest where one looks through the most of it. */
function shaft() {
  const from = BASE + 72, down = 74, tube = new THREE.CylinderGeometry(MOUTH.r * 0.9, MOUTH.r * 0.9, 1, 40, 1, true), p = tube.attributes.position
  for (let i = 0; i < p.count; i++) { const t = 0.5 - p.getY(i), y = from - t * down; p.setXYZ(i, p.getX(i) + MOUTH.x - (SUN[0] / SUN[1]) * t * down, y, p.getZ(i) + MOUTH.z - (SUN[2] / SUN[1]) * t * down) }
  return new THREE.Mesh(tube, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec3 vN, vP; varying float vT; void main() { vN = normal; vP = position; vT = uv.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying vec3 vN, vP; varying float vT; void main() { float d = abs(dot(normalize(vN), normalize(cameraPosition - vP))); gl_FragColor = vec4(vec3(1.0, 0.95, 0.8) * 0.085 * d * d * smoothstep(0.0, 0.25, vT) * smoothstep(1.0, 0.8, vT), 1.0); }',
  }))
}

guests.frame = (view) => {
  const { renderer, scene, camera, packs, sky } = view, now = performance.now()
  if (!air) { air = sky; setAir(); scene.children.find((o) => o.material?.name === 'water-sea').visible = false; sky.uSun.value.fromArray(SUN); if (q.get('shaft') !== '0') scene.add(shaft()) }
  if (!foliage) return
  setHeadEye(camera.position.x, camera.position.y, camera.position.z)
  setPropClock(now / 1000)
  if (!trees) {
    // The sun and sky of the viewer's ground shader, times PI because three's diffuse divides by it; half the sun, for most of what grows here stands in shade.
    const sun = new THREE.DirectionalLight(new THREE.Color(1, 0.9, 0.72), 0.75 * Math.PI), hemi = new THREE.HemisphereLight(new THREE.Color(0.5, 0.64, 0.9), new THREE.Color(0.3, 0.36, 0.5), 0.6 * Math.PI)
    sun.position.copy(sky.uSun.value)
    scene.add(sun, hemi)
    const cards = sharedCardsFor(scene, 2048)
    toned(cards.material, view)
    trees = new Trees(art, photographTrees(renderer, art, cards), 2000, { near: 1000 })
    boulders = new Boulders(renderer, art.atlas, cards, 500)
    if (q.get('cover') !== '0') { cover = new Cover(renderer, art, cards); scene.add(cover.group) }
    for (const m of new Set([...trees.meshes.meshes, ...boulders.meshes.meshes, ...(cover?.group.children ?? [])].map((mesh) => mesh.material))) toned(m, view)
    scene.add(trees.group, boulders.group)
  }
  if (!planted && packs.length && !view.loading) { planted = true; plant(view) }
  trees.group.visible = boulders.group.visible = trees.photos.cards.group.visible = view.finished
  trees.update(camera.position)
  boulders.update(camera.position)
  if (cover) { cover.group.visible = view.finished; cover.update(camera) }
  if (now - told < 500) return
  told = now
  line.textContent = `trees: ${trees.stats.trees} planted; boulders: ${boulders.stats.boulders}`
}

await import('../v19/view.js')
