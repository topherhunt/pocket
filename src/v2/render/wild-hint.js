import { overlay, setFace, textPlane } from './vitals-hud.js'

const HOLD_S = 3.5
const FADE_S = 0.5

/** One line of text low in the view, on the camera like the vitals' "Game saved": what she has just made out in the wild, or found. `y` is its height in the view. */
export class SenseHint {
  /** `face(px)` is the menu's type, { font, tracking } (main.js QUEST_SERIF). */
  constructor(camera, face, y = -0.2) {
    this.face = face
    this.plane = textPlane(0.5, 0.06, 1024)
    overlay(this.plane.mesh, 1e6 + 3).position.set(0, y, -0.8)
    camera.add(this.plane.mesh)
    this.t = -1
  }

  show(text) {
    const { canvas, tex } = this.plane
    const g = canvas.getContext('2d')
    g.clearRect(0, 0, canvas.width, canvas.height)
    setFace(g, this.face(64))
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.lineWidth = 8
    g.strokeStyle = '#000000b0'
    g.fillStyle = '#fff'
    g.strokeText(text, canvas.width / 2, canvas.height / 2)
    g.fillText(text, canvas.width / 2, canvas.height / 2)
    tex.needsUpdate = true
    this.t = 0
  }

  hide() {
    this.t = -1
  }

  update(dt) {
    if (this.t >= 0) this.t += dt
    const t = this.t
    this.plane.mesh.material.opacity = t < 0 ? 0 : Math.max(0, Math.min(1, t / FADE_S, (HOLD_S - t) / FADE_S))
    this.plane.mesh.visible = t >= 0 && t < HOLD_S
    if (t >= HOLD_S) this.t = -1
  }
}
