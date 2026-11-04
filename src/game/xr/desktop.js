// Desktop fallback for dev: drag to look, WASD to walk, hold T to aim the teleport lob and release to fire, Space to fly (Shift down), a second Space within DOUBLE_TAP_MS to land. Produces the same input the thumbsticks do.
const LOOK_RAD_PER_PX = 0.004
const PITCH_MAX = (85 * Math.PI) / 180
const DOUBLE_TAP_MS = 320

export function createDesktop(canvas) {
  const keys = new Set()
  const d = { yaw: 0, pitch: 0, keys }
  let lastTap = -Infinity, space = null
  addEventListener('keydown', (e) => {
    keys.add(e.code)
    if (e.code !== 'Space') return
    e.preventDefault() // the page would scroll
    if (e.repeat) return
    // A press within DOUBLE_TAP_MS of the last one lands; any other takes off (or, already flying, does nothing).
    if (e.timeStamp - lastTap < DOUBLE_TAP_MS) { lastTap = -Infinity; space = 'land' } else { lastTap = e.timeStamp; space = 'fly' }
  })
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
  /** { move, strafe, lift, aim, space }: move, strafe and lift in [-1, 1] (lift: Space up, Shift down), `aim` while T is held, `space` the press since the last call: 'fly', 'land' or null. */
  d.intent = () => {
    const press = space
    space = null
    return {
      move: (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0),
      strafe: (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0),
      lift: (keys.has('Space') ? 1 : 0) - (keys.has('ShiftLeft') || keys.has('ShiftRight') ? 1 : 0),
      aim: keys.has('KeyT'),
      space: press,
    }
  }
  return d
}
