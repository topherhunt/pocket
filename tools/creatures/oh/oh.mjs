/**
 * Candidate animations for the roster, solved by OpenHeroes' clip solver (./solver) and packed beside
 * each creature's current ones as `oh_*` clips. See design/44-rig-kit.md "Candidate clips".
 *
 *   node tools/creatures/oh/oh.mjs build <id...>             solve every slot, print faults, write work/<id>/oh.glb
 *   node tools/creatures/oh/oh.mjs sheet <id> [slot,slot]    contact sheet of the clips, one row each, frames left to right
 *        [--view quarter|side|left|front|back|top] [--frames 10] [--size 200] [--from s --to s] [--out file.jpg]
 *   node tools/creatures/oh/oh.mjs show <id>                 the rig, in the words a spec uses
 *
 * creatures/<id>.json: { clips: { oh_idle: "<plan>/<clip>" }, tweaks: { oh_idle: {shallow overrides} },
 * own: { oh_attack: {a whole spec} }, touches: [...] }. A slot is named in `clips` or in `own`, not both.
 * `ships: { fly: ["fly"] }` marks the creature approved: the game plays its slots, and each state named here
 * plays the clips listed instead, a current clip or a slot (../ship-roster.mjs). `candidates: ["oh_attack2"]` names
 * the slots still to be chosen between, which models.html shows and the game leaves out.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { readGlb, writeGlb } from './glb.ts'
import { bakeClip } from './solver/bake.ts'
import { checkBody, readSkin, skinned, worldsAt } from './solver/body-check.ts'
import { swingChains } from './solver/dangle.ts'
import { fitClip, returns } from './solver/fit.ts'
import { diagnose, solveClip } from './solver/gait.ts'
import { tunedSpec } from './solver/library.ts'
import { IDLE_MOTION, motionOf } from './solver/motion.ts'
import { poseClip } from './solver/pose.ts'
import { ragdollClip } from './solver/ragdoll.ts'
import { stir } from './solver/restless.ts'
import { flatTurns } from './solver/wings.ts'
import { bodyFaults, footFaults, restFaults } from './solver/build.ts'
import { drawSheet } from './sheet.mjs'
import { tunedSpec as currentSpec } from '../anim/build.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const WORK = path.join(HERE, '../work')
export const REQUIRED = ['oh_idle', 'oh_attack', 'oh_flinch', 'oh_knockdown']
const LOOPS = /^oh_(idle|walk|run|fly|hover|swim|swimidle|sleep|eat|alert)\d*$/

const rigOf = (id) => path.join(WORK, id, 'rig-fixed.glb')
const recipeFile = (id) => path.join(HERE, 'creatures', `${id}.json`)

/** The rig map with this creature's candidate slots in place of its current clips. */
export function candidateMap(id) {
  const map = JSON.parse(fs.readFileSync(path.join(WORK, id, 'rig-map.json'), 'utf8'))
  if (!fs.existsSync(recipeFile(id))) throw new Error(`no ${recipeFile(id)}`)
  const recipe = JSON.parse(fs.readFileSync(recipeFile(id), 'utf8'))
  for (const k of Object.keys(recipe)) if (!['clips', 'tweaks', 'own', 'touches', 'ships', 'candidates'].includes(k)) throw new Error(`${id}: unknown key "${k}"`)
  const { clips = {}, tweaks = {}, own = {}, touches = [], ships = null, candidates = [] } = recipe
  const slots = [...Object.keys(clips), ...Object.keys(own)]
  for (const s of slots) if (!/^oh_[a-z]+\d*$/.test(s)) throw new Error(`${id}: slot "${s}" is not oh_<name>`)
  for (const s of Object.keys(own)) if (clips[s]) throw new Error(`${id}: ${s} is in both clips and own`)
  for (const s of Object.keys(tweaks)) if (!clips[s]) throw new Error(`${id}: tweaks.${s} tunes no library clip`)
  for (const s of candidates) if (!slots.includes(s)) throw new Error(`${id}: candidates names ${s}, which it has no clip for`)
  const missing = REQUIRED.filter((s) => !slots.includes(s))
  if (!slots.includes('oh_walk') && !slots.includes('oh_fly')) missing.push('oh_walk or oh_fly')
  if (missing.length) throw new Error(`${id}: no ${missing.join(', ')}`)
  const idle = map.wings && map.clips.includes('idle') ? currentSpec('idle', map) : {}
  const wingRest = { spread: idle.wingSpread ?? 0, sweep: idle.wingSweep ?? 0, tuck: idle.wingTuck ?? 0 }
  const flat = map.wings ? flatTurns(rigOf(id), map) : {}
  return {
    ...map,
    ...(map.wings ? { wings: map.wings.map((w) => ({ ...w, flat: flat[w.id] })) } : {}),
    styles: undefined,
    clips: slots,
    extraClips: { ...own, ...Object.fromEntries(Object.entries(clips).map(([s, as]) => [s, { as }])) },
    clipTweaks: tweaks,
    touches,
    ships,
    candidates,
    ...(map.wings && !map.wings.some((w) => w.fold) ? { wingRest } : {}),
  }
}

/** A library spec names the legs of its plan's usual body: drop those this one lacks, and give an extra pair the part of the pair two in front. */
function fitLegs(spec, map) {
  const ids = map.legs.map((l) => l.id)
  const part = (group) => {
    if (!group) return group
    const out = Object.fromEntries(Object.entries(group).filter(([k]) => k === 'all' || ids.includes(k)))
    for (const id of ids) {
      const m = /^leg(\d+)(Left|Right)$/.exec(id)
      const from = m && Number(m[1]) > 4 && `leg${m[1] - 2}${m[2]}`
      if (from && !(id in group) && from in group) out[id] = group[from]
    }
    return out
  }
  return {
    ...spec,
    ...(spec.phases ? { phases: part(spec.phases) } : {}),
    ...(spec.legHold ? { legHold: part(spec.legHold) } : {}),
    ...(spec.unweighted ? { unweighted: ids.filter((id) => id in part(Object.fromEntries(spec.unweighted.map((u) => [u, 1])))) } : {}),
    ...(spec.keys ? { keys: spec.keys.map((k) => (k.pose?.legs ? { ...k, pose: { ...k.pose, legs: part(k.pose.legs) } } : k)) } : {}),
  }
}

export function solveSlot(id, slot, map) {
  const source = rigOf(id)
  const read = (name) => { const s = tunedSpec(name, map); return map.extraClips[name]?.as ? fitLegs(s, map) : s }
  const spec = read(slot)
  const solve = (s) => (s.kind !== 'pose' ? solveClip(source, map, s) : s.fit ? fitClip(source, map, s) : poseClip(source, map, s))
  const ragdoll = spec.kind === 'ragdoll' ? ragdollClip(source, map, spec, spec.ragdoll.from ? solve(read('oh_idle')) : null) : null
  const ending = LOOPS.test(slot) ? 'loop' : returns(spec) ? 'return' : 'stay'
  const solved = stir(swingChains(ragdoll ?? solve(spec), map, ending), map, ending, spec)
  return { spec, solved, ending, ragdoll }
}

/** The longest a clip may go with no point of the skin moving `slow` heights a second, in seconds: it reads as stone. A sleeper only breathes. */
const FREEZE = { slow: 0.05, most: 0.2 }, FREEZE_ASLEEP = { slow: 0.02, most: 0.6 }

/** The longest such stretch of a solved clip, or null if none outlasts `most`. */
function frozenIn(id, solved, height, { slow, most }) {
  const { times } = solved, skin = readSkin(rigOf(id))
  const pose = (i) => { const w = worldsAt(solved, i); return Float32Array.from(skinned(skin, (j) => w.get(j))) }
  let worst = null, from = 0, last = pose(0)
  for (let i = 1; i < times.length; i++) {
    const now = pose(i), far = slow * height * (times[i] - times[i - 1])
    let moves = false
    for (let k = 0; k < now.length && !moves; k += 3) moves = Math.hypot(now[k] - last[k], now[k + 1] - last[k + 1], now[k + 2] - last[k + 2]) > far
    if (moves) from = i
    else if (times[i] - times[from] > (worst?.long ?? most)) worst = { t: times[from], long: times[i] - times[from] }
    last = now
  }
  return worst
}

/** The loop a creature fights in, which its combat clips leave from and come back to: its hover, or its idle. */
const stances = new Map()
function stanceOf(id, map) {
  if (!stances.has(id)) {
    const slot = !map.hover ? 'oh_idle' : map.clips.includes('oh_hover') ? 'oh_hover' : map.ships?.hover?.[0] ?? 'oh_idle'
    stances.set(id, { slot, solved: solveSlot(id, slot, map).solved })
  }
  return stances.get(id)
}
const COMBAT = /^oh_(attack|flinch|knockdown)\d*$/
/** How far, in heights, the mean point of the skin may stand from the nearest frame of the stance as a combat clip begins or ends. */
const OFF_STANCE = 0.12

/** How far a combat clip's first and last frames are from its creature's stance, in heights. */
export function stanceGap(id, map, solved) {
  const skin = readSkin(rigOf(id)), pose = (s, i) => { const w = worldsAt(s, i); return Float32Array.from(skinned(skin, (j) => w.get(j))) }
  const { slot, solved: loop } = stanceOf(id, map)
  const frames = loop.times.map((_, i) => pose(loop, i))
  const gap = (a) => Math.min(...frames.map((b) => { let d = 0; for (let k = 0; k < a.length; k += 3) d += Math.hypot(a[k] - b[k], a[k + 1] - b[k + 1], a[k + 2] - b[k + 2]); return d / (a.length / 3) / map.height }))
  return { slot, start: gap(pose(solved, 0)), end: gap(pose(solved, solved.times.length - 1)) }
}

function faultsOf(id, slot, map, { spec, solved, ending, ragdoll }) {
  const stats = diagnose(solved)
  if (ragdoll) stats.penetration = ragdoll.sunk
  const body = checkBody(rigOf(id), solved, map)
  const bad = [...footFaults(spec, stats), ...bodyFaults(slot, body, map), ...(ending === 'stay' ? restFaults(spec, body, map) : [])]
  const mm = (v) => `${Math.round(v * 1000)}mm`
  const h = map.height
  // A clip that comes back to standing ends with whatever the mesh itself has under its soles; a limp body rests on its trunk, over its stray points.
  const under = body.under.depth - (ending === 'stay' ? 0 : Math.max(0, -body.restsAt))
  if (under > (spec.fit?.limp ? 0.12 : 0.05) * h) bad.push(`UNDER ${mm(under)} below ground at ${body.under.t.toFixed(2)}s`)
  if (!LOOPS.test(slot)) {
    const off = Math.max(...[...solved.tracks.values()].map((q) => 2 * Math.acos(Math.min(1, Math.abs([0, 1, 2, 3].reduce((m, k) => m + q[k] * q[q.length - 4 + k], 0))))))
    if (off > 0.1) bad.push(`ENDS ${off.toFixed(2)} rad off the pose it began in`)
  }
  if (COMBAT.test(slot)) {
    const { slot: stance, start, end } = stanceGap(id, map, solved)
    if (Math.max(start, end) > OFF_STANCE) bad.push(`STANCE begins ${start.toFixed(2)} and ends ${end.toFixed(2)} heights off ${stance}`)
  }
  const still = frozenIn(id, solved, map.height, slot === 'oh_sleep' ? FREEZE_ASLEEP : FREEZE)
  if (still) bad.push(`FROZEN ${still.long.toFixed(2)}s from ${still.t.toFixed(2)}s`)
  if (slot === 'oh_idle') {
    const motion = motionOf(rigOf(id), solved)
    if (motion < IDLE_MOTION) bad.push(`STILL ${(motion * 100).toFixed(1)}% of the picture moves, under ${IDLE_MOTION * 100}%`)
  }
  return bad
}

/** The packed rig (texture, glow mask and all) without its animations, for the candidates to be added to. */
function bareRig(id) {
  const { json, bin } = readGlb(path.join(WORK, id, 'rigged.glb'))
  const used = new Set()
  for (const m of json.meshes) for (const p of m.primitives) for (const a of [p.indices, ...Object.values(p.attributes)]) used.add(a)
  for (const s of json.skins) used.add(s.inverseBindMatrices)
  const parts = []
  let at = 0
  const views = []
  const moved = new Map()
  const view = (i) => {
    if (!moved.has(i)) {
      const { byteOffset = 0, byteLength, buffer: _b, ...rest } = json.bufferViews[i]
      moved.set(i, views.length)
      views.push({ buffer: 0, byteOffset: at, byteLength, ...rest })
      const pad = Buffer.alloc((4 - (byteLength % 4)) % 4)
      parts.push(bin.subarray(byteOffset, byteOffset + byteLength), pad)
      at += byteLength + pad.length
    }
    return moved.get(i)
  }
  const accessors = []
  const index = new Map([...used].map((i) => { accessors.push({ ...json.accessors[i], bufferView: view(json.accessors[i].bufferView) }); return [i, accessors.length - 1] }))
  for (const m of json.meshes) for (const p of m.primitives) {
    p.indices = index.get(p.indices)
    for (const k of Object.keys(p.attributes)) p.attributes[k] = index.get(p.attributes[k])
  }
  for (const s of json.skins) s.inverseBindMatrices = index.get(s.inverseBindMatrices)
  for (const im of json.images ?? []) im.bufferView = view(im.bufferView)
  Object.assign(json, { accessors, bufferViews: views, animations: [] })
  return { json, parts, size: () => at, push: (bytes) => { views.push({ buffer: 0, byteOffset: at, byteLength: bytes.length }); parts.push(bytes); at += bytes.length; return views.length - 1 } }
}

function build(id) {
  const map = candidateMap(id)
  const rig = bareRig(id)
  const tmp = path.join(os.tmpdir(), `oh-${process.pid}.glb`)
  let faults = 0
  for (const slot of map.clips) {
    const clip = solveSlot(id, slot, map)
    const bad = faultsOf(id, slot, map, clip)
    faults += bad.length
    const { solved } = clip
    bakeClip({ source: rigOf(id), out: tmp, name: slot, times: solved.times, tracks: solved.tracks, root: solved.root, rootTranslations: solved.rootTranslations, scales: solved.scales, reaches: solved.reaches, slides: solved.slides })
    const a = readGlb(tmp)
    const anim = a.json.animations[0]
    const seen = new Map()
    const take = (i) => {
      if (!seen.has(i)) {
        const acc = a.json.accessors[i], v = a.json.bufferViews[acc.bufferView]
        rig.json.accessors.push({ ...acc, bufferView: rig.push(Buffer.from(a.bin.subarray(v.byteOffset, v.byteOffset + v.byteLength))) })
        seen.set(i, rig.json.accessors.length - 1)
      }
      return seen.get(i)
    }
    rig.json.animations.push({
      name: slot,
      samplers: anim.samplers.map((s) => ({ ...s, input: take(s.input), output: take(s.output) })),
      channels: anim.channels.map((c) => {
        const node = rig.json.nodes.findIndex((n) => n.name === a.json.nodes[c.target.node].name)
        if (node < 0) throw new Error(`${slot} drives a joint rigged.glb does not have`)
        return { ...c, target: { ...c.target, node } }
      }),
    })
    const from = map.extraClips[slot].as ?? 'own'
    console.log(`${id} ${slot.padEnd(13)} ${solved.times.at(-1).toFixed(2)}s ${from}${bad.length ? `  !! ${bad.join('; ')}` : ''}`)
  }
  fs.rmSync(tmp)
  const bin = Buffer.concat(rig.parts)
  rig.json.buffers = [{ byteLength: bin.length }]
  const out = path.join(WORK, id, 'oh.glb')
  writeGlb(`${out}.tmp`, rig.json, bin)
  fs.renameSync(`${out}.tmp`, out)
  console.log(`${id}: ${map.clips.length} clips, ${faults} faults, ${Math.round(fs.statSync(out).size / 1024)} KB`)
  return faults
}

function show(id) {
  const map = JSON.parse(fs.readFileSync(path.join(WORK, id, 'rig-map.json'), 'utf8'))
  const chain = (l) => `${l.id}${l.side ? ` side ${l.side}` : ''}: ${l.chain.join(' ')}${l.restFoot ? `, foot at ${l.restFoot.join(',')}` : ''}`
  console.log(`${id}: ${map.plan}, height ${map.height}, wheelbase ${map.wheelbase}, ground ${map.ground}${map.faceYaw ? `, faceYaw ${map.faceYaw}` : ''}${map.perch ? `, perch ${JSON.stringify(map.perch)}` : ''}`)
  for (const k of ['spine', 'head', 'tail']) console.log(`  ${k}: ${map[k].join(' ')}`)
  for (const k of ['legs', 'arms', 'wings']) if (map[k]?.length) console.log(`  ${k}:\n    ${map[k].map(chain).join('\n    ')}`)
  for (const k of ['extraHeads', 'extraTails', 'ripple']) if (map[k]) console.log(`  ${k}: ${map[k].length} chains`)
  console.log(`  current clips: ${map.clips.join(' ')}`)
  console.log(`  current styles ${JSON.stringify(map.styles ?? {})} tweaks ${JSON.stringify(map.clipTweaks ?? {})}`)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [cmd, ...rest] = process.argv.slice(2)
  const args = [], opt = {}
  for (let i = 0; i < rest.length; i++) rest[i].startsWith('--') ? (opt[rest[i].slice(2)] = rest[++i]) : args.push(rest[i])
  if (cmd === 'build' && args.length) {
    let bad = 0
    for (const id of args) bad += build(id)
    if (bad) process.exitCode = 2
  } else if (cmd === 'sheet' && args.length) {
    const [id, slots] = args
    const map = candidateMap(id)
    const rows = (slots ? slots.split(',').map((s) => (s.startsWith('oh_') ? s : `oh_${s}`)) : map.clips).map((slot) => {
      if (!map.clips.includes(slot)) throw new Error(`${id} has no ${slot}`)
      return { label: slot, solved: solveSlot(id, slot, map).solved }
    })
    const out = opt.out ?? path.join(WORK, id, 'oh-sheet.jpg')
    drawSheet(rigOf(id), rows, { ...opt, out })
    console.log(out)
  } else if (cmd === 'show' && args.length) args.forEach(show)
  else { console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('*/')[0]); process.exitCode = 1 }
}
