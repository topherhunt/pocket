// The shop panel (design/pocket/systems/economy.md §Shops): one canvas world panel, in the quest menu's style, that stands between her and the counter. The host (host.js) hands it a model each time anything changes; a ray hit comes back as the tab, row or button under it.
import THREE from '../../three-instance.js'
import { ItemIcons } from './icons.js'

export const PANEL = {
  // Canvas px and the metres they fill, at her scale.
  w: 1024, h: 768, width: 0.9,
  header: 80, tabs: 70, rowH: 66, rows: 8, order: 1006,
}
const { w: W, h: H, header, tabs, rowH, rows } = PANEL
const top = header + tabs + 10
const foot = top + rows * rowH
const SERIF = (px, weight = 'bold') => `${weight} ${px}px "Noto Serif", Georgia, "Times New Roman", serif`
const BUTTON = { close: [900, 12, 1010, 68], prev: [770, foot + 8, 880, H - 8], next: [900, foot + 8, 1010, H - 8] }

export class ShopPanel {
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
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(PANEL.width, PANEL.width * H / W), material)
    this.mesh.renderOrder = PANEL.order
    this.mesh.name = 'qa-shop-panel'
    this.mesh.visible = false
    scene.add(this.mesh)
    this.model = null
    // A load that fails is an unhandled rejection, loud, rather than rows quietly without icons.
    this.icons = new ItemIcons(() => { if (this.open) this.draw(this.model) })
  }

  get open() {
    return this.mesh.visible
  }

  /** Stand at `pos` (her scale `scale`), turned to `facing`, showing `model`. */
  show(model, pos, facing, scale) {
    this.mesh.position.copy(pos)
    this.mesh.scale.setScalar(scale)
    this.mesh.lookAt(facing)
    this.mesh.visible = true
    this.draw(model)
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

  /** Redraw: model = { title, coins, tabs: [label], tab, rows: [{ icon?, label, detail, price, enabled }], page, pages, message }. */
  draw(model) {
    this.model = model
    const { ctx } = this
    ctx.clearRect(0, 0, W, H)
    ctx.fillStyle = 'rgba(14, 18, 28, 0.92)'
    ctx.fillRect(0, 0, W, H)
    ctx.textBaseline = 'middle'
    ctx.textAlign = 'left'
    ctx.fillStyle = '#f2d48a'
    ctx.font = SERIF(38)
    ctx.fillText(model.title, 24, header / 2)
    ctx.textAlign = 'right'
    ctx.fillStyle = '#ffffff'
    ctx.font = SERIF(32)
    ctx.fillText(`${model.coins} coin`, 880, header / 2)
    this.button(BUTTON.close, 'Close', '#5a2a2a')
    const tw = W / model.tabs.length
    model.tabs.forEach((label, i) => {
      ctx.fillStyle = i === model.tab ? '#2c4f7a' : '#26303f'
      ctx.fillRect(i * tw + 2, header, tw - 4, tabs - 6)
      ctx.fillStyle = '#ffffff'
      ctx.font = SERIF(30)
      ctx.textAlign = 'center'
      ctx.fillText(label, i * tw + tw / 2, header + tabs / 2 - 3)
    })
    model.rows.forEach((r, i) => {
      const y = top + i * rowH
      ctx.fillStyle = r.enabled ? '#1f3a2c' : '#2a2a2a'
      ctx.fillRect(10, y + 2, W - 20, rowH - 4)
      ctx.fillStyle = r.enabled ? '#ffffff' : '#8a8a8a'
      ctx.font = SERIF(28, 'normal')
      ctx.textAlign = 'left'
      const icon = r.icon !== undefined && r.icon !== null
      if (icon) this.icons.draw(ctx, r.icon, 14, y + 1, rowH - 2)
      ctx.fillText(r.label, icon ? rowH + 20 : 28, y + rowH / 2)
      ctx.textAlign = 'right'
      ctx.fillText(r.detail, 780, y + rowH / 2)
      ctx.fillStyle = r.enabled ? '#f2d48a' : '#8a8a8a'
      ctx.font = SERIF(30)
      ctx.fillText(r.price === null ? '' : `${r.price}`, W - 28, y + rowH / 2)
    })
    ctx.fillStyle = '#c9d4e8'
    ctx.font = SERIF(24, 'normal')
    ctx.textAlign = 'left'
    ctx.fillText(model.message, 24, foot + (H - foot) / 2, 720)
    if (model.pages > 1) {
      this.button(BUTTON.prev, '<', '#26303f')
      this.button(BUTTON.next, '>', '#26303f')
    }
    this.upload(this.texture)
  }

  button([x0, y0, x1, y1], label, fill) {
    const { ctx } = this
    ctx.fillStyle = fill
    ctx.fillRect(x0, y0, x1 - x0, y1 - y0)
    ctx.fillStyle = '#ffffff'
    ctx.font = SERIF(28)
    ctx.textAlign = 'center'
    ctx.fillText(label, (x0 + x1) / 2, (y0 + y1) / 2)
  }

  /** What a raycast hit lands on: { kind: 'close' | 'prev' | 'next' } or { kind: 'tab' | 'row', i }, or null. */
  at(hit) {
    if (!hit || hit.object !== this.mesh || !this.model) return null
    const x = hit.uv.x * W, y = (1 - hit.uv.y) * H
    for (const [kind, [x0, y0, x1, y1]] of Object.entries(BUTTON)) {
      if (kind !== 'close' && this.model.pages <= 1) continue
      if (x >= x0 && x < x1 && y >= y0 && y < y1) return { kind }
    }
    if (y >= header && y < header + tabs) return { kind: 'tab', i: Math.min(this.model.tabs.length - 1, Math.floor(x / (W / this.model.tabs.length))) }
    if (y >= top && y < foot) {
      const i = Math.floor((y - top) / rowH)
      if (i < this.model.rows.length) return { kind: 'row', i }
    }
    return null
  }
}
