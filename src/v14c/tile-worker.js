// Builds v14 tiles off the main thread for the viewer. { bake, seed, layer, necks, plains, fills, sculpt } makes that bake's plan (the plans of one seed share a world) and answers { bake, sig }; each { id, bake, x, z, size, res } answers { id, buf, ymin, ymax, tris }, or { id } alone for open sea.
import { makePlan } from './plan.js'
import { makeWorld } from './world.js'
import { buildTile } from './tile.js'

const plans = new Map(), worlds = new Map()
onmessage = (e) => {
  const m = e.data
  if (m.seed !== undefined) {
    if (!worlds.has(m.seed)) worlds.set(m.seed, makeWorld(m.seed))
    const plan = makePlan(m.seed, { layer: m.layer, world: worlds.get(m.seed), sculpt: m.sculpt })
    plan.necks = m.necks; plan.plains = m.plains; plan.fills.push(...m.fills)
    plans.set(m.bake, plan)
    postMessage({ bake: m.bake, sig: plan.sig })
    return
  }
  const t = buildTile(plans.get(m.bake), m.x, m.z, m.size, m.res)
  if (t) postMessage({ id: m.id, buf: t.buf, ymin: t.ymin, ymax: t.ymax, tris: t.tris }, [t.buf])
  else postMessage({ id: m.id })
}
