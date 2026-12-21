// The battle panel (battle-experience.md, The panel) and the bars over each creature. The panel keeps its place in the world and turns to face her; whatever the trigger lands on is chosen, with nothing to confirm. Under the buttons, past a gap, is the log of the last few actions.
import THREE from '../three-instance.js'
import { ELEMENT_COLOR, STATUS_ICON, drawIcon } from './icons.js'

const W = 1024, H = 1012, WIDE_M = 1.2
const BUTTONS_H = 712, LOG_Y = 738 // the buttons' plate ends at one, the log's begins at the other
const LOG_LINES = 4, LOG_FADE = [1, 0.8, 0.6, 0.42]
const TILT = 0.15 // it leans back toward her eye by this much at the most, so it doesn't lie flat when she stands over it
const GOLD = '#f2d48a', TILE = '#26303f', LIT = '#35506f'
const font = (px, weight = 'bold') => `${weight} ${px}px "Noto Serif", Georgia, "Times New Roman", serif`
const cap = (s) => s[0].toUpperCase() + s.slice(1)

function plate(w, h, wide, order) {
  const canvas = document.createElement('canvas')
  Object.assign(canvas, { width: w, height: h })
  const texture = new THREE.CanvasTexture(canvas)
  Object.assign(texture, { colorSpace: THREE.SRGBColorSpace, generateMipmaps: false, minFilter: THREE.LinearFilter })
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(wide, wide * h / w), new THREE.MeshBasicMaterial({ map: texture, transparent: true, toneMapped: false, depthTest: false, depthWrite: false, fog: false }))
  mesh.renderOrder = order
  mesh.visible = false
  return { ctx: canvas.getContext('2d'), texture, mesh }
}
const box = (ctx, x, y, w, h, r, fill) => { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fillStyle = fill; ctx.fill() }
function bar(ctx, x, y, w, h, share, color) {
  box(ctx, x, y, w, h, h / 2, '#0b0e16')
  if (share > 0) box(ctx, x + 2, y + 2, Math.max(h - 4, (w - 4) * Math.min(1, share)), h - 4, (h - 4) / 2, color)
}
const healthColor = (share) => (share > 0.5 ? '#5fce6a' : share > 0.25 ? '#f0b93a' : '#e8503f')
const STAMINA_COLOR = '#59b7e8'

export class Panel {
  constructor(scene) {
    Object.assign(this, plate(W, H, WIDE_M, 1000))
    this.mesh.name = 'qa-battle-panel'
    this.mesh.geometry.translate(0, (BUTTONS_H - H) / 2 * WIDE_M / W, 0) // it turns and grows about the middle of the buttons
    scene.add(this.mesh)
    this.log = []
    this.buttons = []
    this.over = null
    this.model = null
    this.shown = 0
  }

  /** Stands the panel at `pos` with `model`: { kind: 'choose' | 'moves' | 'items' | 'log', ... }. */
  open(model, pos) {
    this.mesh.position.copy(pos)
    this.turned = false
    this.shown = 0
    this.set(model)
    this.mesh.visible = true
  }
  set(model) { this.model = model; this.over = null; this.draw() }
  /** Starts a line of the log, newest first; `mine` colours it as hers. */
  note(text, mine) { this.log.unshift({ parts: [text], mine }); this.log.length = Math.min(this.log.length, LOG_LINES); if (this.model) this.draw() }
  /** Adds to the newest line, or puts `text` in place of the part it last returned as `at`. Returns that place. */
  add(text, at = this.log[0].parts.length) { this.log[0].parts[at] = text; if (this.model) this.draw(); return at }
  /** Where pixel (x, y) of the panel is, in its own space. */
  spot(x, y) { return new THREE.Vector3((x / W - 0.5) * WIDE_M, (BUTTONS_H / 2 - y) * WIDE_M / W, 0) }

  close() { this.mesh.visible = false; this.model = null; this.over = null; this.buttons = [] }

  /** The button under `raycaster`, lit as it is pointed at, or null. */
  point(raycaster) {
    if (!this.mesh.visible) return null
    const hit = raycaster.intersectObject(this.mesh)[0]
    const b = hit ? this.buttons.find(({ at: [x, y, w, h] }) => { const u = hit.uv.x * W, v = (1 - hit.uv.y) * H; return u >= x && v >= y && u <= x + w && v <= y + h }) ?? null : null
    this.hit = hit ? hit.point : null
    if (b?.id !== this.over) { this.over = b?.id ?? null; this.draw() }
    return b && b.enabled ? b.id : null
  }

  update(dt, eye) {
    if (!this.mesh.visible) return
    const p = this.mesh.position, d = Math.hypot(eye.x - p.x, eye.z - p.z)
    if (d > 0.25) { // nearer than that it would spin
      _m.lookAt(_v.set(eye.x, p.y + Math.max(-TILT * d, Math.min(TILT * d, eye.y - p.y)), eye.z), p, _up)
      this.mesh.quaternion.slerp(_q.setFromRotationMatrix(_m), this.turned ? 1 - Math.exp(-dt * 9) : 1)
      this.turned = true
    }
    this.shown = Math.min(1, this.shown + dt * 5)
    this.mesh.scale.setScalar(0.7 + 0.3 * (1 - (1 - this.shown) ** 3))
  }

  draw() {
    const { ctx, model } = this
    ctx.clearRect(0, 0, W, H)
    this.buttons = []
    ctx.textBaseline = 'middle'
    if (this.log.length) this.lines()
    if (model.kind !== 'log') {
      this.plate(0, BUTTONS_H, 0.55)
      this.text(model.title, W / 2, 58, 46, GOLD, 'center')
      this[model.kind](model)
    }
    this.texture.needsUpdate = true
  }
  plate(y, h, gold) {
    const { ctx } = this
    box(ctx, 0, y, W, h, 28, 'rgba(14, 18, 28, 0.92)')
    ctx.lineWidth = 4
    ctx.strokeStyle = `rgba(242, 212, 138, ${gold})`
    ctx.beginPath(); ctx.roundRect(6, y + 6, W - 12, h - 12, 24); ctx.stroke()
  }
  /** The last few actions, newest on top, each older one dimmer. */
  lines() {
    const { ctx } = this, foot = H - 14
    this.plate(LOG_Y, H - LOG_Y, 0.25)
    let y = LOG_Y + 36
    this.log.forEach(({ parts, mine }, i) => {
      const px = i === 0 ? 32 : 28, rows = [''], words = parts.join(' ').split(' ')
      ctx.font = font(px, i === 0 ? 'bold' : 'normal')
      for (const w of words) { const more = rows.at(-1) ? `${rows.at(-1)} ${w}` : w; if (ctx.measureText(more).width > W - 72) rows.push(w); else rows[rows.length - 1] = more }
      ctx.globalAlpha = LOG_FADE[i]
      for (const r of rows) { if (y < foot) this.text(r, 36, y, px, mine ? '#ffffff' : GOLD, 'left', undefined, i === 0 ? 'bold' : 'normal'); y += px + 5 }
      y += 8
    })
    ctx.globalAlpha = 1
  }
  text(s, x, y, px, color, align = 'left', most = undefined, weight = 'bold') { const { ctx } = this; ctx.font = font(px, weight); ctx.textAlign = align; ctx.fillStyle = color; ctx.fillText(s, x, y, most) }
  button(id, x, y, w, h, enabled = true) {
    this.buttons.push({ id, at: [x, y, w, h], enabled })
    box(this.ctx, x, y, w, h, 16, enabled && this.over === id ? LIT : TILE)
    this.ctx.globalAlpha = enabled ? 1 : 0.4
  }
  done() { this.ctx.globalAlpha = 1 }

  // { tiles: [{ id, name, level, elements, picture, hp, stamina, enabled }], back }
  choose({ tiles, back }) {
    const w = 312, h = 272
    tiles.forEach((t, i) => {
      const x = 26 + (i % 3) * (w + 18), y = 108 + Math.floor(i / 3) * (h + 18)
      this.button(`creature:${t.id}`, x, y, w, h, t.enabled)
      this.ctx.drawImage(t.picture, x + (w - 160) / 2, y + 8, 160, 160)
      t.elements.forEach((e, k) => drawIcon(this.ctx, e, x + 42, y + 42 + k * 62, 58, ELEMENT_COLOR[e]))
      this.text(t.name, x + 16, y + 186, 28, '#ffffff', 'left', w - 96)
      this.text(`Lv ${t.level}`, x + w - 16, y + 186, 22, '#c9d4e8', 'right')
      bar(this.ctx, x + 16, y + 210, w - 32, 20, t.hp, healthColor(t.hp))
      bar(this.ctx, x + 16, y + 238, w - 32, 16, t.stamina, STAMINA_COLOR)
      this.done()
    })
    if (back) { this.button('back', W - 150, 24, 126, 62); this.text('Back', W - 87, 56, 28, '#ffffff', 'center'); this.done() }
  }

  // { moves: [{ name, element, type, cost, edge, enabled }], stance, canTame, canSwap }
  moves({ moves, stance, canTame, canSwap, tameWhy }) {
    const w = 477, h = 158
    moves.forEach((m, i) => {
      const x = 26 + (i % 2) * (w + 18), y = 108 + Math.floor(i / 2) * (h + 16)
      this.button(`move:${m.name}`, x, y, w, h, m.enabled)
      drawIcon(this.ctx, m.element, x + 68, y + 66, 82, ELEMENT_COLOR[m.element])
      this.text(cap(m.name), x + 128, y + 48, 38, '#ffffff', 'left', w - 144)
      drawIcon(this.ctx, m.type, x + 146, y + 98, 34, '#dfe6f2')
      this.text(cap(m.type), x + 174, y + 99, 26, '#c9d4e8', 'left', undefined, 'normal')
      if (m.edge) this.text(m.edge === 'strong' ? '▲ Strong' : '▼ Weak', x + w - 18, y + 99, 26, m.edge === 'strong' ? '#7fe08a' : '#ff8d7a', 'right')
      bar(this.ctx, x + 128, y + 128, (w - 148) * Math.min(1, m.cost / 40), 14, 1, STAMINA_COLOR) // as long as the stamina it takes
      this.done()
    })
    const big = [['defend', 'Defend', 'ward'], ['items', 'Use Item', null]]
    big.forEach(([id, label, icon], i) => {
      const x = 26 + i * 495
      this.button(id, x, 464, 477, 112)
      if (icon) drawIcon(this.ctx, icon, x + 150, 520, 50, GOLD)
      this.text(label, x + (icon ? 190 : 238), 521, 40, '#ffffff', icon ? 'left' : 'center')
      this.done()
    })
    const small = [['swap', 'Swap', canSwap], ['tame', 'Tame', canTame], ['stance', stance === 'noble' ? 'Noble' : 'Ruthless', true]]
    small.forEach(([id, label, on], i) => {
      const x = 26 + i * 330
      this.button(id, x, 596, 312, 92, on)
      if (id === 'stance') drawIcon(this.ctx, stance === 'noble' ? 'ward' : 'strike', x + 60, 642, 36, stance === 'noble' ? '#9fd4ff' : '#ff8d7a')
      this.text(label, x + (id === 'stance' ? 176 : 156), 642, 32, '#ffffff', 'center')
      this.done()
    })
    if (tameWhy && this.over === 'tame') this.text(tameWhy, W / 2, 452, 20, '#c9d4e8', 'center')
  }

  // { items: [{ id, name, line, count }] }
  items({ items }) {
    items.forEach((t, i) => {
      const y = 108 + i * 98
      this.button(`item:${t.id}`, 26, y, W - 52, 86, t.count > 0)
      this.text(cap(t.name), 52, y + 32, 32, '#ffffff')
      this.text(t.line, 52, y + 65, 21, '#c9d4e8', 'left', W - 200, 'normal')
      this.text(`x ${t.count}`, W - 56, y + 44, 32, GOLD, 'right')
      this.done()
    })
    this.button('back', W - 150, 24, 126, 62); this.text('Back', W - 87, 56, 28, '#ffffff', 'center'); this.done()
  }
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0)
const PLATE_W = 512, PLATE_H = 128

/** A creature's name, bars and states, floating over it. */
export class Bars {
  constructor(scene, actor, { hp, maxHp, stamina, mine }) {
    Object.assign(this, plate(PLATE_W, PLATE_H, 1, 900))
    Object.assign(this, { actor, mine, maxHp, hp, stamina, seen: hp, spent: stamina, status: [], drawn: '' })
    this.mesh.name = mine ? 'qa-bars-own' : 'qa-bars-foe'
    this.mesh.visible = true
    scene.add(this.mesh)
  }
  update(dt, eye) {
    const ease = (from, to, rate) => (Math.abs(to - from) < rate * dt ? to : from + Math.sign(to - from) * rate * dt)
    this.seen = ease(this.seen, this.hp, this.maxHp * 0.7)
    this.spent = ease(this.spent, this.stamina, 90)
    const key = `${this.seen.toFixed(1)} ${this.spent.toFixed(0)} ${this.status.join()}`
    if (key !== this.drawn) { this.drawn = key; this.draw() }
    const a = this.actor, p = this.mesh.position.set(a.x + a.push.x, a.y + a.aloft + a.tall + 0.28 + 0.06 * a.size, a.z + a.push.z)
    this.mesh.scale.setScalar(Math.max(0.5, 0.27 * p.distanceTo(eye))) // about the same width to the eye near or far
    this.mesh.lookAt(eye)
  }
  draw() {
    const { ctx } = this, share = this.seen / this.maxHp
    ctx.clearRect(0, 0, PLATE_W, PLATE_H)
    box(ctx, 0, 0, PLATE_W, 92, 20, 'rgba(14, 18, 28, 0.78)')
    ctx.textBaseline = 'middle'
    ctx.font = font(30)
    ctx.textAlign = 'left'
    ctx.fillStyle = this.mine ? '#ffffff' : GOLD
    ctx.fillText(this.actor.form, 18, 24)
    ctx.font = font(24)
    ctx.textAlign = 'right'
    ctx.fillStyle = '#c9d4e8'
    ctx.fillText(`Lv ${this.actor.level}`, PLATE_W - 18, 24)
    bar(ctx, 14, 44, PLATE_W - 28, 24, share, healthColor(share))
    if (this.mine) bar(ctx, 14, 72, PLATE_W - 28, 14, this.spent / 100, STAMINA_COLOR)
    this.status.forEach((s, i) => { const [icon, color] = STATUS_ICON[s]; box(ctx, 14 + i * 42, 94, 34, 34, 8, 'rgba(14, 18, 28, 0.85)'); drawIcon(ctx, icon, 31 + i * 42, 111, 26, color) })
    this.texture.needsUpdate = true
  }
  dispose() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); this.mesh.material.dispose(); this.texture.dispose() }
}
