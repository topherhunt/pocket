import * as THREE from 'three'
import { ladderBounds } from '../../src/v2/render/gen-props.js'
import { LAMP } from '../../src/v2/render/lamps.js'

/** A plain post in the shape Lamps takes as its bank, a new one per call: the village's lamps have no model of their own. */
export function standInPost() {
  const geometry = new THREE.CylinderGeometry(LAMP.radius, LAMP.radius, LAMP.height, 6).translate(0, LAMP.height / 2, 0)
  geometry.computeBoundingBox()
  return { geometry, map: null, bounds: ladderBounds(geometry) }
}
