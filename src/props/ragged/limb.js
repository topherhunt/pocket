import THREE from '../../three-instance.js'

// Bare limbs, roots, vines and hanging moss that turn about their own length to face her. Each is a flat ribbon, and a tree has no attribute to spare for its axis, so a ribbon vertex carries it as its normal, LIMB_MARK long to tell it from a real one, and its signed half width as uvProj.x. The geometry stands tilted by `limbOffset`, so a material without `limbTurn` (material.js) still shows a limb; the shader takes that tilt off and puts the ribbon square to the eye. Neighbouring stretches share their joint's vertices, so a crooked ribbon has no gaps.

/** The length of a ribbon's normal. */
export const LIMB_MARK = 1.4
/** How far along [across, up] a ribbon stands from its centre line in the geometry, per metre of half width. */
export const LIMB_TILT = [0.75, 0.65]

/** The marked normal of a ribbon running along `along`. A plumb one leans a hair, since its tilt is read off the horizontal part. */
export const limbNormal = (along) => {
  const n = along.clone().normalize()
  if (Math.hypot(n.x, n.z) < 0.02) n.x += 0.02
  return n.setLength(LIMB_MARK)
}

/** Where a vertex 1 m of half width out stands from the centre line of a ribbon with marked normal `n`. */
export const limbOffset = (n) => new THREE.Vector3(-n.z, 0, n.x).setLength(LIMB_TILT[0]).setY(LIMB_TILT[1])

/** Turns `geometry`'s ribbons in place to face an eye far off toward the unit vector `out`, shaded as LIMB_VERTEX does: for a picture taken by a material without `limbTurn`. */
export function turnLimbs(geometry, out) {
  const { position, normal, uvProj, color } = geometry.attributes, p = new THREE.Vector3(), n = new THREE.Vector3()
  for (let i = 0; i < position.count; i++) {
    n.fromBufferAttribute(normal, i)
    if (n.lengthSq() < 1.5) continue
    const half = uvProj.getX(i), off = limbOffset(n), axis = n.clone().normalize(), f = out.clone().addScaledVector(axis, -out.dot(axis)).normalize(), side = axis.clone().cross(f)
    p.fromBufferAttribute(position, i).addScaledVector(off, -half).addScaledVector(side, half)
    f.addScaledVector(side, Math.sign(half)).normalize()
    const k = 0.8 + 1.2 * THREE.MathUtils.smoothstep(f.y, -0.6, 0.5)
    position.setXYZ(i, p.x, p.y, p.z); normal.setXYZ(i, f.x, f.y, f.z); color.setXYZ(i, color.getX(i) * k, color.getY(i) * k, color.getZ(i) * k)
  }
  return geometry
}

/** Vertex stage, before `defaultnormal_vertex`: the ribbon's own frame facing the head at `eye` (world, GLSL), and its round normal. Declares limbOn, limbS, limbAxis for LIMB_VERTEX. */
export const limbNormalGlsl = (eye) => /* glsl */ `
  float limbOn = step( 1.5, dot( normal, normal ) );
  vec3 limbAxis = vec3( 0.0 ), limbS = vec3( 0.0 );
  if ( limbOn > 0.0 ) {
    mat4 limbM = modelMatrix;
    #ifdef USE_INSTANCING
      limbM = modelMatrix * instanceMatrix;
    #endif
    #ifdef USE_BATCHING
      limbM = modelMatrix * batchingMatrix;
    #endif
    // Hers in the tree's own frame: the matrix's columns are square to each other, so each reads off alone.
    vec3 limbD = ${eye} - limbM[ 3 ].xyz;
    vec3 limbEye = vec3( dot( limbM[ 0 ].xyz, limbD ) / dot( limbM[ 0 ].xyz, limbM[ 0 ].xyz ), dot( limbM[ 1 ].xyz, limbD ) / dot( limbM[ 1 ].xyz, limbM[ 1 ].xyz ), dot( limbM[ 2 ].xyz, limbD ) / dot( limbM[ 2 ].xyz, limbM[ 2 ].xyz ) );
    limbAxis = normalize( normal );
    vec3 limbF = limbEye - position;
    limbF = normalize( limbF - limbAxis * dot( limbF, limbAxis ) + vec3( 0.0, 1e-5, 0.0 ) );
    limbS = cross( limbAxis, limbF );
    objectNormal = normalize( limbF + limbS * sign( uvProj.x ) );
  }`

/** After `begin_vertex` and `color_vertex`: stands the ribbon square to her, and shades it round over the flat shade it carries: lighter where it faces the sky, darker where it faces the ground. */
export const LIMB_VERTEX = /* glsl */ `
  if ( limbOn > 0.0 ) {
    vec3 limbOff = normalize( vec3( - limbAxis.z, 0.0, limbAxis.x ) ) * ${LIMB_TILT[0].toFixed(2)} + vec3( 0.0, ${LIMB_TILT[1].toFixed(2)}, 0.0 );
    transformed += ( limbS - limbOff ) * uvProj.x;
    vColor.rgb *= mix( 0.8, 2.0, smoothstep( -0.6, 0.5, objectNormal.y ) );
  }`
