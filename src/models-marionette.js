// The marionettes of models.html: one creature or person at a time, built here and drawn as the game draws them all in one call (src/v2/render/marionettes.js).
import * as THREE from 'three'
import { Marionettes, PERSON_GONE_M, QUADS, goneM, longestM, swapM } from './v2/render/marionettes.js'
import { buildSet } from '../tools/creatures/marionette/marionette.js'
import { loadPerson } from '../tools/creatures/marionette/people.js'

const BEAT = 0.8 // seconds of idling between two plays of a one-shot
const EASE_IN = 0.1, EASE_OUT = 0.25
/** Seconds a clip plays before a view that shows several in turn moves on: a one-shot and a beat after it, or whole loops for 3 s or more. */
export const turnOf = (dur, loop) => (loop ? dur * Math.ceil(3 / dur) : dur + BEAT)
/** `{ at, share }` of a one-shot `t` seconds into a view: how far into it, and how much of the pose is its own, the rest being the body's idle. */
export function oneShot(t, dur) {
  const at = t % (dur + BEAT)
  return { at: Math.min(at, dur), share: at < dur ? Math.min(1, at / EASE_IN) : Math.max(0, 1 - (at - dur) / EASE_OUT) }
}
/** Writes a roster or person clip at `t` seconds into the instance attributes `A` and `B`; a one-shot eases into `idle` and plays again after a beat. */
export function playVat(A, B, clip, idle, t, fps, joints) {
  const looped = (c) => ((t * c.rate / c.dur) % 1) * c.frames
  if (clip.loop) A.setXYZW(0, clip.start, clip.frames, looped(clip), joints)
  else {
    const { at, share } = oneShot(t * clip.rate, clip.dur), frame = Math.min(clip.frames - 1, at * fps)
    if (share > 0) { A.setXYZW(0, clip.start, -clip.frames, frame, joints); B.setXYZW(0, idle.start, idle.frames, looped(idle), 1 - share) }
    else { A.setXYZW(0, idle.start, idle.frames, looped(idle), joints); B.setXYZW(0, 0, 0, 0, 0) }
    B.needsUpdate = true
  }
  A.needsUpdate = true
}

const PX = 32 // a picture's width in the game (design/pocket/wildlife/far-creatures.md "Cost")
const FPS = 30 // a person's clips are sampled at this
const POSE_W = 1024

let rigLoad = null
const rigs = () => rigLoad ??= fetch(new URL('../tools/creatures/marionette/rigs.json', import.meta.url)).then((r) => r.json())

/** `{ clips, make( clip ) }`: its clips' names, idle first, and a view body of one, as models-main.js draws them. */
function puppetOf(renderer, source, atlas, pose, fps, gone = goneM(longestM(source.body))) {
  const { body } = source
  const pool = new Marionettes(buildSet(renderer, { sources: [source], atlas, px: PX, angled: false }), { pose, max: 1 })
  const [kind] = pool.kinds, { geometry: quads, material } = pool.mesh
  const box = new THREE.Box3(new THREE.Vector3(...body.bounds.min), new THREE.Vector3(...body.bounds.max))
  const frame = { center: box.getCenter(new THREE.Vector3()), radius: box.getBoundingSphere(new THREE.Sphere()).radius, floor: 0 }
  const stats = `marionette: ${kind.parts} parts on ${kind.rows.length} of the shared mesh's ${QUADS} quads · ${pool.pictures} pictures of ${PX}×${PX} · in the world from ${Math.round(swapM(longestM(body)))} m to ${Math.round(gone)} m`
  const make = (name) => {
    const clip = body.clips[name], g = new THREE.BufferGeometry().setIndex(quads.index)
    for (const n of ['position', 'normal']) g.setAttribute(n, quads.attributes[n])
    const [A, B] = ['aInstA', 'aInstB'].map((n) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(4), 4); g.setAttribute(n, a); return a })
    g.setAttribute('aKind', new THREE.InstancedBufferAttribute(new Float32Array([0, 0, 1]), 3))
    const root = new THREE.InstancedMesh(g, material, 1)
    root.setMatrixAt(0, new THREE.Matrix4())
    root.frustumCulled = false
    const tick = (t) => playVat(A, B, clip, body.clips.idle, t, fps, body.joints)
    return { root, tick, turn: turnOf(clip.dur, clip.loop) / clip.rate, frame, stats, dispose: () => g.dispose() }
  }
  return { clips: Object.keys(body.clips).sort((x, y) => (y === 'idle') - (x === 'idle')), make }
}

/** `kit` is models-main.js's rosterKit. */
export async function creatureMarionette(renderer, kit, id) {
  const rig = (await rigs())[id]
  if (!rig) throw new Error(`${id} has no rig in rigs.json: run node tools/creatures/marionette/export-rigs.mjs`)
  return puppetOf(renderer, { body: kit.roster.forms[id], rig, geometry: kit.geometry(id), skins: null }, kit.atlas, kit.pose, kit.roster.fps)
}

/** In the base map, as the viewer's LOD0 is. */
export async function personMarionette(renderer, id) {
  const { asset, person, texels } = await loadPerson(id, { fps: FPS })
  const height = Math.ceil(texels.length / 4 / POSE_W), data = new Uint16Array(POSE_W * height * 4)
  data.set(texels)
  const pose = new THREE.DataTexture(data, POSE_W, height, THREE.RGBAFormat, THREE.HalfFloatType)
  pose.needsUpdate = true
  return puppetOf(renderer, { ...person, skins: null }, asset.map, pose, FPS, PERSON_GONE_M)
}
