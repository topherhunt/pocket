// ---------------------------------------------------------------------------
// Starter roster for gen-prop.html. Each entry's `description` feeds
// prop-prompt.mjs; `sizeM` is the prop's real longest dimension in metres, the
// scale the world will place it at; `category` is the world layer it is for
// (which renderer will eventually scatter it), and nothing else keys on it.
//
// `texPx` is the side of the colour map a prop SHIPS with and the bench
// previews it at that size. `delight` ships the map with its baked top-down
// light flattened against the mesh (delight.mjs; preview it bare first). Absent means TEX_PX_MAX; a carrot is a few
// pixels wide in the world and is designated TEX_PX_SMALL. The cap is the
// creatures' roster tile (ship-roster.mjs TILE): a prop never out-resolves a
// creature. Only a `structure`, a place rather than a prop, may carry
// TEX_PX_STRUCTURE. `cut` and `glass` name pieces of the
// pick by a vertex-near point in its own frame, to drop or to paint their red
// as dark glass (pieces.mjs); a new pick wants them measured again. `anyWayUp`
// marks one the player sees from below too, held or rolled, so its underside
// gets its share of the texels (tools/mesh/adaptive/still.py).
//
// Editable in the bench -- this is the starting point for judging whether a
// concept is worth spending art on, not a fixed list. A prop invented in the
// bench lives only in its own work/<id>/state.json until it is settled enough
// to be written here.
// ---------------------------------------------------------------------------

import { TEX_PX_SMALL } from '../../creatures/creature-roster.mjs'

export { TEX_PX_SMALL }
export const TEX_PX_MAX = 256
export const TEX_PX_STRUCTURE = 512
/** The side of a village building's map (tools/concept/villages-mesh.json). */
export const BUILDING_TEX_PX = 512

export const CATEGORIES = ['deadwood', 'bones', 'cave', 'other']

/** The side the prop's map ships at, from its roster entry (or bench-saved meta). Throws on one over the cap. */
export function shipTexPx(entry) {
  const cap = entry.structure ? TEX_PX_STRUCTURE : TEX_PX_MAX
  const px = entry.texPx ?? TEX_PX_MAX
  if (!(px > 0 && px <= cap)) throw new Error(`${entry.id}: texPx ${px} is over the ${cap}px cap`)
  return px
}

export const PROPS = [
  {
    id: 'log-fallen',
    label: 'Fallen Log',
    category: 'deadwood',
    sizeM: 3.2,
    anyWayUp: true,
    aspectRatio: '16:9',
    // Tripo painted the underside it never saw five times darker than the top;
    // the world rolls the log and lights it itself (delight.mjs).
    delight: true,
    description:
      'a long fallen rotting log lying on its side, thick and slightly bowed, a fat torn root end and a jagged ' +
      'splintered narrow end, bark hanging off in long ragged strips over weathered silver-grey wood with deep ' +
      'cracks and lifted split fibres, one hollow rotted end open to the dark inside, two short snapped branch ' +
      'stubs jutting up at odd angles, dark damp staining, moss and small shelf fungi along the underside',
  },
  {
    id: 'carrot',
    label: 'Carrot',
    category: 'other',
    sizeM: 0.45,
    anyWayUp: true,
    // The root alone: the greens are src/props/carrot.js's leaves sprouting
    // from the crown, each wearing gen-props/carrot-leaf.png, so the root's
    // map is a hand's width of orange and ships at TEX_PX_SMALL.
    texPx: TEX_PX_SMALL,
    aspectRatio: '3:4',
    description:
      'a single whole carrot standing upright, balanced vertically on its narrow pointed tip with the long tapered ' +
      'orange root pointing straight down, the root skin slightly knobbly with fine horizontal ridges and small ' +
      'pale root hairs, dusted and streaked with damp dark clinging soil, a green-tinged shoulder at the top with ' +
      'one short stub of leaf stalk',
  },
  {
    id: 'hand',
    label: 'Hand',
    category: 'other',
    // Her own hand under each Quest grip, replacing avatar.js's lowPolyHand().
    // ONE hand, the right; the left is its mirror (scale.x = -1) so the world
    // ships one mesh and one map. Wrist to middle fingertip, the pose's own
    // length. It is the one prop seen from thirty centimetres, so it ships at
    // the full map size.
    sizeM: 0.19,
    anyWayUp: true,
    aspectRatio: '4:3',
    description:
      'a single living right hand, adult, androgynous and of medium size, with smooth warm living skin in a ' +
      'light warm tan, standing upright on the flat end of its wrist with the fingertips pointing up and the ' +
      'thumb towards the camera, held in a loose relaxed half-open pose ready to close around something, the ' +
      'four fingers gently curled in one soft even curve with a small gap between each, the thumb lifted a ' +
      'little out from the palm and curved slightly inward, the palm softly cupped, short clean trimmed nails ' +
      'with pale crescents, soft knuckle creases and faint blue veins under the skin on the back of the hand, ' +
      'fine palm lines, the forearm ending a few centimetres past the wrist in a flat smooth end of the same ' +
      'warm skin',
    // The house style's grit -- fissures, flaking, dirt, decay, a broken
    // silhouette -- gets painted whatever a note says after it, and on a hand
    // it paints a cracked stone cast. So the hand brings its own style.
    style:
      'Photorealistic: a living hand of real warm skin, soft and supple, with fine pores, soft creases and a ' +
      'faint natural sheen, in true natural skin colour with full surface detail in the albedo, and one clean, ' +
      'rounded, unbroken outline.',
  },
  {
    id: 'skeleton-deer',
    label: 'Deer Skeleton',
    category: 'bones',
    sizeM: 1.8,
    aspectRatio: '16:9',
    description:
      'the bleached skeleton of a deer lying on its side on the ground, ribcage arched up with a few ribs broken ' +
      'off, long spine curving to the pelvis, legs folded and partly scattered, the antlered skull resting with ' +
      'its jaw open, the bones weathered chalky white and grey-stained, sunk slightly into the ground',
  },
  {
    id: 'skull-elk',
    label: 'Elk Skull',
    category: 'bones',
    sizeM: 1.1,
    aspectRatio: '4:3',
    description:
      'a large bleached elk skull with a broad sweeping pair of antlers, lying on the ground on its jaw with the ' +
      'antlers tilted up and out, empty eye sockets, cracked and weathered chalk-white bone with brown stains ' +
      'in the seams, one antler tine snapped off',
  },
  {
    id: 'cave-mouth',
    label: 'Cave Mouth',
    category: 'cave',
    sizeM: 5,
    structure: true,
    texPx: TEX_PX_STRUCTURE,
    aspectRatio: '4:3',
    description:
      'a cave entrance as one freestanding chunk of rocky hillside, a dark arched opening about two and a half ' +
      'metres tall framed by heavy layered grey-brown boulders and a thick stone lintel, the sides sloping back ' +
      'into a rough mound of rock and packed earth, tufts of moss and a few loose stones at the threshold, the ' +
      'inside of the opening dark',
  },
  {
    id: 'flare-gun',
    source: 'low.glb',
    label: 'Flare Gun',
    category: 'other',
    // Held in her hand (flaregun.js): the barrel runs along the hand's -Z. Pick
    // 0 has the red button as a thumb-sized lump of its own, which is cut, and
    // the brass collar it stood in has its red face glassed: the world draws
    // the flare colour as a disc on that face (flaregun.js WINDOW).
    sizeM: 0.32,
    anyWayUp: true,
    cut: [[0, 0.25, 0.17]],
    glass: [[-0.007, 0.237, 0.12]],
    aspectRatio: '4:3',
    description:
      'a medieval flare pistol with a mild steampunk touch, seen from the side, the barrel pointing right. A ' +
      'curved grip of dark oiled wood, worn pale where the hand holds it, wrapped at its neck with bundled ' +
      'tarred twine. A short stout barrel that is a riveted brass-and-iron canister, wider than a musket ' +
      'barrel, with a flared bell muzzle blackened by soot, bound to the wooden stock with two bands of ' +
      'bundled twine. On top of the canister near the back, one fat round push button of red enamel in a ' +
      'brass collar, and right beside it a small round glass indicator window set flush in a brass bezel, ' +
      'the glass dark and empty. A simple curled iron trigger under a trigger guard, a small hammer at the ' +
      'back, a few rivets and a pressure cap on the canister',
    styleNote:
      'One chunky readable silhouette: the grip, the canister barrel and the button and window on top each ' +
      'clearly separate. The window is a flat dark disc facing straight up.',
  },
]

export const propById = (id) => PROPS.find((p) => p.id === id) ?? null
