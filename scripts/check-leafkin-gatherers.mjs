// Node-side gate for the Leafkin glades' mushroom gatherers and the marking of a glade's entrance (render/leafkin.js GLADE, glade-marks.js, PocketHost.markGlade; design/pocket/peoples/leafkin.md Glades).
//
//   node scripts/check-leafkin-gatherers.mjs
//
// On the leafkin gate's flat stand-in ground, three boulders each with a glade at its face: the gatherer is in at the chapter's start, out by day within its disc, trailed at a respectful distance it turns home and slips in where she can see, shy of a closer foot it freezes and dashes but never vanishes, and by night it stays in. Two instances on different frame times agree to the bit. Then the marking: who may mark where, and the marks round-tripping a save and listing in the Quests tab.

import * as THREE from 'three'
import { readFileSync } from 'node:fs'
import { Leafkin, GLADE, ROAM_M, PUPPETS } from '../src/v2/render/leafkin.js'
import { BLOCKED, CELL, OPEN } from '../src/v2/render/leafkin-ground.js'
import { MOUTH_SINK_M, MOUTH_STEP_M } from '../src/v2/render/entrances.js'
import { chapterOf, TICK_HZ, tickOf } from '../src/sim/score.js'
import { CRITTER_GLB } from '../src/v2/render/critters.js'
import { readGlb } from '../tools/creatures/apply-rig-edit.mjs'
import { setPuppetMode } from '../src/v2/render/baked-puppet.js'
import { markable, MARK } from '../src/v2/glade-marks.js'
import { SEED } from '../src/v2/config.js'
import { Heightmap } from '../src/v2/height/heightmap.js'
import { V2Height } from '../src/v2/height/field.js'
import { RELIEF_SHIPPED } from '../src/v2/height/relief.js'
import { Layers } from '../src/v2/layers/layers.js'
import { planTownsAndRoads } from '../src/v2/layers/world-plan.js'
import { TalkWorld } from '../src/v2/talk/world.js'
import { PocketHost } from '../src/v2/talk/pocket-host.js'

setPuppetMode('skinned')

let failures = 0
const check = (ok, label, detail = '') => {
  if (!ok) failures++
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${label}${detail ? `   ${detail}` : ''}`)
}
const fmt = (v) => v.toFixed(1)

// --- a stand-in world: a flat field and the shipped leafkin's numbers on a slab skeleton ----------
const { json } = readGlb(new URL(`../public/${CRITTER_GLB.leafkin}`, import.meta.url))
const biped = json.scenes[json.scene ?? 0].extras.biped
function makeAsset() {
  const root = new THREE.Bone()
  root.name = 'tripo::Root'
  const spine = new THREE.Bone()
  spine.name = 'Spine'
  spine.position.set(0, 0.5, 0)
  root.add(spine)
  const bones = [root, spine]
  const legs = []
  for (const [side, sz] of [['L', 1], ['R', -1]]) {
    const hip = new THREE.Bone()
    hip.name = `Hip${side}`
    hip.position.set(0, biped.height * 0.55, sz * biped.width * 0.3)
    const knee = new THREE.Bone()
    knee.name = `Knee${side}`
    knee.position.set(biped.height * 0.1, -biped.height * 0.27, 0)
    const foot = new THREE.Bone()
    foot.name = `Foot${side}`
    foot.position.set(-biped.height * 0.1, -biped.height * 0.26, 0)
    root.add(hip)
    hip.add(knee)
    knee.add(foot)
    bones.push(hip, knee, foot)
    legs.push({ id: side, chain: [hip.name, knee.name, foot.name] })
  }
  root.updateMatrixWorld(true)
  const skeleton = new THREE.Skeleton(bones, bones.map((b) => b.matrixWorld.clone().invert()))
  const tiers = Array.from({ length: 4 }, (_, k) => {
    const g = new THREE.BoxGeometry(biped.span, biped.height, biped.width, 4 - k, 1, 1).translate(0, biped.height / 2, 0)
    const n = g.getAttribute('position').count
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(n * 2), 2))
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Uint16Array(n * 4), 4))
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(new Float32Array(n * 4).map((_, i) => (i % 4 === 0 ? 1 : 0)), 4))
    return g
  })
  const clips = json.animations.map((a) => {
    const dur = Math.max(...a.samplers.map((s) => json.accessors[s.input].max[0]))
    return new THREE.AnimationClip(a.name, dur, [new THREE.QuaternionKeyframeTrack('Spine.quaternion', [0, dur], [0, 0, 0, 1, 0, 0, 0, 1])])
  })
  return { root, skeleton, tiers, clips, map: null, extras: biped, ...biped, legs }
}

const GROUND = 40
const flat = { cell: () => OPEN, capsNear: (x, z, r, out) => out }
const walk = { heightAt: () => GROUND }
const GLADES = [
  { id: 'leafkin:-2251,-571', x: -2251, z: -571 },
  { id: 'leafkin:-2154,920', x: -2154, z: 920 },
  { id: 'leafkin:-768,420', x: -768, z: 420 },
]
/** An Entrances site at the glade's centre: the boulder's arch on it, the mouth point a step in front, facing +x. */
const mouthAt = (g) => ({ key: g.id, x: g.x + MOUTH_STEP_M + MOUTH_SINK_M, y: GROUND, z: g.z, nx: 1, nz: 0, r: 8, ax: g.x, ay: GROUND - 0.05, az: g.z, holeX: g.x - 1, holeZ: g.z, state: {}, flank: [], flankReach: 0 })
const entrancesOf = (...list) => ({ list, sites(into) { into.push(...this.list); return into } })
const NOON = () => 12
const make = (hourAt = NOON, glades = GLADES) => new Leafkin(new THREE.Scene(), { ground: flat, walk, entrances: entrancesOf(...glades.map(mouthAt)), asset: makeAsset(), glades, hourAt })
const head = (feet) => ({ x: feet.x, y: feet.y + 1.6, z: feet.z })
const at = (x, z) => ({ x, y: GROUND, z })
const gatherer = (w, g) => w.byKey.get(g.id)
const same = (a, b) => a.tick === b.tick && a.x === b.x && a.z === b.z && a.heading === b.heading && a.state === b.state && a.clip === b.clip

// Her feet at the glade's centre, as it faces, stepped through one chapter's first second; the time reached.
function arrive(w, g, feet) {
  let t = chapterOf(100000, g.id).start
  for (let i = 0; i < 30 * 60; i++) {
    w.update(feet, head(feet), (t += 1 / 60), 1 / 60)
    if (gatherer(w, g)?.tick === tickOf(t)) break
  }
  return t
}

// --- the gatherers ---------------------------------------------------------------------
console.log('\nthe gatherers')
for (const g of GLADES) {
  const w = make()
  const feet = at(g.x + 60, g.z)
  let t = arrive(w, g, feet)
  const c = gatherer(w, g)
  check(c && c.glade === g.id && c.state === 'inside' && Math.hypot(c.x - g.x, c.z - g.z) < 1, `${g.id}: a gatherer is in its boulder at the chapter's start`, c && `${c.state}`)
  let out = null, far = 0
  for (let i = 0; i < 70 * 60 && out === null; i++) {
    t += 1 / 60
    w.update(feet, head(feet), t, 1 / 60)
    if (c.state === 'roam') out = t
  }
  check(out !== null, `${g.id}: it comes out by day within ${GLADE.firstS[1]} s`)
  for (let i = 0; i < 60 * 60; i++) {
    t += 1 / 60
    w.update(feet, head(feet), t, 1 / 60)
    far = Math.max(far, Math.hypot(c.x - g.x, c.z - g.z))
  }
  check(far > 3 && far <= GLADE.roamM + 6, `${g.id}: it forages the glade's own disc, never past ${GLADE.roamM} m of it`, `${fmt(far)} m out`)
  check(w.puppets.length === PUPPETS, `${g.id}: it draws through the ${PUPPETS} leafkin puppets, no new ones`)
  w.dispose()
}

// --- trailed home --------------------------------------------------------------------
console.log('\ntrailed home')
{
  const g = GLADES[0]
  const w = make()
  let t = arrive(w, g, at(g.x + 60, g.z))
  const c = gatherer(w, g)
  let closest = Infinity, went = null, shy = 0
  let her = at(g.x + 60, g.z)
  for (let i = 0; i < 700 * 60 && went === null; i++) {
    // She keeps 10 m behind it, on the side it is walking from (toward the mouth's far side when it is out).
    const away = Math.atan2(c.z - g.z, c.x - g.x)
    her = c.state === 'inside' ? at(g.x + 30, g.z + 30) : at(c.x + Math.cos(away) * 10, c.z + Math.sin(away) * 10)
    t += 1 / 60
    w.update(her, head(her), t, 1 / 60)
    if (c.state === 'shy') shy++
    if (c.state !== 'inside') closest = Math.min(closest, Math.hypot(c.x - her.x, c.z - her.z))
    if (c.state === 'inside' && t > chapterOf(100000, g.id).start + GLADE.firstS[1] + 5) went = t
  }
  check(went !== null && w.witnessed.has(g.id), 'trailed from afar, the gatherer turns home and goes in where she can see: the glade is witnessed', went && `${fmt(went - chapterOf(100000, g.id).start)} s into the chapter`)
  check(shy === 0 && closest >= GLADE.shyM, `following at 10 m never startles it`, `closest ${fmt(closest)} m, ${shy} ticks shy`)
  const n = make()
  const f2 = at(g.x + 60, g.z)
  let t2 = arrive(n, g, f2)
  const c2 = gatherer(n, g)
  let seen = false
  for (let i = 0; i < 400 * 60; i++) { t2 += 1 / 60; n.update(f2, head(f2), t2, 1 / 60); if (c2.state === 'home' || c2.state === 'flee') seen = true }
  check(seen, 'it turned for home by the end of its foraging, even with her out of sight (the turn is the chapter\'s, not hers)')
  check(!n.witnessed.has(g.id) || Math.hypot(f2.x - g.x, f2.z - g.z) <= GLADE.witnessM, 'a gatherer gone in beyond witness range is not witnessed')
  w.dispose(); n.dispose()
}
{
  const g = GLADES[1]
  const w = make()
  const far = at(g.x + GLADE.witnessM + 25, g.z)
  let t = arrive(w, g, far)
  const c = gatherer(w, g)
  for (let i = 0; i < 400 * 60; i++) { t += 1 / 60; w.update(far, head(far), t, 1 / 60) }
  check(c && w.byKey.has(g.id) && !w.witnessed.has(g.id), `a gatherer that goes in ${GLADE.witnessM + 25} m from her feet is not witnessed`, `witnessed ${[...w.witnessed].join(',') || 'none'}`)
  w.dispose()
}

// --- shy ----------------------------------------------------------------------------
console.log('\nshy')
{
  const g = GLADES[2]
  const w = make()
  let t = arrive(w, g, at(g.x + 60, g.z))
  const c = gatherer(w, g)
  for (let i = 0; i < 70 * 60 && c.state !== 'roam'; i++) { t += 1 / 60; w.update(at(g.x + 60, g.z), head(at(g.x + 60, g.z)), t, 1 / 60) }
  // Her feet one metre from it, held there.
  const her = at(c.x + 1, c.z)
  const states = new Set()
  let maxFrom = 0, fastest = 0, shies = 0, last = null
  const start = { x: c.x, z: c.z }
  for (let i = 0; i < GLADE.coolS * 60 * 0.9; i++) {
    t += 1 / 60
    const px = c.x, pz = c.z
    w.update(her, head(her), t, 1 / 60)
    states.add(c.state)
    if (c.state === 'shy' && last !== 'shy') shies++
    last = c.state
    maxFrom = Math.max(maxFrom, Math.hypot(c.x - her.x, c.z - her.z))
    fastest = Math.max(fastest, Math.hypot(c.x - px, c.z - pz) * 60)
  }
  check(states.has('shy') && shies === 1, 'her foot within a few metres freezes it once, and it is not shy again inside the cooldown', `${shies} freeze, states ${[...states].join(',')}`)
  check(maxFrom > 4 && fastest > biped.gait.walk * 2, 'then it dashes off at a run', `${fmt(maxFrom)} m off her, peak ${fmt(fastest)} m/s`)
  check(w.byKey.has(g.id) && c.state !== 'inside' && Math.hypot(c.x - g.x, c.z - g.z) <= GLADE.roamM + 6 && Number.isFinite(c.x), 'it does not vanish: still out and in its disc', `${fmt(Math.hypot(c.x - start.x, c.z - start.z))} m from where she found it`)
  w.dispose()
}

// --- day and night -----------------------------------------------------------------------
console.log('\nday and night')
{
  const g = GLADES[0]
  const start = chapterOf(100000, g.id).start
  const dusk = (s) => (s < start + 300 ? 12 : 23)
  const w = make(dusk)
  const feet = at(g.x + 60, g.z)
  let t = arrive(w, g, feet)
  const c = gatherer(w, g)
  let outAfter = 0
  for (let i = 0; i < 280 * 60; i++) { t += 1 / 60; w.update(feet, head(feet), t, 1 / 60) }
  for (let i = 0; i < 250 * 60; i++) { t += 1 / 60; w.update(feet, head(feet), t, 1 / 60); if (t > start + 330 && c.state !== 'inside') outAfter++ }
  check(outAfter === 0 && c.state === 'inside', 'with dusk it is in by the hour and stays in the night', `${outAfter} ticks out after dusk`)
  const night = make(() => 23)
  let tn = arrive(night, g, feet)
  const cn = gatherer(night, g)
  let nightOut = 0
  for (let i = 0; i < 500 * 60; i++) { tn += 1 / 60; night.update(feet, head(feet), tn, 1 / 60); if (cn.state !== 'inside') nightOut++ }
  check(nightOut === 0, 'a night chapter never brings it out', `${nightOut} frames out`)
  w.dispose(); night.dispose()
}

// --- lockstep -----------------------------------------------------------------------
console.log('\nlockstep')
{
  const g = GLADES[1]
  const A = make(), B = make()
  const feet = at(g.x + 60, g.z)
  const t0 = chapterOf(100000, g.id).start
  let ta = t0, tb = t0
  for (let i = 1; i <= 400 * 60; i++) { ta = t0 + i / 60; A.update(feet, head(feet), ta, 1 / 60) }
  for (let i = 1; i <= 400 * 30; i++) { tb = t0 + i / 30; B.update(feet, head(feet), tb, 1 / 30) }
  const a = gatherer(A, g), b = gatherer(B, g)
  const aSee = a.tick, bSee = b.tick
  check(a && b && aSee === bSee && same(a, b), 'two gatherers stepped on different frame times agree to the bit', `tick ${aSee}/${bSee}, ${a.state}`)
  A.dispose(); B.dispose()
}

// --- marking ----------------------------------------------------------------------------
console.log('\nmarking')
{
  const m = { x: 0, z: 0, nx: 1, nz: 0 }
  const h = (x, z) => ({ x, z })
  check(!markable(m, h(10, 0), false), 'a glade she has neither seen entered nor stands at the mouth of cannot be marked from 10 m')
  check(markable(m, h(MARK.foundM - 1, 0), false), 'found unaided: within a few metres in front of the mouth she may mark it')
  check(!markable(m, h(-(MARK.foundM - 1), 0), false), 'but not from behind the boulder')
  check(markable(m, h(MARK.reachM - 1, 3), true) && !markable(m, h(MARK.reachM + 2, 0), true), 'having seen a gatherer go in she may mark from within the reach, not beyond it', `${MARK.reachM} m`)
}
{
  const root = new URL('../public/world/', import.meta.url)
  const hm = await Heightmap.read({ path: new URL('height.png', root), metaPath: new URL('height.json', root) })
  const layers = Layers.deserialize(JSON.parse(readFileSync(new URL('layers.json', root), 'utf8')))
  const field = new V2Height({ heightmap: hm, layers: new Layers(), seed: SEED, relief: RELIEF_SHIPPED })
  field.setLayers(layers)
  const { townPlan: { towns } } = planTownsAndRoads({ ground: (x, z) => hm.sample(x, z), surface: (x, z) => field.heightAt(x, z), layers, seed: SEED, keepClear: [{ x: -320, z: 1367, r: 0 }] })
  const world = new TalkWorld(SEED, towns)
  const settlements = [
    ...GLADES.map((g) => ({ ...g, people: 'leafkin', biome: 'forest' })),
    { id: 'windsworn:0,0', people: 'windsworn', biome: 'canyon', x: 3000, z: -2000 },
  ]
  const build = (state = null) => new PocketHost(world, { biomeOf: () => 'forest', settlements, caves: [], sites: [], hermit: null, held: () => ({}), slots: () => 8, take: () => {}, night: () => {}, deliver: () => {}, state })
  const host = build()
  host.update(1000, GLADES[0].x + 500, GLADES[0].z)
  const before = host.tab().filter((l) => /Leafkin glade/.test(l)).length
  check(before === 0, 'no glade is listed in the Quests tab until it is marked')
  check(host.markGlade(GLADES[0].id) === true && host.markGlade(GLADES[0].id) === false, 'marking a glade is told once')
  let threw = false
  try { host.markGlade('windsworn:0,0') } catch { threw = true }
  check(threw, 'a settlement that is not a Leafkin glade cannot be marked')
  const listed = host.tab().filter((l) => /Leafkin glade/.test(l))
  check(listed.length === 1 && /0\.5 km west/.test(listed[0]), 'the marked glade is listed with its distance and bearing, the unmarked two are not', listed.join(' | '))
  const doc = JSON.parse(JSON.stringify(host.save()))
  const back = build(doc)
  back.update(1000, GLADES[0].x + 500, GLADES[0].z)
  check(back.marks.length === 1 && back.marks[0] === GLADES[0].id && back.tab().filter((l) => /Leafkin glade/.test(l)).length === 1, 'the mark survives a save and a reload')
}

console.log(failures ? `\n${failures} FAILED` : '\nall leafkin gatherer checks passed')
process.exit(failures ? 1 : 0)
