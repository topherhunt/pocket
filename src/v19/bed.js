// Under the sea: its bed (scripts/v19-bed.mjs), drawn only while the camera is down there, by the land's own rule of levels (pick.js), with the water's murk and the bright underside of its surface (design/pocket/26-terrain-v19.md, "The sea's bed").
import THREE from '../three-instance.js'
import { makePick } from './pick.js'

const REACH = 1400 // how far (m) the bed is drawn: the murk has taken it by there
/** The murk, for a fragment shader: a point seen through `far` metres of water; and the colour of the water along direction d. */
export const MURK = /* glsl */ `
  vec3 murk(vec3 d) { return mix(vec3(0.01, 0.075, 0.13), vec3(0.09, 0.36, 0.46), smoothstep(-0.5, 0.7, d.y)); }
  vec3 sunk(vec3 c, vec3 ray) { float far = length(ray); return mix(murk(ray / max(far, 1e-3)), c * vec3(0.75, 0.95, 1.0), exp(-far / 320.0)); }
`

/** url: the baked bed; glsl: the viewer's (`tone`); material: the land's, for the bed. -> { group, finest: the nearest level's tiles, update(p) -> whether p is under water, pick(p): what is drawn from there, as makePick's }. */
export async function makeBed({ url, glsl, material }) {
  const r = await fetch(url)
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}. Bake it: node scripts/v19-bed.mjs`)
  const raw = await r.arrayBuffer(), size = new Uint32Array(raw, 0, 1)[0], index = JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 4, size))), { tiles } = index, land = raw.slice(4 + size)
  const group = new THREE.Group(), pack = { group, material, backs: material, index, rock: { index } }, pick = makePick({ ...index, far: [] }), off = (t, p) => Math.hypot(Math.max(t.x - p.x, 0, p.x - t.x - t.s), Math.max(t.z - p.z, 0, p.z - t.z - t.s))
  for (const t of tiles) Object.assign(t, { land, pack, back: true })
  const roof = new THREE.Mesh(new THREE.PlaneGeometry(16000, 16000).rotateX(Math.PI / 2), new THREE.ShaderMaterial({
    vertexShader: /* glsl */ `varying vec3 vRay; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vRay = w.xyz - cameraPosition; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `varying vec3 vRay; ${glsl} ${MURK} void main() { gl_FragColor = vec4(tone(sunk(mix(vec3(0.12, 0.42, 0.52), vec3(0.55, 0.85, 0.9), smoothstep(0.55, 0.95, normalize(vRay).y)), vRay)), 1.0); }`,
  }))
  group.add(roof); group.visible = false
  return {
    group, finest: tiles.filter((t) => index.levels[t.l].near === 0),
    pick: (p) => (p.y < 0 ? pick(p.x, p.y, p.z, 1, Infinity).filter(([t]) => off(t, p) < REACH) : []),
    update(p) {
      if ((group.visible = p.y < 0)) roof.position.set(p.x, 0, p.z)
      return group.visible
    },
  }
}
