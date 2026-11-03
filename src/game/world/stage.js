// Sky colour, fog and the two lights. A placeholder until the clock-driven sky comes across (v5-client.md §B Reuse).
import THREE from '../../three-instance.js'

export function createStage(scene) {
  scene.background = new THREE.Color(0x8fb4d8)
  scene.fog = new THREE.Fog(scene.background, 300, 1800)
  scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x3a3020, 1.1))
  const sun = new THREE.DirectionalLight(0xfff1dc, 1.4)
  sun.position.set(0.5, 1, 0.3)
  scene.add(sun)
}
