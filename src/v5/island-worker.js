// Builds one room of the v5 island at full detail, as the lab does, off the main thread: its mesh clipped to what the room owns and moved to island coordinates.
import { SEED } from '../v2/config.js'
import { loadMacro } from '../v4/macro.js'
import { planGraph } from '../v4/graph.js'
import { ROOM5 } from './room-lab.js'
import { terraRoom } from './terra.js'
import { meshField } from './mesh.js'
import { ownership } from './island.js'

let world = null
onmessage = ({ data }) => build(data).catch((err) => postMessage({ id: data.id, error: err.stack ?? String(err) }))
async function build({ id, seed, rooms }) {
  world ??= loadMacro({ seed: SEED, get: (p) => fetch(p), root: `/world-v3/${SEED}` }).then((macro) => ({ macro, graph: planGraph(macro, { seed, rooms, minExits: ROOM5.minExits, shares: ROOM5.shares }) }))
  const { macro, graph } = await world
  const { lab, field } = terraRoom(graph, macro, id), grid = field.fillGrid(), mesh = meshField(field, grid, { haze: false }), own = ownership(lab)
  const n = field.n, [ox, oz] = lab.room.origin, P = mesh.position, I = mesh.index, index = []
  for (let t = 0; t < I.length; t += 3) {
    const [a, b, c] = [I[t] * 3, I[t + 1] * 3, I[t + 2] * 3]
    const i = Math.round((P[a] + P[b] + P[c]) / 3), j = Math.round((P[a + 2] + P[b + 2] + P[c + 2]) / 3)
    if (own[j * n + i]) index.push(I[t], I[t + 1], I[t + 2])
  }
  for (let v = 0; v < P.length; v += 3) { P[v] += ox; P[v + 2] += oz }
  const out = { id, position: P, normal: mesh.normal, color: mesh.color, index: new Uint32Array(index) }
  postMessage(out, [out.position.buffer, out.normal.buffer, out.color.buffer, out.index.buffer])
}
