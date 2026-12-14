// Builds v11 tiles off the main thread for the viewer. First message { seed, layer, necks, plains } makes the plan and answers { sig }; each { id, x, z, size, res } after it answers { id, buf, ymin, ymax, tris }, or { id } alone for open sea.
import { makePlan } from './plan.js'
import { buildTile } from './tile.js'

let plan
onmessage = (e) => {
  const m = e.data
  if (m.seed !== undefined) { plan = makePlan(m.seed, { layer: m.layer }); plan.necks = m.necks; plan.plains = m.plains; postMessage({ sig: plan.sig }); return }
  const t = buildTile(plan, m.x, m.z, m.size, m.res)
  if (t) postMessage({ id: m.id, buf: t.buf, ymin: t.ymin, ymax: t.ymax, tris: t.tris }, [t.buf])
  else postMessage({ id: m.id })
}
