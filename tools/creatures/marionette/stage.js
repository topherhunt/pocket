// What the marionette's two pages share: ten creatures and every people, every way of drawing them, the scene and the wandering herd.
import * as THREE from 'three'
import { loadRoster, lodGeometry, makeMaterial } from '/src/v2/render/wild-creatures.js'
import { SharedCards, cardPicture } from '/src/v2/render/shared-cards.js'
import { PropArena } from '/src/v2/render/prop-arena.js'
import { PROP_FADE_SECONDS, getPropClock, setPropFadeTimerAt, setPropSolidAt } from '/src/material.js'
import { Marionettes, dissolves, sendFirst, wearSkins } from './marionette.js'
import { PEOPLE, loadPeople } from './people.js'

const CREATURES = { bowerstag: 'Bowerstag, 4 legs', gravelfist: 'Gravelfist, 2 legs 4 arms', echowing: 'Echowing, winged and upright', gyreking: 'Gyreking, bird', vinecoil: 'Vinecoil, snake', rootcrawler: 'Rootcrawler, 35 legs', sapweaver: 'Sapweaver, 8 legs', nightvane: 'Nightvane, 6 wings', sandray: 'Sandray, flat ray', icewisp: 'Icewisp, jelly' }
export const NAMES = { ...CREATURES, ...PEOPLE }
export const IDS = Object.keys(NAMES)
export const CREATURE_IDS = Object.keys(CREATURES), PEOPLE_IDS = Object.keys(PEOPLE)
/** Where a being drawn `size` metres long, growth included, stops being its mesh, in metres (design/pocket/wildlife/far-creatures.md "Where it shows"). */
export const swapM = (size) => Math.min(60, 8 + 12 * size)
/** Where it vanishes. */
export const goneM = (size) => 3 * swapM(size)
/** Seconds a swap, an appearance or a vanishing takes to dither through. */
const DISSOLVE_S = 0.35
/** Coming nearer, a being changes at this share of the distance it changed at going away, so that one standing on a line does not flicker. */
const RETURN = 0.9

/** `tiles` are the picture sizes to build marionettes at: `put` draws the first as 'puppet', the second as 'fine'. `max` is the most of any one kind at once. */
export async function createStage(renderer, { tiles = [32], max = 240 } = {}) {
  const [assets, rigs] = await Promise.all([loadRoster(), fetch(new URL('./rigs.json', import.meta.url)).then((r) => r.json())])
  const { roster, geo, anim, atlas } = assets
  atlas.flipY = false
  atlas.colorSpace = THREE.SRGBColorSpace
  const { width, texels } = roster.anim
  const { people, texels: morePoses } = await loadPeople(renderer, { fps: roster.fps, base: texels })
  const height = Math.ceil((texels + morePoses.length / 4) / width)
  const poseData = new Uint16Array(width * height * 4)
  poseData.set(new Uint16Array(anim, 0, texels * 4))
  poseData.set(morePoses, texels * 4)
  const pose = new THREE.DataTexture(poseData, width, height, THREE.RGBAFormat, THREE.HalfFloatType)
  pose.needsUpdate = true

  const sources = [...CREATURE_IDS.map((id) => ({ id, body: roster.forms[id], rig: rigs[id], geometry: lodGeometry(geo, roster.forms[id].lods[0]), skins: null })), ...people]
  for (const s of sources) s.posed = () => posed(s)
  const bodies = Object.fromEntries(sources.map((s) => [s.id, s.body]))
  const looks = sources.map((s) => s.skins?.looks.map((l) => l.name) ?? [''])

  /** LOD 0 at the first idle frame, on the CPU: what a still card photographs. */
  function posed({ body, geometry }) {
    const g = geometry.clone(), h = THREE.DataUtils.fromHalfFloat
    const P = g.attributes.position.array, N = g.attributes.normal, J = g.attributes.aJoint.array, W = g.attributes.aWeight.array, out = new Float32Array(P.length), outN = new Float32Array(P.length)
    const p = new THREE.Vector3(), q = new THREE.Quaternion()
    for (let v = 0; v < P.length / 3; v++) for (let k = 0; k < 4; k++) {
      const w = W[v * 4 + k] / 255
      if (!w) continue
      const at = (body.clips.idle.start + J[v * 4 + k] * 2) * 4
      q.set(h(poseData[at]), h(poseData[at + 1]), h(poseData[at + 2]), h(poseData[at + 3])).normalize()
      p.fromArray(P, v * 3).applyQuaternion(q)
      for (let a = 0; a < 3; a++) out[v * 3 + a] += w * (p.getComponent(a) + h(poseData[at + 4 + a]))
      p.fromBufferAttribute(N, v).applyQuaternion(q)
      for (let a = 0; a < 3; a++) outN[v * 3 + a] += w * p.getComponent(a)
    }
    g.setAttribute('position', new THREE.BufferAttribute(out, 3))
    g.setAttribute('normal', new THREE.BufferAttribute(outN, 3))
    return g
  }

  const scene = new THREE.Scene()
  const sky = new THREE.HemisphereLight(0xcfe2ff, 0x5a5238, 1.7)
  scene.add(sky)
  const sun = new THREE.DirectionalLight(0xfff0d8, 2.4)
  sun.position.set(-0.5, 1, 0.65)
  scene.add(sun)

  const puppets = tiles.map((px) => new Marionettes(renderer, { sources, atlas, pose, px, max }))
  for (const p of puppets) scene.add(p.mesh)

  /** `material` with a per-instance dissolve, `aFade`. */
  function fading(material) {
    const before = material.onBeforeCompile, key = material.customProgramCacheKey()
    material.onBeforeCompile = (s, r) => {
      before.call(material, s, r)
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aFade;\nflat varying float vPropFade;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPropFade = aFade;')
      s.fragmentShader = dissolves(s.fragmentShader)
    }
    material.customProgramCacheKey = () => `${key}-fading`
    return material
  }
  const creatureMaterials = [makeMaterial(atlas, pose), fading(makeMaterial(atlas, pose))]
  // Two pools a kind: the solid ones first, then those mid-dissolve, so a settled mesh never pays for a shader that discards.
  const meshes = [0, 1].flatMap((fades) => sources.map(({ geometry, skins }) => {
    const g = new THREE.BufferGeometry().setIndex(geometry.index)
    for (const [n, a] of Object.entries(geometry.attributes)) g.setAttribute(n, a)
    let material = creatureMaterials[fades]
    if (skins) { material = makeMaterial(atlas, pose); wearSkins(material, skins.texture, true); if (fades) fading(material) }
    for (const n of ['aInstA', 'aInstB']) g.setAttribute(n, new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4))
    for (const n of ['aLook', 'aFade']) g.setAttribute(n, new THREE.InstancedBufferAttribute(new Float32Array(max), 1))
    const m = new THREE.InstancedMesh(g, material, max)
    m.frustumCulled = false
    scene.add(m)
    return m
  }))

  const cards = new SharedCards(max)
  const cardView = PropArena.over(cards.meshes, max, 'marionette-trial')
  const cardPics = sources.map(({ body, skins, ...s }) => {
    const b = body.bounds, g = s.posed(), flat = skins && new THREE.MeshBasicMaterial({ map: atlas, toneMapped: false }), worn = skins && wearSkins(flat, skins.texture)
    const pics = (skins?.looks ?? [null]).map((look) => {
      // The bake is cached by its bounds, so the look is in them.
      const bounds = { halfX: Math.max(-b.min[0], b.max[0]), halfZ: Math.max(-b.min[2], b.max[2]), height: b.max[1], ...(look && { look: look.name }) }
      const i = cards.addPicture(cardPicture('heading', bounds))
      if (look) worn.uLayer.value = look.layer
      cards.bake(renderer, i, look ? new THREE.Mesh(g, flat) : g, atlas, bounds, 'heading')
      return i
    })
    g.dispose()
    return pics
  })
  for (let i = 0; i < max; i++) { cardView.addInstance(0); cardView.setVisibleAt(i, false) }
  scene.add(cards.group)

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(700, 700).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0x6f8a4b }))
  ground.material.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vG;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvG = position.xz;')
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vG;').replace('#include <map_fragment>', 'diffuseColor.rgb *= 0.86 + 0.09 * ( sin( vG.x * 0.31 + sin( vG.y * 0.23 ) * 2.0 ) + sin( vG.y * 0.37 + sin( vG.x * 0.17 ) * 2.0 ) );')
  }
  scene.add(ground)

  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1), UP = new THREE.Vector3(0, 1, 0)
  let cardN = 0
  const counts = meshes.map(() => 0)
  function clipAt(body, want, t) {
    const name = want === 'move' ? (body.clips.fly ? 'fly' : 'walk') : body.clips[want] ? want : 'idle'
    const c = body.clips[name], u = t * c.rate
    const at = c.loop ? (((u / c.dur) % 1) * c.frames) : Math.min(c.frames - 1, (u % (c.dur + 0.8)) * roster.fps)
    return { start: c.start, frames: c.loop ? c.frames : -c.frames, at, joints: body.joints }
  }
  function begin() { puppets.forEach((p) => p.begin()); counts.fill(0); for (let i = 0; i < cardN; i++) cardView.setVisibleAt(i, false); cardN = 0 }
  /** `heading` turns the nose from +X toward +Z. `fade` is 1, or the half of a dissolve it is (`dissolves`): positive for a mesh, negative for a stand-in. */
  function put(kind, how, x, y, z, heading, clip, look = 0, fade = 1) {
    _m.compose(_p.set(x, y, z), _q.setFromAxisAngle(UP, -heading), _s)
    if (how === 'puppet') puppets[0].put(kind, _m, clip, look, fade)
    else if (how === 'fine') puppets[1].put(kind, _m, clip, look, fade)
    else if (how === 'angled') puppets[0].put(kind + IDS.length, _m, clip, look, fade)
    else if (how === 'card') {
      const i = cardN++
      cardView.setLayerShiftAt(i, cardPics[kind][look]); cardView.setMatrixAt(i, _m); cardView.setVisibleAt(i, true)
      if (fade === 1) setPropSolidAt(cardView, i)
      else setPropFadeTimerAt(cardView, i, getPropClock() - PROP_FADE_SECONDS * (1 - Math.sqrt(1 + fade)), true) // a card eases its own fade by p * (2 - p), undone here to match the mesh's half
    } else {
      const pool = fade === 1 ? kind : kind + IDS.length, m = meshes[pool], i = counts[pool]++
      m.setMatrixAt(i, _m)
      m.geometry.attributes.aInstA.setXYZW(i, clip.start, clip.frames, clip.at, clip.joints)
      m.geometry.attributes.aLook.setX(i, sources[kind].skins?.looks[look].layer ?? 0)
      m.geometry.attributes.aFade.setX(i, fade)
    }
  }
  function end() {
    puppets.forEach((p) => p.end())
    meshes.forEach((m, k) => { m.count = counts[k]; m.visible = m.count > 0; for (const a of [m.instanceMatrix, m.geometry.attributes.aInstA, m.geometry.attributes.aLook, m.geometry.attributes.aFade]) sendFirst(a, counts[k]) })
  }
  /** Until the next `end`, only this kind's mesh is drawn (null: none). */
  const only = (kind) => meshes.forEach((m, k) => { m.visible = k === kind && m.count > 0 })
  return { bodies, looks, scene, sky, sun, ground, puppets, clipAt, begin, put, end, only }
}

const GONE = 0, FAR = 1, MESH = 2
/** What a being `d` metres off is drawn as, being `was` until now. */
function rungAt(d, size, was, all) {
  if (!all && d < swapM(size) * (was === MESH ? 1 : RETURN)) return MESH
  return d <= goneM(size) * (was === GONE ? RETURN : 1) ? FAR : GONE
}
/** Move being `b` toward `rung`. A dissolve cut short by its own reverse runs back from where it is; any other change waits for it to end. */
function stepRung(b, rung, dt) {
  if (b.to === undefined) Object.assign(b, { from: rung, to: rung, p: 1 })
  b.p = Math.min(1, b.p + dt / DISSOLVE_S)
  if (rung === b.to || (b.p < 1 && rung !== b.from)) return
  b.p = 1 - b.p
  b.from = b.to
  b.to = rung
}
/** How much of `b` is drawn as `rung`, 0 to 1. */
const share = (b, rung) => (b.to === rung ? b.p : b.from === rung ? 1 - b.p : 0)

/** 90 creatures and 45 people wandering about the origin. `draw`, `dt` seconds after the last, puts the near ones as meshes and the rest as `farHow` (`all`: near ones too), and returns how many of each and how many are mid-dissolve. */
export function createMeadow(stage) {
  let seed = 7
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  const herd = Array.from({ length: 135 }, (_, i) => {
    const person = i >= 90, kind = person ? CREATURE_IDS.length + ((i - 90) % PEOPLE_IDS.length) : i % CREATURE_IDS.length, body = stage.bodies[IDS[kind]], a = rnd() * Math.PI * 2, d = 7 + 62 * Math.sqrt(rnd()) * Math.min(1.4, Math.sqrt(body.sizeM))
    const flies = Boolean(body.clips.fly) || body.plan === 'floater'
    return { kind, body, look: person ? Math.floor((i - 90) / PEOPLE_IDS.length) % stage.looks[kind].length : 0, still: person && i % 2 ? 'talk' : 'idle', x: Math.sin(a) * d, z: -Math.cos(a) * d, r: body.sizeM * (1.5 + rnd() * 2.5), ph: rnd() * 6.28, dir: rnd() < 0.5 ? 1 : -1, v: body.speeds.walk * (flies ? 2 : 1), y: flies ? body.sizeM * (0.4 + rnd()) : 0, rests: !flies && rnd() < 0.3 }
  })
  return function draw(t, eye, farHow, all, dt) {
    let near = 0, far = 0, fading = 0
    for (const b of herd) {
      const w = (b.rests ? 0 : (b.v / b.r) * t * b.dir) + b.ph
      const x = b.x + Math.cos(w) * b.r, z = b.z + Math.sin(w) * b.r, d = Math.hypot(x - eye.x, z - eye.z)
      stepRung(b, rungAt(d, b.body.sizeM, b.to ?? MESH, all), dt)
      const mesh = share(b, MESH), stand = share(b, FAR)
      if (b.to === MESH) near++
      else if (b.to === FAR) far++
      if (b.p < 1) fading++
      if (mesh + stand === 0) continue
      const clip = stage.clipAt(b.body, b.rests ? b.still : 'move', t + b.ph), heading = w + (b.dir * Math.PI) / 2
      if (mesh > 0) stage.put(b.kind, 'mesh', x, b.y, z, heading, clip, b.look, mesh)
      if (stand > 0) stage.put(b.kind, farHow, x, b.y, z, heading, clip, b.look, stand === 1 ? 1 : -stand)
    }
    return { near, far, fading }
  }
}
