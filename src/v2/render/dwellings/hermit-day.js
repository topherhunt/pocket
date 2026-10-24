// A hermit's day (design/pocket/peoples/dwellings.md, Hermitages): where he is at an hour of the world clock, a pure function of the hour and the hut's three spots, so every peer and every frame sees the same old man. He is out at his door, at his woodpile, sitting on his bench, and in his hut asleep at night (not drawn; she finds him by hailing the door or going in). Between spots he walks. Near her he turns to face her.
//
// A spot is `{ x, y, z, yaw }` in world metres, `yaw` the angle (atan2(dz, dx)) he faces; the bench's `y` is its seat top.

// The day's slots as [from hour, spot]; `in` is indoors. Each hut shifts the boundaries by up to JITTER hours from its seed so two huts are not in step.
const DAY = [[0, 'in'], [6.5, 'door'], [9, 'wood'], [12.5, 'bench'], [15, 'door'], [20, 'in']]
const JITTER = 0.6
// Hours a walk between two spots takes (4.8 s at the 24 minute day), and the distance (m) at which he turns to her.
const WALK_H = 0.08
export const GREET_M = 9

const frac = (seed, k) => (((Math.imul(seed ^ (k * 0x9e3779b1), 2246822507) >>> 0) % 10007) / 10007)

/**
 * The hermit of `spots` ({ door, wood, bench }) at `hour` (0 to 24) with her feet at `feet` ({ x, z }): `{ spot, x, y, z, yaw, moving, seat, hidden }`. `spot` names the slot, `seat` is the bench top when he sits there and null otherwise, and `hidden` is true while he is indoors.
 */
export function hermitAt(spots, seed, hour, feet) {
  const shift = (frac(seed, 1) * 2 - 1) * JITTER
  const t = (hour - shift + 24) % 24
  let i = DAY.length - 1
  while (DAY[i][0] > t) i--
  const [from, name] = DAY[i], prev = DAY[(i + DAY.length - 1) % DAY.length][1]
  const into = (name === 'in' ? spots.door : spots[name])
  let x = into.x, y = into.y, z = into.z, yaw = into.yaw, moving = false
  const back = prev === 'in' ? null : spots[prev]
  const k = (t - from) / WALK_H
  if (name !== 'in' && back !== null && k < 1) {
    x = back.x + (into.x - back.x) * k
    y = back.y + (into.y - back.y) * k
    z = back.z + (into.z - back.z) * k
    yaw = Math.atan2(into.z - back.z, into.x - back.x)
    moving = true
  }
  const seat = name === 'bench' && !moving ? into.y : null
  if (!moving && Math.hypot(feet.x - x, feet.z - z) < GREET_M) yaw = Math.atan2(feet.z - z, feet.x - x)
  return { spot: name, x, y, z, yaw, moving, seat, hidden: name === 'in' }
}
