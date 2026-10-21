/**
 * Write tail-lift keys into a tailed people's rig, so its tail clears the floor in the human clips.
 *
 *   node tools/peoples/tail-lift.mjs [<id> ...]   (default: every id below), then `rig-kit.mjs clips <id>` and `pack <id>`
 *
 * The human library has no tail keys, so each pose clip that lowers the root is copied into the rig's
 * `extraClips` with a tail pitch at every key: `base`, plus `drop` per 0.1 of root lift lost, or `lie` once
 * the root tips back past 0.5 rad (lying, where the tail curls forward off the bed edge). The `-out` clips
 * reverse these copies. The copies don't follow later library edits: rerun this after one. Gaits take `tailPitch` in `clipTweaks`.
 */

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const CREATURES = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'creatures')
const POSES = ['sit-in', 'sit-idle', 'eat-in', 'eat-idle', 'gather', 'cower-in', 'cower-idle', 'lie-in', 'lie-idle', 'ride', 'ride-idle', 'recoil']
const MIREFOLK = { base: 0.15, drop: 0.5, lie: -2.4, gait: { idle: 0.15, walk: 0.3, run: 0.6, 'run-carry': 0.6 } }
const LIFTS = {
  'mirefolk-male-a': MIREFOLK,
  'mirefolk-female-a': MIREFOLK,
  'windsworn-male-a': { base: 0, drop: 0.2, lie: -1.2, gait: {} },
}

const ids = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(LIFTS)
for (const id of ids) {
  const p = LIFTS[id]
  if (!p) throw new Error(`${id}: no tail lift defined`)
  const file = path.join(CREATURES, 'rigs', `${id}.json`)
  const rig = JSON.parse(fs.readFileSync(file, 'utf8'))
  if (!rig.tail?.length) throw new Error(`${id}: rig has no tail chain`)
  rig.extraClips = Object.fromEntries(POSES.map((clip) => {
    const spec = JSON.parse(fs.readFileSync(path.join(CREATURES, 'anim', 'clips', 'human', `${clip}.json`), 'utf8'))
    for (const k of spec.keys) {
      const root = k.pose.root ?? {}
      const pitch = (root.pitch ?? 0) < -0.5 ? p.lie : p.base + p.drop * Math.max(0, -(root.lift ?? 0)) * 10
      k.pose.tail = { ...k.pose.tail, pitch: Math.round(pitch * 1000) / 1000 }
    }
    return [clip, spec]
  }))
  rig.clipTweaks ??= {}
  for (const [clip, v] of Object.entries(p.gait)) rig.clipTweaks[clip] = { ...rig.clipTweaks[clip], tailPitch: v }
  fs.writeFileSync(file, `${JSON.stringify(rig, null, 2)}\n`)
  console.log(`${id}: ${POSES.length} pose clips, ${Object.keys(p.gait).length} gait tweaks`)
}
