// One mossy tree in four states from one mesh. Each moss vertex says which half of the moss it belongs to (`aMoss`, 1 or 2; parts.js drape shares it out), each instance which halves it hides (`aMossHide`, a sum of HIDE_A and HIDE_B), and `createPropMaterial`'s `mossHalves` folds a hidden half to a point. So every state is an instance of one InstancedMesh; a hidden half still costs its vertices.

const HIDE_A = 1, HIDE_B = 2

/** The states an instance can be in, `hide` its `aMossHide`. The swamp mixes all four evenly; the desert's claw trees are all the last. */
export const MOSS_STATES = [
  { name: 'moss in full', hide: 0 },
  { name: 'moss half A hidden', hide: HIDE_A },
  { name: 'moss half B hidden', hide: HIDE_B },
  { name: 'all moss hidden', hide: HIDE_A + HIDE_B },
]

/** `geometry`'s triangles as an instance hiding `hide` shows them: for its far card's picture, one a state. */
export function shownIndex(geometry, hide) {
  const half = geometry.attributes.aMoss.array, at = geometry.index.array, out = []
  for (let t = 0; t < at.length; t += 3) if (!(half[at[t]] & hide)) out.push(at[t], at[t + 1], at[t + 2])
  return out
}

/** Vertex stage, once the vertex is otherwise placed. */
export const MOSS_VERTEX = /* glsl */ `
  if ( ( aMoss == 1.0 && mod( aMossHide, 2.0 ) > 0.5 ) || ( aMoss == 2.0 && aMossHide > 1.5 ) ) transformed = vec3( 0.0 );`
