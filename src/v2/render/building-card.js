// A building's far card (design/05-rendering.md "What the runtime draws"): a spun card whose picture shows the house turned 45 degrees to the right, its front wall on the right half and its left wall on the left, so it reads as a solid and always shows its door.

// Each wall's direction as the yaw that takes +z to it.
const WALLS = { '+z': 0, '+x': Math.PI / 2, '-z': Math.PI, '-x': -Math.PI / 2 }

/** The wall a villages-mesh.json entry's front door is in ('+z', '+x', '-z', '-x'): its `front` where it names one, else the side its first door box stands furthest toward. */
export function frontOf({ id, front, doors }) {
  if (front !== undefined) {
    if (!(front in WALLS)) throw new Error(`building card: ${id}'s front is one of ${Object.keys(WALLS).join(' ')}, not ${front}`)
    return front
  }
  if (!doors?.length) throw new Error(`building card: ${id} lists no doors, so nothing says which wall is its front`)
  const x = doors[0].x[0] + doors[0].x[1], z = doors[0].z[0] + doors[0].z[1]
  return Math.abs(x) > Math.abs(z) ? (x < 0 ? '-x' : '+x') : z < 0 ? '-z' : '+z'
}

/** `geometry` (game frame: y up from the ground, x and z from the footprint's middle) turned for its card, and the bounds to photograph and size that card by as 'spun'. `above`, in radians, tips it toward her to be seen from that high; the picture's bottom edge is then `drop` below the middle of its footprint. The caller disposes the turned geometry. */
export function buildingCard(geometry, front, above = 0) {
  if (!(front in WALLS)) throw new Error(`building card: no wall named ${front}`)
  const turned = geometry.clone().rotateY(Math.PI / 4 - WALLS[front])
  let drop = 0
  if (above) { turned.rotateX(above).computeBoundingBox(); drop = -turned.boundingBox.min.y; turned.translate(0, drop, 0) }
  turned.computeBoundingBox()
  const { min, max } = turned.boundingBox
  const halfX = Math.max(-min.x, max.x)
  // A spun card is as wide as the wider of its two halves; the depth behind this picture is not width.
  return { geometry: turned, bounds: { halfX, halfZ: halfX, height: max.y }, drop }
}
