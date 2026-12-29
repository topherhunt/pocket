// Holds each creature's grazing and sleeping clips to the ground: a grazer's head comes down to it, a sleeper's
// head rests on it (design/pocket/00-requirements.md, creature animations). Measured on the skin, as solved from
// the recipes in tools/creatures/oh; the rigs are gitignored, so a creature not on disk is counted and skipped.
//
//   node scripts/check-anim-ground.mjs [2/5]      (the second fifth of the creatures; with no part, all five side by side)

import { spawn } from 'node:child_process'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import { candidateMap, solveSlot } from '../tools/creatures/oh/oh.mjs'
import { below, readSkin, skinned, worldsAt } from '../tools/creatures/oh/solver/body-check.ts'

const REACH = 0.16 // how far short of the ground a head may stay, and
const SUNK = 0.25 // how far into it a head may go, of the head's longest side
const RESTS = 0.3 // a sleeper's head is over the ground by no more than this

const BIRD = 'tucks its head on its back'
// Clips whose head is meant to stay up, by slot and then by creature or plan.
const HANDS = 'its hands bring the food up to its mouth'
const UP = {
  oh_eat: { lumenbell: 'its tendrils gather its food off the ground', glassclaw: 'its pincers feed its mouth off the ground', mirebastion: 'its face is in its shell; the pincers pick', mudnip: 'its face is in its shell; the pincers pick', sandhydra: 'one head eats while two keep watch', dunemaw: 'it eats with its head under the ground', gravelfist: HANDS, gulletbloom: HANDS, mawgarden: HANDS, chitter: HANDS, strangler: HANDS, bloomsloth: HANDS },
  oh_sleep: { bird: BIRD, sandhydra: 'one head sleeps while two keep watch', hoodoo: 'a stone pillar', gravelfist: 'its chin is on its folded arms', gulletbloom: 'it lies on its back', pitcherjaw: 'a rooted pitcher', greatcoil: 'its chin is on its own coil', pebblekin: 'its head is drawn into its shell', mirebastion: 'its face is in its shell', mudnip: 'its face is in its shell', glassclaw: 'its head is a stub on top of a body that lies flat' },
}

if (!process.argv[2]) {
  const runs = [1, 2, 3, 4, 5].map((k) => new Promise((done) => spawn(process.execPath, [fileURLToPath(import.meta.url), `${k}/5`], { stdio: 'inherit' }).on('close', done)))
  process.exit((await Promise.all(runs)).some((code) => code !== 0) ? 1 : 0)
}
const [part, parts] = process.argv[2].split('/').map(Number)
const root = new URL('../tools/creatures/', import.meta.url).pathname
const ids = fs.readdirSync(`${root}oh/creatures`).map((f) => f.replace('.json', '')).sort().filter((_, i) => i % parts === part - 1)
let failures = 0, held = 0, absent = 0
const fail = (s) => { failures++; console.log(` FAIL  ${s}`) }

for (const id of ids) {
  const rig = `${root}work/${id}/rig-fixed.glb`
  if (!fs.existsSync(rig)) { absent++; continue }
  const map = candidateMap(id), skin = readSkin(rig)
  for (const slot of ['oh_eat', 'oh_sleep']) {
    if (!map.extraClips[slot] || UP[slot][id] || UP[slot][map.plan]) continue
    const { solved } = solveSlot(id, slot, map), k = solved.skel
    const head = k.joints.find((j) => k.name(j) === map.head.at(-1))
    if (head === undefined) throw new Error(`${id}: no head joint ${map.head.at(-1)}`)
    const owned = below(k, head), verts = skin.owner.flatMap((j, v) => (owned.has(j) ? [v] : []))
    const bind = skinned(skin, (j) => k.world(j))
    const long = Math.max(...[0, 1, 2].map((a) => { const o = verts.map((v) => bind[v * 3 + a]); return Math.max(...o) - Math.min(...o) }))
    let low = Infinity, high = -Infinity
    for (let i = 0; i < solved.times.length; i += slot === 'oh_sleep' ? 6 : 1) {
      const worlds = worldsAt(solved, i), at = skinned(skin, (j) => worlds.get(j))
      const y = verts.reduce((m, v) => Math.min(m, at[v * 3 + 1]), Infinity) / long
      low = Math.min(low, y); high = Math.max(high, y)
    }
    held++
    const pct = (x) => `${(100 * x).toFixed(0)}%`
    if (process.env.VERBOSE) console.log(`${slot} ${id} ${pct(low)}..${pct(high)}`)
    if (slot === 'oh_eat' && low > REACH) fail(`${id} grazes with its head ${pct(low)} of a head's length off the ground`)
    if (slot === 'oh_sleep' && high > RESTS) fail(`${id} sleeps with its head ${pct(high)} of a head's length off the ground`)
    if (low < -SUNK) fail(`${id} puts its head ${pct(-low)} of its length into the ground (${slot})`)
  }
}
if (!held && !absent) throw new Error('check-anim-ground: no creatures')
console.log(`${failures ? `${failures} failed` : '  ok  '} ${held} grazing and sleeping clips reach the ground and stay out of it${absent ? `; ${absent} creatures have no rig on disk` : ''}`)
process.exit(failures ? 1 : 0)
