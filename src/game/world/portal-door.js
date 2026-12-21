// A portal's stone door and the view it gives way to (design/pocket/architecture/old-ones.md "Opening"). The shipped mesh is one shape; `splitPortal` parts the recessed door slab from the frame so that the door alone changes. No geometry moves: the door's own pixels turn from stone to a cube capture of the other plane, looked up by view direction alone, so the raised seal leaves no trace in it.

/** The mesh is its own unit, PORTAL_M tall. */
export const PORTAL_M = 4.6
/** The door slab with its seal lies within this of the mesh's middle plane, front and back; the frame stands proud of it. */
const DOOR_Z = 0.064
/** The opening in the mesh's units: half width, the height the slopes start at, and the peak. */
const OPENING = { half: 0.19, shoulder: 0.17, peak: 0.36 }
/** The middle of the seal, where the stone starts to go. */
export const SEAL = [0, -0.11]
/** The two symbols, one in each half of the seal, element on the left from either side: each `size` square, `x` from the split, `z` from the middle plane. */
export const SYMBOL = { size: 0.078, x: 0.0405, z: 0.0605 }

/** `geometry` (indexed) as { frame, door }, two geometries on the same vertices. */
export function splitPortal(geometry) {
  const p = geometry.getAttribute('position'), index = geometry.getIndex().array, parts = { frame: [], door: [] }
  for (let t = 0; t < index.length; t += 3) {
    const tri = [index[t], index[t + 1], index[t + 2]]
    const door = tri.every((v) => Math.abs(p.getZ(v)) < DOOR_Z && Math.abs(p.getX(v)) < OPENING.half + 0.02 && p.getY(v) < OPENING.peak + 0.02 - Math.max(0, Math.abs(p.getX(v)) - 0.01))
    parts[door ? 'door' : 'frame'].push(...tri)
  }
  return Object.fromEntries(Object.entries(parts).map(([k, tris]) => {
    if (tris.length === 0) throw new Error(`splitPortal: no triangles in the ${k}`)
    const g = geometry.clone()
    g.setIndex(tris)
    return [k, g]
  }))
}

// How far the change has come at a point: under 0 is stone still, over 0 the view. It spreads from the seal in uneven pieces.
const FRONT = /* glsl */`
float shard(vec2 p) {
  p += 0.35 * sin(p.yx * 2.3 + 1.7) + 0.16 * sin(p.yx * 6.1);
  vec2 q = vec2(p.x + p.y * 0.55, p.y * 0.9 - p.x * 0.3), c = floor(q), f = q - c;
  c += f.x > f.y ? 0.37 : 0.0;
  return fract(sin(dot(c, vec2(127.1, 311.7))) * 43758.5453);
}
float gone(vec2 p, float open) {
  return open * 1.25 - distance(p, vec2(${SEAL.join(', ')})) - 0.11 * shard(p * 9.0) - 0.03 * shard(p * 31.0) - 0.1;
}`
const VIEW = /* glsl */`
vec3 otherPlane(vec3 p, vec3 look, float t) {
  vec2 ripple = vec2(sin(p.y * 34.0 + t * 1.6 + 1.5 * sin(p.x * 17.0 - t * 0.8)), sin(p.x * 29.0 - t * 1.3 + 1.5 * sin(p.y * 15.0 + t)));
  vec3 dir = normalize(look) + vec3(ripple * 0.012, 0.0);
  vec3 seen = textureCube(plane, vec3(planeFlip * dir.x, dir.yz)).rgb;
  float rim = min(${OPENING.half} - abs(p.x), (${OPENING.peak} - p.y - abs(p.x)) * 0.707);
  return seen * (1.0 + 0.1 * ripple.x * ripple.y) + vec3(0.16, 0.05, 0.42) * smoothstep(0.07, 0.0, rim + 0.012 * ripple.x);
}`

/** The Old Ones' own light: their maps' alpha is 1 on plain stone and 0.5 where it glows (tools/mesh/adaptive/stamp.mjs glowMask). */
const GLOW = 'totalEmissiveRadiance += diffuseColor.rgb * (1.0 - diffuseColor.a);'

/** The frame's material, which never changes. */
export function frameMaterial(THREE, map) {
  const m = new THREE.MeshLambertMaterial({ map })
  m.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', GLOW) }
  return m
}

/**
 * The uniforms one portal's door and symbols share: `open` 0 shut to 1 open, `time` in seconds, `plane` the capture, `flare` the glow's boost.
 * A capture drawn by a CubeCamera reads as it is; one loaded from six pictures is mirrored in x.
 */
export const doorUniforms = (plane) => ({ open: { value: 0 }, time: { value: 0 }, flare: { value: 0 }, plane: { value: plane }, planeFlip: { value: plane.isRenderTargetTexture ? 1 : -1 } })

const VARY = 'varying vec3 vAt;\nvarying vec3 vLook;\n'
const PLACE = 'vAt = position;\nvLook = (modelMatrix * vec4(position, 1.0)).xyz - cameraPosition;\n'

/** The door while it is stone and while it goes. */
export function doorMaterial(THREE, map, uniforms) {
  const m = new THREE.MeshLambertMaterial({ map })
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms)
    s.vertexShader = VARY + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n${PLACE}`)
    s.fragmentShader = `${VARY}uniform float open, time, flare, planeFlip;\nuniform samplerCube plane;\n${FRONT}${VIEW}\n` + s.fragmentShader
      .replace('#include <emissivemap_fragment>', GLOW.replace('(1.0', '(1.0 + 4.0 * flare) * (1.0'))
      .replace('#include <opaque_fragment>', `if (open > 0.0) {
        float g = gone(vAt.xy, open) + 0.25 * (diffuseColor.g - 0.15);   // the pale grain goes first
        outgoingLight = g > 0.0 ? otherPlane(vAt, vLook, time) : outgoingLight;
        outgoingLight += vec3(0.75, 0.32, 1.3) * smoothstep(0.022, 0.0, abs(g));
      }
      #include <opaque_fragment>`)
  }
  return m
}

/** The door once open: the view alone, unlit, one texture read a pixel. */
export function openMaterial(THREE, uniforms) {
  return new THREE.ShaderMaterial({
    uniforms,
    vertexShader: `${VARY}void main() {\n${PLACE}gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);\n}`,
    fragmentShader: `${VARY}uniform float time, planeFlip;\nuniform samplerCube plane;\n${VIEW}\nvoid main() {\ngl_FragColor = vec4(otherPlane(vAt, vLook, time), 1.0);\n#include <colorspace_fragment>\n}`,
  })
}

/** The two symbols on the seal, cut from an atlas whose alpha is the cut's own shape; each goes with the stone under it. */
export function symbolMaterial(THREE, map, uniforms) {
  const m = new THREE.MeshLambertMaterial({ map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms)
    s.vertexShader = VARY + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n${PLACE}`)
    s.fragmentShader = `${VARY}uniform float open, flare;\n${FRONT}\n` + s.fragmentShader
      .replace('#include <emissivemap_fragment>', `totalEmissiveRadiance += diffuseColor.rgb * (0.5 + 4.0 * flare);
      if (open > 0.0) diffuseColor.a *= step(gone(vAt.xy, open), 0.0);`)
  }
  return m
}
