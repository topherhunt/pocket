// The fight's wrist panel: one canvas world panel (the shop panel's pattern) drawing a FightSession's view() -- who stands, their health and Respect, the last events, and two columns of big buttons a ray can hit from a headset.
import THREE from '../../three-instance.js'

export const FIGHT_PANEL = { w: 1024, h: 768, width: 0.6, order: 1007, header: 70, btnX: 500, btnW: 258, btnH: 104, btnTop: 84, cols: 2 }
const { w: W, h: H, header, btnX, btnW, btnH, btnTop, cols } = FIGHT_PANEL
const SERIF = (px, weight = 'bold') => `${weight} ${px}px "Noto Serif", Georgia, "Times New Roman", serif`

export class FightPanel {
  /** `upload(texture)` puts a redrawn canvas on the GPU between frames (main.js uploadQuestTexture). */
  constructor(scene, upload) {
    this.upload = upload
    const canvas = document.createElement('canvas')
    canvas.width = W
    canvas.height = H
    this.ctx = canvas.getContext('2d')
    this.texture = new THREE.CanvasTexture(canvas)
    this.texture.colorSpace = THREE.SRGBColorSpace
    this.texture.generateMipmaps = false
    this.texture.minFilter = THREE.LinearFilter
    const material = new THREE.MeshBasicMaterial({ map: this.texture, side: THREE.DoubleSide, transparent: true, toneMapped: false, forceSinglePass: true, depthTest: false, depthWrite: false })
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(FIGHT_PANEL.width, FIGHT_PANEL.width * H / W), material)
    this.mesh.renderOrder = FIGHT_PANEL.order
    this.mesh.name = 'qa-fight-panel'
    this.mesh.visible = false
    scene.add(this.mesh)
    this.view = null
  }

  get open() {
    return this.mesh.visible
  }

  /** Stand at `pos` (her scale `scale`), turned to `facing`, showing `view`. */
  show(view, pos, facing, scale) {
    this.mesh.position.copy(pos)
    this.mesh.scale.setScalar(scale)
    this.mesh.lookAt(facing)
    this.mesh.visible = true
    this.draw(view)
  }

  hide() {
    this.mesh.visible = false
  }

  dispose() {
    this.mesh.parent.remove(this.mesh)
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
    this.texture.dispose()
  }

  /** Redraw from a FightSession.view(). */
  draw(view) {
    this.view = view
    const { ctx } = this
    ctx.clearRect(0, 0, W, H)
    ctx.fillStyle = 'rgba(14, 18, 28, 0.92)'
    ctx.fillRect(0, 0, W, H)
    ctx.textBaseline = 'middle'
    ctx.textAlign = 'left'
    ctx.fillStyle = '#f2d48a'
    ctx.font = SERIF(36)
    ctx.fillText(view.title, 24, header / 2, 640)
    ctx.textAlign = 'right'
    ctx.fillStyle = '#ffffff'
    ctx.font = SERIF(30)
    if (view.hp !== undefined) ctx.fillText(`You ${Math.round(view.hp)} HP`, W - 24, header / 2)
    view.lines.forEach((l, i) => {
      const y = btnTop + i * 62
      ctx.fillStyle = '#26303f'
      ctx.fillRect(14, y, 470, 54)
      ctx.fillStyle = l.side === 'wild' ? '#a8453a' : '#3f8f5a'
      ctx.fillRect(14, y + 44, 470 * Math.max(0, Math.min(1, l.frac)), 10)
      ctx.fillStyle = '#ffffff'
      ctx.font = SERIF(24, 'normal')
      ctx.textAlign = 'left'
      ctx.fillText(l.text, 22, y + 22, 456)
    })
    ctx.fillStyle = '#c9d4e8'
    ctx.font = SERIF(24, 'normal')
    ctx.textAlign = 'left'
    view.notes.slice(-5).forEach((n, i) => ctx.fillText(n, 20, 470 + i * 44, 470))
    view.buttons.forEach((b, i) => {
      const [x, y] = this.slot(i)
      ctx.fillStyle = b.enabled ? '#1f3a5c' : '#2a2a2a'
      ctx.fillRect(x + 4, y + 4, btnW - 8, btnH - 8)
      ctx.textAlign = 'center'
      ctx.fillStyle = b.enabled ? '#ffffff' : '#8a8a8a'
      ctx.font = SERIF(30)
      ctx.fillText(b.label, x + btnW / 2, y + btnH / 2 - (b.detail ? 12 : 0), btnW - 20)
      if (b.detail) {
        ctx.font = SERIF(22, 'normal')
        ctx.fillStyle = b.enabled ? '#f2d48a' : '#8a8a8a'
        ctx.fillText(b.detail, x + btnW / 2, y + btnH / 2 + 22, btnW - 20)
      }
    })
    this.upload(this.texture)
  }

  slot(i) {
    return [btnX + (i % cols) * btnW, btnTop + Math.floor(i / cols) * btnH]
  }

  /** The id of the button a raycast hit lands on, or null. */
  at(hit) {
    if (!hit || hit.object !== this.mesh || !this.view) return null
    const x = hit.uv.x * W, y = (1 - hit.uv.y) * H
    const col = Math.floor((x - btnX) / btnW), row = Math.floor((y - btnTop) / btnH)
    if (col < 0 || col >= cols || row < 0) return null
    return this.view.buttons[row * cols + col]?.id ?? null
  }
}
