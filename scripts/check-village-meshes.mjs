// How a village's merged meshes come and go as she walks (src/content/villages.js, village-props.js, still-mesh.js): sent to the GPU while she is still far off, shown and hidden all together at its edge, and never touched while she is inside.
//
//   node scripts/check-village-meshes.mjs
import THREE from '../src/three-instance.js'
import { VillageProps } from '../src/content/village-props.js'
import { Villages } from '../src/content/villages.js'
import { setPropClock } from '../src/material.js'
import { SharedCards } from '../src/v2/render/shared-cards.js'

let failures = 0
const check = (ok, label, detail = '') => { if (!ok) failures++; console.log(`${ok ? '  ok  ' : '  FAIL '} ${label}${detail ? `   ${detail}` : ''}`) }
const box = () => { const g = new THREE.BoxGeometry(4, 4, 4).translate(0, 2, 0); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(72).fill(1), 3)); g.computeBoundingBox(); return g }
const material = new THREE.MeshBasicMaterial(), cards = new SharedCards(64)
const sheet = { glows: false, materials: [material, material], glow: [] }
const crate = { geometry: box(), sheet, layer: 0, foliage: false, tint: new THREE.Color(1, 1, 1), size: 8, glow: null, card: 'spun', picture: 0, hx: 2, hz: 2, tall: 4 }
const house = (x) => ({ id: 'house', x, y: 0, z: 0, hx: 2, hz: 2, yaw: 0, height: 4, low: 0, mirrored: false })
const town = { id: 'town', biome: 'forest', x: 0, z: 0, buildings: [house(-40), house(0), house(40)], props: [{ id: 'crate', x: -30, z: 8, yaw: 0 }, { id: 'crate', x: 30, z: 8, yaw: 0 }] }
const biomes = new Map([['forest', { kinds: new Map([['house', { geometry: box(), layer: 0, tall: 4, slot: 0 }]]), material, footing: { layer: 1, tint: [1, 1, 1] }, stilts: false }]])
const props = new VillageProps(cards, [town], new Map([['crate', crate]]), [sheet], () => 0)
const villages = new Villages(cards, [town], biomes, props, { group: new THREE.Group(), update() {} }), t = villages.towns[0], reach = t.reach

let now = 0
const head = new THREE.Vector3(), merged = () => [...villages.houses.children, ...props.group.children], shown = () => merged().filter((m) => m.visible && m.geometry.drawRange.count === Infinity)
const upload = (m) => [m.geometry.index, ...Object.values(m.geometry.attributes)].map((a) => a.version).join()
/** A tenth of a second with her at x: the update, then the renderer drawing what is visible. */
const step = (x) => { now += 100; setPropClock(now / 1000); villages.update(head.set(x, 1.6, 0), now); for (const m of merged()) if (m.visible) m.onAfterRender() }
const stay = (x, n = 40) => { for (let i = 0; i < n; i++) step(x) }

stay(reach + 350)
check(merged().length === 0 && villages.rung.held.size === 3, 'far off a village is cards and no mesh is made')
stay(reach + 200)
check(merged().length === 2 && !t.building && merged().every((m) => !m.visible) && villages.rung.held.size === 3, 'its meshes are sent and hidden while it still shows as cards', `${merged().length} meshes`)
const before = merged().map(upload), counts = new Set()
for (let x = reach + 70; x >= -reach - 50; x--) { step(x); counts.add(shown().length) }
check([...counts].join() === '0,2', 'its houses and props are all shown in one step, and stay shown right through it', `meshes shown: ${[...counts].join(', then ')}`)
check(merged().map(upload).join('|') === before.join('|') && merged().every((m) => m.geometry.index.updateRanges.length === 0), 'and nothing of them is written again on the way')
stay(-10)
check(villages.rung.held.size === 0 && villages.stats.meshes === 3 && props.stats.meshes === 2, 'no card stands in for a house or prop while she is inside')
step(reach + 62)
check(shown().length === 2, 'they stay a little further out than they came')
step(reach + 70)
check(shown().length === 2 && villages.rung.held.size === 3, 'and until the cards have dissolved in')
stay(reach + 70)
check(shown().length === 0, 'then they hide')
stay(reach + 450)
check(merged().length === 0, 'and well past it they are let go')
console.log(failures ? `\n${failures} failed` : '\nall passed')
process.exit(failures ? 1 : 0)
