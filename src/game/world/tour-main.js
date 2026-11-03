// Test harness for scripts/check-game-tour.mjs: the world view alone (no player, no XR), driven by hand through window.__tour. ?pkg=<dir> overrides the package latest.json names.
import THREE from '../../three-instance.js'
import { validateManifest } from '../../world/format.js'
import { createStage } from './stage.js'
import { mountWorldView } from './stream.js'

const params = new URLSearchParams(location.search)
const getJson = async (url) => {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`)
  return res.json()
}
const base = params.get('pkg') ?? `/world/${(await getJson('/world/latest.json')).key}/`
const manifest = validateManifest(await getJson(`${base}manifest.json`), null)

const renderer = new THREE.WebGLRenderer({ antialias: false })
renderer.setSize(innerWidth, innerHeight)
document.body.append(renderer.domElement)
const scene = new THREE.Scene()
createStage(scene)
const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.1, 4000)
const world = mountWorldView({ scene, source: { base, manifest } })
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
  world.update({ x, y, z })
  if (!draw) return null
  renderer.render(scene, camera)
  return info()
}

window.__tour = {
  renderer, world, camera, manifest,
  frame,
  /** Updates (without drawing, which software GL makes slow) at the spot until the view has everything it wants or `ms` passes, then draws one frame; resolves with the numbers and whether it settled. */
  settle(x, y, z, yaw, ms) {
    return new Promise((resolve) => {
      const t0 = performance.now()
      const tick = () => {
        frame(x, y, z, yaw, false)
        const settled = world.idle()
        if (settled || performance.now() - t0 > ms) resolve({ ...frame(x, y, z, yaw), settled, waitedMs: Math.round(performance.now() - t0) })
        else setTimeout(tick, 16)
      }
      tick()
    })
  },
  requests: () => world.pkg.requests,
}
window.__tourReady = true
