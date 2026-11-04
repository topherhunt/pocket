// Test harness for scripts/check-game-tour.mjs: the world view alone (no player, no XR), driven by hand through window.__tour. ?pkg=<dir> overrides the package latest.json names.
import THREE from '../../three-instance.js'
import { loadSource } from './source.js'
import { createStage } from './stage.js'
import { mountWorldView } from './stream.js'

const params = new URLSearchParams(location.search)
const source = await loadSource(params.get('pkg'))
const { manifest } = source

const renderer = new THREE.WebGLRenderer({ antialias: false })
renderer.setSize(innerWidth, innerHeight)
document.body.append(renderer.domElement)
const scene = new THREE.Scene()
const stage = createStage(scene, renderer)
const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.1, 20000)
const world = mountWorldView({ scene, source, renderer, lighting: stage.lighting })
await world.ready

const info = () => ({
  tris: renderer.info.render.triangles,
  calls: renderer.info.render.calls,
  instances: world.instances(),
  stats: world.stats(),
})

// One frame with the head at (x, y, z) facing `yaw`.
function frame(x, y, z, yaw, draw = true) {
  camera.position.set(x, y + 1.6, z)
  camera.rotation.set(0, yaw, 0)
  camera.updateMatrixWorld(true)
  world.update({ x, y, z }, camera)
  if (!draw) return null
  renderer.render(scene, camera)
  return info()
}

window.__tour = {
  renderer, world, camera, manifest,
  frame,
  /** Updates (without drawing, which software GL makes slow) at the spot until the view has everything it wants, then draws one frame; resolves with the numbers and whether it settled. Gives up only after `stallMs` with no progress (a file read, a chunk drawn or the triangle count changed), so a slow machine waits and a stuck view fails. */
  settle(x, y, z, yaw, stallMs) {
    return new Promise((resolve) => {
      const t0 = performance.now()
      const progress = () => { const s = world.stats(); return `${world.pkg.requests.length} ${s.chunks} ${s.tris}` }
      let seen = progress(), moved = t0
      const tick = () => {
        frame(x, y, z, yaw, false)
        const settled = world.idle(), now = progress()
        if (now !== seen) { seen = now; moved = performance.now() }
        if (settled || performance.now() - moved > stallMs) resolve({ ...frame(x, y, z, yaw), settled, waitedMs: Math.round(performance.now() - t0) })
        else setTimeout(tick, 16)
      }
      tick()
    })
  },
  requests: () => world.pkg.requests,
}
window.__tourReady = true
