// ---------------------------------------------------------------------------
// The roster ship step: every rigged wild creature in tools/creatures/work/<id>/
// rigged.glb becomes four shared runtime files in public/creatures/roster/ that
// src/v2/render/wild-creatures.js draws, one InstancedMesh per species:
//
//   roster.json  per-form manifest (size, the mesh's blocks in `lods[0]`, clip table, atlas slot)
//   geo.bin      quantised geometry, one mesh per form (its adaptive LOD0), atlas UVs baked in, a glow form's emissive mask
//   anim.bin     bone-pose texels (RGBA16F): per joint a quaternion and a translation
//   atlas.webp   one colour atlas, a 256 px tile per form, encoded once (encodeMap)
//
//   node tools/creatures/ship-roster.mjs --all            every form, one process each, then assemble
//   node tools/creatures/ship-roster.mjs --one <id>       one form into tmp/roster-build/<id>/
//   node tools/creatures/ship-roster.mjs --assemble       tmp/roster-build -> public/creatures/roster
//
// DESIGN.md-level rationale: design/pocket/wildlife/renderer.md. What is true here:
//   - The frame (face +X, feet on y = 0, centred, scaled so the longest side is
//     sizeM -- or the height, when roster.md says "tall") is baked into the
//     vertices; bone matrices are conjugated by it (F * W * IBM * F^-1) so they
//     stay rigid and unit scale and fit a quaternion plus a translation.
//   - Clips are authored tracks sampled at FPS: anim-<clip>.glb, or an `oh_*` slot of
//     oh.glb. The runtime's canonical states (CANON) are aliases onto what the form has.
//   - A state with several clips is a pool: `pools.attack` lists attack, attack2, ...,
//     entries of `clips` like any other, for the runtime to pick from.
//   - A ground anim-<clip> that sinks below y = 0 is lifted per frame (the ground clamp in shipOne); an
//     `oh_*` slot ships as it was approved.
//   - Each form is its own process, held under RSS_CAP.
// ---------------------------------------------------------------------------

import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { compose, decompose, invert, localOf, mul, readAccessor, readGlb } from './apply-rig-edit.mjs'
import { worldFrame } from './ship-skinned.mjs'
import { baseName, planOf, tunedSpec } from './anim/build.mjs'
import { readRigMap, workDir } from './anim/rig-map.mjs'
import { candidateMap } from './oh/oh.mjs'
import { tunedSpec as slotSpec } from './oh/solver/library.ts'
import { boundStamp, encodeMap } from '../mesh/adaptive/stamp.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const BUILD = path.join(ROOT, 'tmp/roster-build')
const OUT = path.join(ROOT, 'public/creatures/roster')
const ROSTER_MD = path.join(ROOT, 'design/pocket/creatures/roster.md')

const FPS = 12
/** Each form's square in the atlas, and the edge bleed round its map, which fills the rest (tools/mesh/adaptive/build.mjs). */
export const TILE = 256, PAD = 4
const ATLAS_COLS = 16
const ANIM_TEXELS_WIDE = 2048
const RSS_CAP = 4 * 1024 ** 3
const SCALE_TOL = 0.04
const REST_TOL = 0.02

const SIZE_BY_TIER = { H: 0.53, C: 0.92, S: 1.1, F: 1.6, A: 2.8 }

/**
 * Canonical runtime states. An approved form (`ships` in its oh/creatures/<id>.json) plays its `oh_<slot>`, or what
 * `ships` names for the state; a one-shot plays every numbered one, as a pool. Any other form does so for the slots whose library
 * clip oh/approved.json lists. Otherwise the first of `from` the form has wins, and a form with no sleep idles. A bird that can
 * fly never runs: the game still asks it for `run`, and gets its `fly`.
 */
const CANON = {
  idle: { slot: 'idle', from: ['idle', 'hover', 'pulse', 'drift'], loop: true },
  walk: { slot: 'walk', from: ['walk', 'slither', 'swim', 'fly', 'hover', 'drift', 'trot', 'hop', 'run', 'idle'], loop: true },
  run: { slot: 'run', from: ['run', 'trot', 'bound', 'dart', 'gallop', 'fly', 'glide', 'walk', 'slither', 'swim', 'hop', 'drift', 'pulse', 'idle'], loop: true },
  attack: { slot: 'attack', from: ['attack', 'strike'], loop: false },
  hit: { slot: 'flinch', from: ['flinch', 'alert', 'idle', 'hover', 'pulse'], loop: false },
  knockdown: { slot: 'knockdown', loop: false },
  alert: { slot: 'alert', from: ['alert', 'idle', 'hover', 'pulse', 'drift'], loop: true },
  sleep: { slot: 'sleep', from: ['sleep-idle', 'sleep-in'], loop: true, or: 'idle' },
  graze: { slot: 'eat', from: ['eat-loop', 'eat', 'peck', 'dig', 'idle', 'hover', 'pulse', 'drift'], loop: true },
  fly: { slot: 'fly', from: ['fly', 'glide'], loop: true, optional: true },
  hover: { slot: 'hover', loop: true, optional: true },
  swim: { slot: 'swim', loop: true, optional: true },
  'swim-idle': { slot: 'swimidle', loop: true, optional: true },
}
/** Library clips Topher has approved on one creature, so every creature with the clip plays it. */
const APPROVED = new Set(JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/creatures/oh/approved.json'), 'utf8')))
/** Ground clips: a form with `fly` and none of these can only fly, so it fights aloft. */
const GROUNDED = ['walk', 'slither', 'trot', 'hop', 'run']
const RUN_ALIAS_RATE = 1.7
/** Source clips played off the ground, which the ground clamp leaves alone. */
const AIRBORNE = new Set(['fly', 'glide', 'hover', 'drift', 'pulse', 'swim'])
/** A ground clip may sink this far (fraction of sizeM) into the grass before the clamp lifts the body. */
const SINK_TOL = 0.015
/** Lying-down clips, which the clamp may lift off folded feet; any other clip lifts no further than its feet allow. */
const LYING = new Set(['sleep-in', 'sleep-idle', 'lie'])
/** Every knockdown is authored to be down for this part of its length; it lies at the stillest frame in it, within TOUCH of sizeM of the ground. */
const DOWN = [0.25, 0.45]
const TOUCH = 0.08
/** A clamp lift past this (fraction of sizeM) is an authoring fault worth a WARN. */
const LIFT_WARN = 0.05

// --- roster set and sizes ----------------------------------------------------

/** `{ id, tier, sizeM, fit }` per form in roster.md; fit is 'height' for an "N m tall" look. */
export function rosterForms() {
  const md = fs.readFileSync(ROSTER_MD, 'utf8')
  const out = []
  for (const section of md.split(/^## /m).slice(1)) {
    for (const line of section.split('\n')) {
      const c = line.split('|').map((s) => s.trim())
      if (c.length < 8 || c[1] === 'Family' || /^-+$/.test(c[1])) continue
      const forms = [...c[2].matchAll(/(\w+) \((\w), ([^)]*)\)/g)]
      const looks = c[3].split(' / ')
      forms.forEach((m, i) => {
        const hit = (looks[i] ?? '').match(/(\d+(?:\.\d+)?)\s*m\b(\s+(?:long|tall|wide))?/)
        out.push({
          id: m[1].toLowerCase(), tier: m[2],
          sizeM: hit ? Number(hit[1]) : SIZE_BY_TIER[m[2]],
          fit: hit && hit[2]?.trim() === 'tall' ? 'height' : 'longest',
          sized: Boolean(hit),
        })
      })
    }
  }
  return out.filter((f) => f.id !== 'lastwarden')
}

const formIds = () => rosterForms().map((f) => f.id).sort()

// --- half floats and byte packing ---------------------------------------------

const f32 = new Float32Array(1)
const u32 = new Uint32Array(f32.buffer)
function half(x) {
  f32[0] = x
  const b = u32[0]
  const sign = (b >>> 16) & 0x8000
  const e = ((b >>> 23) & 0xff) - 127 + 15
  let m = b & 0x7fffff
  if (e <= 0) {
    if (e < -10) return sign
    m = (m | 0x800000) >> (1 - e)
    return sign | ((m + 0x1000) >> 13)
  }
  if (e >= 31) return sign | 0x7c00
  let h = sign | (e << 10) | (m >> 13)
  if (m & 0x1000) h++
  return h
}

class Bytes {
  constructor() { this.parts = []; this.at = 0 }
  push(typed) {
    const bytes = Buffer.from(typed.buffer, typed.byteOffset, typed.byteLength)
    const off = this.at
    this.parts.push(bytes)
    this.at += bytes.length
    const pad = (4 - (bytes.length % 4)) % 4
    if (pad) { this.parts.push(Buffer.alloc(pad)); this.at += pad }
    return off
  }
  buffer() { return Buffer.concat(this.parts) }
}

// --- quaternions ----------------------------------------------------------------

function slerp(a, b, t) {
  let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]
  const bb = d < 0 ? b.map((v) => -v) : b
  d = Math.abs(d)
  let ka, kb
  if (d > 0.9995) { ka = 1 - t; kb = t } else {
    const th = Math.acos(d), s = Math.sin(th)
    ka = Math.sin((1 - t) * th) / s; kb = Math.sin(t * th) / s
  }
  const q = [0, 1, 2, 3].map((i) => ka * a[i] + kb * bb[i])
  const n = Math.hypot(...q)
  return q.map((v) => v / n)
}

// --- rig reading -------------------------------------------------------------------

function readRig(id) {
  const file = path.join(workDir(id), 'rigged.glb')
  const { json, bin } = readGlb(file)
  if (json.skins?.length !== 1) throw new Error(`${id}: ${json.skins?.length ?? 0} skins in rigged.glb, expected one`)
  const skin = json.skins[0]
  const ibmFlat = readAccessor(json, bin, skin.inverseBindMatrices)
  const ibm = skin.joints.map((_, j) => {
    const m = ibmFlat.subarray(j * 16, j * 16 + 16)
    return [m[0], m[1], m[2], m[4], m[5], m[6], m[8], m[9], m[10], m[12], m[13], m[14]]
  })
  const parent = new Array(json.nodes.length).fill(-1)
  json.nodes.forEach((n, i) => { for (const c of n.children ?? []) parent[c] = i })
  const rest = json.nodes.map((n) => {
    if (n.matrix) return decompose(localOf(n))
    return { translation: n.translation ?? [0, 0, 0], rotation: n.rotation ?? [0, 0, 0, 1], scale: n.scale ?? [1, 1, 1] }
  })
  // Parents before children, whatever the file's node order.
  const order = []
  const seen = new Set()
  const visit = (i) => { if (seen.has(i)) return; if (parent[i] >= 0) visit(parent[i]); seen.add(i); order.push(i) }
  json.nodes.forEach((_, i) => visit(i))
  const names = new Map()
  for (const n of skin.joints) {
    const nm = json.nodes[n].name
    if (names.has(nm)) throw new Error(`${id}: joint name ${nm} appears twice -- clips cannot be mapped by name`)
    names.set(nm, n)
  }
  return { file, json, bin, skin, ibm, parent, rest, order, names }
}

function worldOf(rig, pose) {
  const world = new Array(rig.json.nodes.length)
  for (const i of rig.order) {
    const p = pose[i]
    const local = compose(p.translation, p.rotation, p.scale)
    world[i] = rig.parent[i] >= 0 ? mul(world[rig.parent[i]], local) : local
  }
  return world
}

/** The one skinned mesh the rig kit bound, the adaptive LOD0 (design/43-remesh.md), as plain arrays. */
function pickMesh(rig) {
  const nodes = rig.json.nodes.filter((n) => n.mesh !== undefined && n.skin !== undefined)
  if (nodes.length !== 1) throw new Error(`${rig.file}: ${nodes.length} skinned meshes, want the adaptive LOD0 alone -- build it (tools/mesh/adaptive/build.mjs) and rebind (rig-kit.mjs all)`)
  const { name } = nodes[0], mesh = rig.json.meshes[nodes[0].mesh], prim = mesh.primitives[0]
  const at = (a) => readAccessor(rig.json, rig.bin, a)
  const glow = mesh.extras?.glow ?? null
  if (glow && prim.attributes._GLOW === undefined) throw new Error(`${rig.file}: mesh ${name} has a glow but no _GLOW mask`)
  return {
    name, material: prim.material, glow, glowMask: glow ? at(prim.attributes._GLOW) : null,
    positions: at(prim.attributes.POSITION), normals: at(prim.attributes.NORMAL), uvs: at(prim.attributes.TEXCOORD_0),
    indices: at(prim.indices), joints: at(prim.attributes.JOINTS_0), weights: at(prim.attributes.WEIGHTS_0),
  }
}

function colourBytes(rig, materialIndex) {
  const mat = rig.json.materials[materialIndex]
  const tex = rig.json.textures[mat.pbrMetallicRoughness.baseColorTexture.index]
  const src = tex.extensions?.EXT_texture_webp?.source ?? tex.source
  const image = rig.json.images[src]
  const view = rig.json.bufferViews[image.bufferView]
  return rig.bin.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength)
}

// --- clips ----------------------------------------------------------------------------

function clipFiles(id) {
  const dir = workDir(id)
  return fs.readdirSync(dir).filter((f) => /^anim-.+\.glb$/.test(f)).map((f) => f.slice(5, -4))
}

/** `[{ node, path, times, values }]` for one anim-<clip>.glb or oh.glb slot, nodes resolved to the rig's own by joint name. */
function readTracks(id, rig, clip) {
  const slot = clip.startsWith('oh_')
  const { json, bin } = readGlb(path.join(workDir(id), slot ? 'oh.glb' : `anim-${clip}.glb`))
  const anim = slot ? json.animations.find((a) => a.name === clip) : json.animations[0]
  if (!anim) throw new Error(`${id}: oh.glb has no ${clip} -- run oh/oh.mjs build ${id}`)
  const tracks = []
  for (const ch of anim.channels) {
    const s = anim.samplers[ch.sampler]
    if ((s.interpolation ?? 'LINEAR') !== 'LINEAR') throw new Error(`${id} anim-${clip}: ${s.interpolation} interpolation, only LINEAR is baked`)
    const name = json.nodes[ch.target.node].name
    const node = rig.names.get(name)
    if (node === undefined) throw new Error(`${id} anim-${clip}: channel targets ${name}, which rigged.glb has no joint for`)
    if (!['rotation', 'translation', 'scale'].includes(ch.target.path)) throw new Error(`${id} anim-${clip}: unsupported channel ${ch.target.path}`)
    tracks.push({ node, path: ch.target.path, times: readAccessor(json, bin, s.input), values: readAccessor(json, bin, s.output) })
  }
  const t0 = Math.min(...tracks.map((t) => t.times[0]))
  const t1 = Math.max(...tracks.map((t) => t.times[t.times.length - 1]))
  return { tracks, t0, t1 }
}

function sampleTrack(tr, t) {
  const n = tr.times.length
  const items = tr.path === 'rotation' ? 4 : 3
  const val = (k) => Array.from(tr.values.subarray(k * items, k * items + items))
  if (t <= tr.times[0]) return val(0)
  if (t >= tr.times[n - 1]) return val(n - 1)
  let k = 0
  while (tr.times[k + 1] < t) k++
  const f = (t - tr.times[k]) / (tr.times[k + 1] - tr.times[k])
  const a = val(k), b = val(k + 1)
  return items === 4 ? slerp(a, b, f) : a.map((v, i) => v + (b[i] - v) * f)
}

/** The clips each state plays, first the one it is named for: `{ idle: ['idle'], attack: ['oh_attack', 'oh_attack2'] }`. */
function stateClips(id, plan, have, { clips: slots, ships, candidates, extraClips }) {
  for (const k of Object.keys(ships ?? {})) if (!CANON[k]) throw new Error(`${id}: ships.${k} is not a state`)
  const out = {}
  for (const [name, { slot, from, loop, optional, or }] of Object.entries(CANON)) {
    const mine = slots.filter((s) => !candidates.includes(s) && s.replace(/^oh_|\d+$/g, '') === slot && (ships || !from || APPROVED.has(extraClips[s].as))).sort()
    const list = ships?.[name] ?? (mine.length ? mine : (from ?? []).filter((c) => have.has(c)).slice(0, 1))
    if (!list.length && or) { out[name] = out[or]; continue }
    if (!list.length && optional) continue
    if (!list.length) throw new Error(`${id}: no clip for ${name} (have ${[...have, ...slots].join(',')})`)
    for (const c of list) if (!have.has(c) && !slots.includes(c)) throw new Error(`${id}: ${name} plays ${c}, which it has no clip for`)
    if (loop && name !== 'idle' && list.length > 1) throw new Error(`${id}: ${name} loops, so it plays one clip, not ${list.join(', ')}`)
    out[name] = list
  }
  if (plan === 'bird' && out.fly) out.run = out.fly
  // A state with no clip of its own borrows another's, whichever clip that state plays now: a run is its walk sped up, or its fly.
  for (const name of ['walk', 'run', 'alert', 'graze', 'hit']) {
    const lent = out[name][0]
    if (lent !== name && out[lent] && !ships?.[name]) out[name] = out[lent].slice(0, 1)
  }
  return out
}

// --- the per-form pass -----------------------------------------------------------------------

function shipOne(id) {
  const form = rosterForms().find((f) => f.id === id)
  if (!form) throw new Error(`${id} is not a roster form`)
  const slot = formIds().indexOf(id)
  const map = readRigMap(id)
  if (planOf(map) === 'human') throw new Error(`${id}: a human rig is a people, not a roster creature`)
  const rig = readRig(id)
  const J = rig.skin.joints.length

  // Rest pose must be the identity skin: the IBMs are the inverse of the joints' rest world matrices.
  const restWorld = worldOf(rig, rig.rest)
  let restErr = 0
  rig.skin.joints.forEach((n, j) => {
    const m = mul(restWorld[n], rig.ibm[j])
    const I = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]
    for (let k = 0; k < 12; k++) restErr = Math.max(restErr, Math.abs(m[k] - I[k]))
  })
  if (restErr > REST_TOL) throw new Error(`${id}: rest pose is off the identity skin by ${restErr.toFixed(4)}`)

  const src = pickMesh(rig)
  let weightsFixed = 0
  for (let v = 0; v < src.weights.length / 4; v++) {
    let sum = 0
    for (let k = 0; k < 4; k++) sum += src.weights[v * 4 + k]
    if (!(sum > 0.5)) throw new Error(`${id}: vertex ${v} weights sum to ${sum}`)
    if (Math.abs(sum - 1) > 1e-4) { weightsFixed++; for (let k = 0; k < 4; k++) src.weights[v * 4 + k] /= sum }
  }

  // The frame: yaw to +X, feet on 0, centred, uniform scale to the roster size.
  const frame = worldFrame(map, src.positions)
  const extent = form.fit === 'height' ? frame.height : Math.max(frame.span, frame.width, frame.height)
  const k = form.sizeM / extent
  const { c, s: sn, t } = frame
  const F = [c * k, 0, -sn * k, 0, k, 0, sn * k, 0, c * k, t[0] * k, t[1] * k, t[2] * k]
  const Finv = invert(F)
  const moveP = (x, y, z) => [(c * x + sn * z + t[0]) * k, (y + t[1]) * k, (c * z - sn * x + t[2]) * k]
  const turnN = (x, y, z) => [c * x + sn * z, y, c * z - sn * x]

  // One mesh; past it the runtime draws the shared-pool card (design/05-rendering.md "What the runtime draws").
  const lods = [src]

  const geo = new Bytes()
  const lodMeta = []
  const tx = (slot % ATLAS_COLS) * TILE, ty = Math.floor(slot / ATLAS_COLS) * TILE
  const rows = Math.ceil(formIds().length / ATLAS_COLS)
  const AW = ATLAS_COLS * TILE, AH = rows * TILE
  let min = null, max = null, lod0 = null
  for (const lod of lods) {
    const n = lod.positions.length / 3
    const P = new Float32Array(n * 3), N = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) {
      P.set(moveP(lod.positions[i * 3], lod.positions[i * 3 + 1], lod.positions[i * 3 + 2]), i * 3)
      N.set(turnN(lod.normals[i * 3], lod.normals[i * 3 + 1], lod.normals[i * 3 + 2]), i * 3)
    }
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]
    for (let i = 0; i < n; i++) for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], P[i * 3 + a]); hi[a] = Math.max(hi[a], P[i * 3 + a]) }
    if (!min) { min = lo; max = hi; lod0 = { n, P, joints: lod.joints, weights: lod.weights } }
    const pos = new Uint16Array(n * 3)
    for (let i = 0; i < n; i++) for (let a = 0; a < 3; a++) pos[i * 3 + a] = Math.round(((P[i * 3 + a] - lo[a]) / Math.max(hi[a] - lo[a], 1e-6)) * 65535)
    const nrm = new Int8Array(n * 4)
    for (let i = 0; i < n; i++) for (let a = 0; a < 3; a++) nrm[i * 4 + a] = Math.round(Math.max(-1, Math.min(1, N[i * 3 + a])) * 127)
    const uv = new Uint16Array(n * 2)
    let uvOut = 0
    for (let i = 0; i < n; i++) {
      let u = lod.uvs[i * 2], v = lod.uvs[i * 2 + 1]
      if (u < -0.01 || u > 1.01 || v < -0.01 || v > 1.01) uvOut++
      u = Math.max(0, Math.min(1, u)); v = Math.max(0, Math.min(1, v))
      uv[i * 2] = Math.round(((tx + PAD + u * (TILE - 2 * PAD)) / AW) * 65535)
      uv[i * 2 + 1] = Math.round(((ty + PAD + v * (TILE - 2 * PAD)) / AH) * 65535)
    }
    const jnt = new Uint8Array(n * 4)
    const wgt = new Uint8Array(n * 4)
    for (let i = 0; i < n; i++) {
      let sum = 0, big = 0
      for (let a = 0; a < 4; a++) {
        jnt[i * 4 + a] = lod.joints[i * 4 + a]
        wgt[i * 4 + a] = Math.round(lod.weights[i * 4 + a] * 255)
        sum += wgt[i * 4 + a]
        if (wgt[i * 4 + a] > wgt[i * 4 + big]) big = a
      }
      wgt[i * 4 + big] += 255 - sum
    }
    // Glow forms only: the rig kit's per-vertex emissive mask, 0-255.
    const glw = src.glow ? Uint8Array.from({ length: n }, (_, i) => Math.round(src.glowMask[i] * 255)) : null
    const idx = Uint16Array.from(lod.indices)
    if (n > 65535) throw new Error(`${id}: ${n} vertices does not fit a 16-bit index`)
    lodMeta.push({
      verts: n, tris: idx.length / 3, uvOut, lo, hi,
      pos: geo.push(pos), nrm: geo.push(nrm), uv: geo.push(uv), jnt: geo.push(jnt), wgt: geo.push(wgt), idx: geo.push(idx), ...(glw ? { glw: geo.push(glw) } : {}),
    })
  }

  // Bone pose texels: per joint a quaternion then a translation, per frame, per clip.
  const have = new Set(clipFiles(id))
  const anim = []
  const baked = new Map()
  const clips = {}
  let sizeScaleErr = 0
  // Ground clamp: a frame whose LOD0 skin dips below the ground lifts the whole body out of it, which is
  // what a lie-down wants and an IK'd leg cannot do. Outside LYING the lift stops before the lowest foot
  // vertex (one weighted mostly to a leg's last joint or its toe) leaves the ground, so a planted stance
  // stays planted and a head dipped into the grass stays dipped. Floating-only bodies skip it.
  const clamped = !['fish', 'floater'].includes(planOf(map))
  const footJ = new Set((map.legs ?? []).map((l) => l.chain.at(-1)))
  for (const [nm, n] of rig.names) if (footJ.has(rig.json.nodes[rig.parent[n]]?.name)) footJ.add(nm)
  const isFoot = new Uint8Array(lod0.n)
  for (let v = 0; v < lod0.n; v++) {
    let w = 0
    for (let a = 0; a < 4; a++) if (footJ.has(rig.json.nodes[rig.skin.joints[lod0.joints[v * 4 + a]]].name)) w += lod0.weights[v * 4 + a]
    isFoot[v] = w > 0.5 ? 1 : 0
  }
  const hasFeet = isFoot.some((x) => x)
  const skinAt = (ms) => {
    let y = Infinity, foot = Infinity
    const ys = new Float32Array(lod0.n)
    for (let v = 0; v < lod0.n; v++) {
      const px = lod0.P[v * 3], py = lod0.P[v * 3 + 1], pz = lod0.P[v * 3 + 2]
      let s = 0
      for (let a = 0; a < 4; a++) {
        const w = lod0.weights[v * 4 + a]
        if (w > 0) { const m = ms[lod0.joints[v * 4 + a]]; s += w * (m[1] * px + m[4] * py + m[7] * pz + m[10]) }
      }
      ys[v] = s
      if (s < y) y = s
      if (isFoot[v] && s < foot) foot = s
    }
    return { y, foot, ys }
  }
  /** The frame a knockdown lies stillest in. */
  const liesAt = (clip, skins) => {
    const apart = (a, b) => a.reduce((m, y, v) => m + Math.abs(y - b[v]), 0) / a.length
    const stir = (f) => apart(skins[f], skins[f - 1]) + apart(skins[f + 1], skins[f])
    const down = skins.map((_, f) => f).filter((f) => f >= DOWN[0] * skins.length && f <= DOWN[1] * skins.length)
    const lies = down.reduce((a, b) => (stir(b) < stir(a) ? b : a))
    const low = skins[lies].reduce((m, y) => Math.min(m, y), Infinity)
    if (low > TOUCH * form.sizeM) throw new Error(`${id} ${clip}: lies ${(100 * low).toFixed(0)} cm off the ground`)
    console.log(`${id} ${clip}: lies at frame ${lies} of ${skins.length}, stirring ${(1000 * stir(lies)).toFixed(1)} mm`)
    return lies
  }
  let hoverClip = null, rise = 0 // the clip it hovers in, and the metres that clip itself holds the body's lowest point up, averaged over its frames
  const bakeClip = (clip, loop) => {
    const key = `${clip}/${loop}`
    if (baked.has(key)) return baked.get(key)
    const { tracks, t0, t1 } = readTracks(id, rig, clip)
    const dur = t1 - t0
    if (!(dur > 0)) throw new Error(`${id} anim-${clip}: zero duration`)
    const frames = loop ? Math.max(6, Math.round(dur * FPS)) : Math.max(4, Math.round(dur * FPS)) + 1
    const start = anim.length / 4
    const prev = new Array(J).fill(null)
    const ground = clamped && !clip.startsWith('oh_') && !AIRBORNE.has(clip)
    let maxLift = 0
    const skins = []
    for (let f = 0; f < frames; f++) {
      const time = loop ? t0 + (f * dur) / frames : t0 + (f * dur) / (frames - 1)
      const pose = rig.rest.map((p) => ({ translation: p.translation, rotation: p.rotation, scale: p.scale }))
      for (const tr of tracks) pose[tr.node] = { ...pose[tr.node], [tr.path]: sampleTrack(tr, time) }
      const world = worldOf(rig, pose)
      const ms = rig.skin.joints.map((n, j) => mul(F, mul(world[n], mul(rig.ibm[j], Finv))))
      let lift = 0
      const lo = ground || clip.startsWith('oh_knockdown') || clip === hoverClip ? skinAt(ms) : null
      if (lo) skins.push(lo.ys)
      if (ground) {
        lift = Math.max(0, -lo.y - SINK_TOL * form.sizeM)
        if (hasFeet && !LYING.has(clip)) lift = Math.min(lift, Math.max(0, SINK_TOL * form.sizeM - lo.foot))
      }
      if (clip === hoverClip) rise += (lo.y + lift) / frames
      maxLift = Math.max(maxLift, lift)
      ms.forEach((m, j) => {
        const d = decompose(m)
        d.translation[1] += lift
        for (const sc of d.scale) sizeScaleErr = Math.max(sizeScaleErr, Math.abs(sc - 1))
        let q = d.rotation
        if (prev[j] && q[0] * prev[j][0] + q[1] * prev[j][1] + q[2] * prev[j][2] + q[3] * prev[j][3] < 0) q = q.map((v) => -v)
        prev[j] = q
        anim.push(half(q[0]), half(q[1]), half(q[2]), half(q[3]))
        anim.push(half(d.translation[0]), half(d.translation[1]), half(d.translation[2]), 0)
      })
    }
    if (maxLift > LIFT_WARN * form.sizeM) console.log(`WARN ${id} ${clip}: clamp lifts the body ${(maxLift * 100).toFixed(1)}cm out of the ground`)
    const entry = { start, frames, dur, loop, ...(clip.startsWith('oh_knockdown') ? { lies: liesAt(clip, skins) * dur / (frames - 1) } : {}) }
    baked.set(key, entry)
    return entry
  }
  const slotMap = candidateMap(id)
  const pools = {}
  const states = stateClips(id, planOf(map), have, slotMap)
  // `hover`: the form fights aloft; the rig map's `hover` picks it for a form that also walks. Its battle idle is its hover clip, or its idle if that is one.
  const hover = !!states.fly && (map.hover === true || !GROUNDED.some((c) => have.has(c)))
  if (map.hover && !states.fly) throw new Error(`${id}: the rig map says hover, but there is no fly clip`)
  if (hover) states.hover ??= slotMap.ships ? states.idle.slice(0, 1) : states.fly
  else delete states.hover
  hoverClip = states.hover?.[0] ?? null
  for (const [name, list] of Object.entries(states)) {
    if (name === 'walk' && list[0] === 'idle') console.log(`WARN ${id}: no walk-like clip, so walking plays idle`)
    const names = list.map((_, i) => (i ? `${name}${i + 1}` : name))
    list.forEach((srcClip, i) => {
      const e = bakeClip(srcClip, CANON[name].loop)
      clips[names[i]] = { ...e, src: srcClip, rate: name === 'run' && srcClip === clips.walk.src ? RUN_ALIAS_RATE : name === 'walk' && srcClip === 'run' ? 1 / RUN_ALIAS_RATE : 1 }
    })
    if (list.length > 1) pools[name] = names
  }
  if (sizeScaleErr > SCALE_TOL) throw new Error(`${id}: bones scale by ${sizeScaleErr.toFixed(3)} in a clip, which a quaternion pose cannot carry`)

  // Ground speeds the gait solver measured, in the rig's own units, now metres per second.
  const speeds = {}
  for (const name of ['walk', 'run']) {
    const srcClip = clips[name].src
    let spec = null
    try { spec = srcClip.startsWith('oh_') ? slotSpec(srcClip, slotMap) : tunedSpec(srcClip, map) } catch { spec = null }
    speeds[name] = spec && spec.stride && spec.duty && spec.duration ? ((spec.stride * map.wheelbase) / (spec.duty * spec.duration)) * k : null
  }

  if (clips.run.rate !== 1 && speeds.walk !== null) speeds.run = speeds.walk * clips.run.rate

  // Colour tile: TILE px with PAD px of edge bleed so atlas mips and filtering stay inside the tile. The map goes in texel for texel.
  const dir = path.join(BUILD, id)
  fs.mkdirSync(dir, { recursive: true })
  const raw = path.join(dir, 'src.img')
  const colour = colourBytes(rig, src.material), inner = TILE - 2 * PAD
  const { stamp, px } = boundStamp(id, path.join(workDir(id), 'meshes/0-adaptive.glb'), colour)
  if (px !== inner) throw new Error(`${id}: the built map is ${px}px, and its tile takes ${inner}px`)
  fs.writeFileSync(raw, colour)
  const mg = spawnSync('magick', [
    raw, '-virtual-pixel', 'Edge', '-set', 'option:distort:viewport', `${TILE}x${TILE}-${PAD}-${PAD}`,
    '-filter', 'point', '-distort', 'SRT', '0', '+repage', path.join(dir, 'tile.png'),
  ])
  if (mg.status !== 0) throw new Error(`${id}: magick failed: ${mg.stderr}`)
  fs.rmSync(raw)

  fs.writeFileSync(path.join(dir, 'geo.bin'), geo.buffer())
  fs.writeFileSync(path.join(dir, 'anim.bin'), Buffer.from(Uint16Array.from(anim).buffer))
  const radius = Math.hypot(Math.max(Math.abs(min[0]), Math.abs(max[0])), max[1], Math.max(Math.abs(min[2]), Math.abs(max[2])))
  fs.writeFileSync(path.join(dir, 'meta.json'), JSON.stringify({
    id, tier: form.tier, plan: planOf(map), sizeM: form.sizeM, fit: form.fit, sized: form.sized,
    joints: J, slot, bounds: { min, max, radius }, speeds, clips, pools, ...(clips.fly ? { hover } : {}), ...(hover ? { rise: Math.max(0, rise) } : {}), ...(src.glow ? { glow: src.glow } : {}), lods: lodMeta, mesh: stamp, weightsFixed, restErr,
  }))
  console.log(`${id}: ${planOf(map)} ${form.sizeM}m J${J} lods ${lodMeta.map((l) => l.tris).join('/')} tris, ${baked.size} clips baked, ${(anim.length * 2 / 1024).toFixed(0)} KB anim`)
}

// --- assemble ------------------------------------------------------------------------------------

function assemble() {
  const ids = formIds()
  fs.mkdirSync(OUT, { recursive: true })
  const geo = []
  const anim = []
  let geoAt = 0, animAt = 0
  const forms = {}
  for (const id of ids) {
    const dir = path.join(BUILD, id)
    if (!fs.existsSync(path.join(dir, 'meta.json'))) throw new Error(`${id}: not built -- run --one ${id}`)
    const meta = JSON.parse(fs.readFileSync(path.join(dir, 'meta.json'), 'utf8'))
    const g = fs.readFileSync(path.join(dir, 'geo.bin'))
    const a = fs.readFileSync(path.join(dir, 'anim.bin'))
    const texelBase = animAt / 8
    for (const c of Object.values(meta.clips)) c.start += texelBase
    for (const l of meta.lods) for (const k of ['pos', 'nrm', 'uv', 'jnt', 'wgt', 'idx', 'glw']) if (k in l) l[k] += geoAt
    geo.push(g); anim.push(a)
    geoAt += g.length; animAt += a.length
    delete meta.weightsFixed
    forms[id] = meta
  }
  const rows = Math.ceil(ids.length / ATLAS_COLS)
  const args = ['-size', `${ATLAS_COLS * TILE}x${rows * TILE}`, 'xc:black']
  ids.forEach((id, i) => args.push(path.join(BUILD, id, 'tile.png'), '-geometry', `+${(i % ATLAS_COLS) * TILE}+${Math.floor(i / ATLAS_COLS) * TILE}`, '-composite'))
  const sheet = path.join(BUILD, 'atlas.png')
  const r = spawnSync('magick', [...args, sheet], { maxBuffer: 1 << 26 })
  if (r.status !== 0) throw new Error(`atlas: magick failed: ${r.error?.message ?? r.stderr}`)
  fs.writeFileSync(path.join(OUT, 'atlas.webp'), encodeMap(fs.readFileSync(sheet)))
  fs.writeFileSync(path.join(OUT, 'geo.bin'), Buffer.concat(geo))
  fs.writeFileSync(path.join(OUT, 'anim.bin'), Buffer.concat(anim))
  const texels = animAt / 8
  const animRows = Math.ceil(texels / ANIM_TEXELS_WIDE)
  fs.writeFileSync(path.join(OUT, 'roster.json'), JSON.stringify({
    fps: FPS, atlas: { w: ATLAS_COLS * TILE, h: rows * TILE, tile: TILE, cols: ATLAS_COLS },
    anim: { width: ANIM_TEXELS_WIDE, height: animRows, texels },
    maxJoints: Math.max(...Object.values(forms).map((f) => f.joints)),
    forms,
  }))
  const size = (f) => fs.statSync(path.join(OUT, f)).size
  const total = ['roster.json', 'geo.bin', 'anim.bin', 'atlas.webp'].reduce((s, f) => s + size(f), 0)
  console.log(`assembled ${ids.length} forms: geo ${(size('geo.bin') / 1e6).toFixed(2)} MB, anim ${(size('anim.bin') / 1e6).toFixed(2)} MB, atlas ${(size('atlas.webp') / 1e6).toFixed(2)} MB, json ${(size('roster.json') / 1e3).toFixed(0)} KB, total ${(total / 1e6).toFixed(2)} MB`)
}

// --- cli ----------------------------------------------------------------------------------------------

function runAll(only) {
  const ids = only.length ? only : formIds()
  let peak = 0
  const failed = []
  for (const id of ids) {
    const r = spawnSync('/usr/bin/time', ['-l', process.execPath, '--max-old-space-size=3072', fileURLToPath(import.meta.url), '--one', id], { encoding: 'utf8', maxBuffer: 1 << 26 })
    const rss = Number((r.stderr.match(/(\d+)\s+maximum resident set size/) ?? [])[1] ?? 0)
    peak = Math.max(peak, rss)
    if (rss > RSS_CAP) throw new Error(`${id}: peak RSS ${(rss / 1e9).toFixed(2)} GB is over the 4 GB cap`)
    if (r.status !== 0) { failed.push(id); console.log(`FAIL ${id}: ${r.stderr.split('\n').filter((l) => /Error|error/.test(l)).slice(0, 2).join(' | ')}`) } else process.stdout.write(r.stdout)
  }
  console.log(`peak RSS ${(peak / 1e9).toFixed(2)} GB over ${ids.length} forms`)
  if (failed.length) throw new Error(`${failed.length} forms failed: ${failed.join(' ')}`)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [flag, ...rest] = process.argv.slice(2)
  if (flag === '--one') shipOne(rest[0])
  else if (flag === '--assemble') assemble()
  else if (flag === '--all') { runAll(rest); assemble() }
  else throw new Error('usage: ship-roster.mjs --all [ids...] | --one <id> | --assemble')
}
