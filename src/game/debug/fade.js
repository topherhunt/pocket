// The fade-in from black at boot (design/pocket/systems/v5-client.md §C Boot): a black quad on the camera, so the headset shows it too. It holds black until the caller says the world round her is drawn, then clears over FADE_S of wall-clock time, and leaves the scene graph's draw list once clear.
const HOLD_S = 0.3 // black after the world is ready, so the first lit frame is not a pop
const FADE_S = 1.6

/** The result: { state: 'black' | 'fading' | 'clear', alpha, update(ready, nowMs) }. `update` runs once per frame, before the render. */
export function createFade({ THREE, camera }) {
  const mat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 1, depthTest: false, depthWrite: false, fog: false })
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(6, 6), mat)
  quad.name = 'qa-fade'
  quad.position.z = -0.5 // past the camera's near plane, wide enough for any fov in use
  quad.renderOrder = 1000
  quad.frustumCulled = false
  camera.add(quad)
  let readyAt = null
  const fade = {
    state: 'black',
    alpha: 1,
    update(ready, nowMs) {
      if (fade.state === 'clear') return
      if (readyAt === null) {
        if (!ready) return
        readyAt = nowMs
      }
      const t = (nowMs - readyAt) / 1000 - HOLD_S
      if (t <= 0) return
      if (t >= FADE_S) {
        Object.assign(fade, { state: 'clear', alpha: 0 })
        camera.remove(quad)
        quad.geometry.dispose()
        mat.dispose()
        return
      }
      fade.state = 'fading'
      fade.alpha = 1 - t / FADE_S
      mat.opacity = fade.alpha
    },
  }
  return fade
}
