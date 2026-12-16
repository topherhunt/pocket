// Builds v12 tiles off the main thread for the viewer. { bake, seed, layer, necks, plains, tunnels, arches, lift, tracks } makes that bake's plan (the plans of one seed share a world; lift is the URL of its Δ, lift.js; tracks the URL of its worn stretches, x0, z0, x1, z1 each) and answers { bake, sig }; each { id, bake, x, z, size, res } answers { id, buf, ymin, ymax, tris }, or { id } alone for open sea.
import { makePlan } from './plan.js'
import { makeWorld } from './world.js'
import { buildTile } from './tile.js'
import { readLift } from './lift.js'

const plans = new Map(), worlds = new Map()
let queue = Promise.resolve()
onmessage = (e) => { queue = queue.then(() => handle(e.data)) }
async function handle(m) {
  if (m.seed !== undefined) {
    if (!worlds.has(m.seed)) worlds.set(m.seed, makeWorld(m.seed))
    const world = worlds.get(m.seed)
    if (m.lift) {
      const got = await fetch(m.lift)
      if (!got.ok) throw new Error(`no Δ at ${m.lift}`)
      world.lift(m.layer, readLift(await got.arrayBuffer()))
    }
    const plan = makePlan(m.seed, { layer: m.layer, world })
    plan.necks = m.necks; plan.plains = m.plains; plan.tunnels = m.tunnels; plan.arches = m.arches
    if (m.tracks) {
      const got = await fetch(m.tracks)
      if (!got.ok) throw new Error(`no tracks at ${m.tracks}`)
      plan.tracks = new Float32Array(await got.arrayBuffer())
    }
    plans.set(m.bake, plan)
    postMessage({ bake: m.bake, sig: plan.sig })
    return
  }
  const t = buildTile(plans.get(m.bake), m.x, m.z, m.size, m.res)
  if (t) postMessage({ id: m.id, buf: t.buf, ymin: t.ymin, ymax: t.ymax, tris: t.tris }, [t.buf])
  else postMessage({ id: m.id })
}
