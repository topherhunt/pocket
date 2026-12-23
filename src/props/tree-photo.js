import THREE from '../three-instance.js'
import { CARD_GAIN } from './nature.js'
import { turnLimbs } from './ragged/limb.js'
import { shownIndex } from './ragged/moss.js'

/** A tree as its far card's photograph takes it (flora-bank.js bakeFloraCards): a copy of `geometry` with its ribbons turned to the camera and, on a mossy one, the moss halves in `hide` left out, at the species' CARD_GAIN. The caller disposes the copy. */
export function photoSubject(id, geometry, hide = 0) {
  const b = geometry.boundingBox, copy = turnLimbs(geometry.clone(), new THREE.Vector3(0, 0, 1))
  if (hide) copy.setIndex(shownIndex(geometry, hide))
  return { id, geometry: copy, gain: CARD_GAIN[id] ?? 1, height: b.max.y, radius: Math.max(-b.min.x, b.max.x, -b.min.z, b.max.z) }
}
