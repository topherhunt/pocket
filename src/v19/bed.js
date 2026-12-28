// Under the sea: its bed (scripts/v19-bed.mjs), drawn only while the camera is down there, by the land's own rule of levels (pick.js), and the water's murk (design/pocket/26-terrain-v19.md, "The sea's bed").
import THREE from '../three-instance.js'
import { makePick } from './pick.js'

const REACH = 1400, SHORE = 6 // how far (m) the bed is drawn: the murk has taken it by there; and how far above the sea one may be in a river that runs out over it and still see it
/** The murk, for a fragment shader: a point seen through `far` metres of water; and the colour of the water along direction d. */
export const MURK = /* glsl */ `
  vec3 murk(vec3 d) { return mix(vec3(0.01, 0.075, 0.13), vec3(0.09, 0.36, 0.46), smoothstep(-0.5, 0.7, d.y)); }
  vec3 sunk(vec3 c, vec3 ray) { float far = length(ray); return mix(murk(ray / max(far, 1e-3)), c * vec3(0.75, 0.95, 1.0), exp(-far / 320.0)); }
`

/** url: the baked bed; material: the land's, for the bed. -> { group, finest: the nearest level's tiles, pick(p, under): what is drawn from p, as makePick's; under: whether that is under water }. */
export async function makeBed({ url, material }) {
  const r = await fetch(url)
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}. Bake it: node scripts/v19-bed.mjs`)
  const raw = await r.arrayBuffer(), size = new Uint32Array(raw, 0, 1)[0], index = JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 4, size))), { tiles } = index, land = raw.slice(4 + size)
  const group = new THREE.Group(), pack = { group, material, backs: material, index, rock: { index } }, pick = makePick({ ...index, far: [] }), off = (t, p) => Math.hypot(Math.max(t.x - p.x, 0, p.x - t.x - t.s), Math.max(t.z - p.z, 0, p.z - t.z - t.s))
  for (const t of tiles) Object.assign(t, { land, pack, back: true })
  return {
    group, finest: tiles.filter((t) => index.levels[t.l].near === 0),
    pick: (p, under) => (under && p.y < SHORE ? pick(p.x, p.y, p.z, 1, Infinity).filter(([t]) => off(t, p) < REACH) : []),
  }
}
