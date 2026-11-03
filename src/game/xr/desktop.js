// Desktop fallback for dev: drag to look, WASD to walk, hold T to aim the teleport lob and release to fire. Produces the same input the thumbsticks do.
const LOOK_RAD_PER_PX = 0.004
const PITCH_MAX = (85 * Math.PI) / 180

export function createDesktop(canvas) {
  const keys = new Set()
  const d = { yaw: 0, pitch: 0, keys }
  addEventListener('keydown', (e) => keys.add(e.code))
  addEventListener('keyup', (e) => keys.delete(e.code))
  addEventListener('blur', () => keys.clear())
  let dragging = false
  canvas.addEventListener('pointerdown', (e) => { dragging = true; canvas.setPointerCapture(e.pointerId) })
  canvas.addEventListener('pointerup', () => { dragging = false })
  canvas.addEventListener('pointermove', (e) => { if (dragging) d.look(e.movementX, e.movementY) })
  d.look = (dx, dy) => {
    d.yaw -= dx * LOOK_RAD_PER_PX
    d.pitch = Math.max(-PITCH_MAX, Math.min(PITCH_MAX, d.pitch - dy * LOOK_RAD_PER_PX))
  }
  /** { move, strafe, aim } with move and strafe in [-1, 1], as Player.update takes them; `aim` while T is held. */
  d.intent = () => ({
    move: (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0),
    strafe: (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0),
    aim: keys.has('KeyT'),
  })
  return d
}
