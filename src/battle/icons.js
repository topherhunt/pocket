// One symbol for each element and each move type, drawn on a canvas: a solid shape apiece, told apart by outline alone.
export const ELEMENT_COLOR = { Fire: '#ff6a2b', Water: '#3d8df5', Flora: '#4fbf4f', Stone: '#a89a86', Wind: '#a9d8e8', Frost: '#d3f2fb', Venom: '#b25be0', Gloom: '#8069b8', Sinew: '#d79a57' }

// Each draws in a box from -1 to 1.
const SHAPES = {
  Fire(c) { c.moveTo(0.05, -1); c.bezierCurveTo(0.2, -0.45, 0.75, -0.2, 0.7, 0.35); c.bezierCurveTo(0.66, 0.8, 0.3, 1, 0, 1); c.bezierCurveTo(-0.4, 1, -0.72, 0.75, -0.7, 0.3); c.bezierCurveTo(-0.68, -0.02, -0.45, -0.18, -0.38, -0.45); c.bezierCurveTo(-0.2, -0.3, -0.12, -0.18, -0.1, -0.02); c.bezierCurveTo(0.12, -0.3, 0.12, -0.65, 0.05, -1) },
  Water(c) { c.moveTo(0, -1); c.bezierCurveTo(0.25, -0.5, 0.7, -0.05, 0.7, 0.35); c.arc(0, 0.32, 0.7, 0, Math.PI); c.bezierCurveTo(-0.7, -0.05, -0.25, -0.5, 0, -1) },
  Flora(c) { c.moveTo(-0.85, 0.9); c.bezierCurveTo(-1, -0.2, -0.3, -0.95, 0.9, -0.9); c.bezierCurveTo(1, 0.3, 0.2, 0.95, -0.55, 0.62); c.lineTo(-0.7, 1); c.closePath() },
  Stone(c) { for (const [x, y] of [[-0.45, -0.75], [0.35, -0.85], [0.9, -0.15], [0.75, 0.75], [-0.6, 0.8], [-0.95, 0.1]]) c.lineTo(x, y); c.closePath() },
  Wind(c) { for (const [y, w, r] of [[-0.45, 0.35, 0.3], [0.05, 0.65, 0.28], [0.5, 0.15, 0.24]]) { c.moveTo(-0.95, y); c.lineTo(w, y); c.arc(w, y + (y > 0.3 ? r : -r), r, y > 0.3 ? -Math.PI / 2 : Math.PI / 2, y > 0.3 ? Math.PI * 0.8 : -Math.PI * 0.8, y <= 0.3) } },
  Frost(c) { for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3 - Math.PI / 2, p = (r, o) => [Math.cos(a) * r - Math.sin(a) * o, Math.sin(a) * r + Math.cos(a) * o]; c.moveTo(0, 0); c.lineTo(...p(1, 0)); c.moveTo(...p(0.82, 0.28)); c.lineTo(...p(0.52, 0)); c.lineTo(...p(0.82, -0.28)) } },
  Venom(c) { c.moveTo(-0.75, -0.9); c.bezierCurveTo(-0.55, -0.1, -0.5, 0.35, -0.42, 0.95); c.bezierCurveTo(-0.1, 0.5, -0.05, -0.1, 0, -0.45); c.bezierCurveTo(0.05, -0.1, 0.1, 0.5, 0.42, 0.95); c.bezierCurveTo(0.5, 0.35, 0.55, -0.1, 0.75, -0.9); c.closePath() },
  Gloom(c) { c.arc(0, 0, 0.95, -0.35 * Math.PI, 0.95 * Math.PI, false); c.arc(0.28, -0.3, 0.72, 0.8 * Math.PI, -0.22 * Math.PI, true); c.closePath() },
  Sinew(c) { for (const x of [-0.62, 0, 0.62]) { c.moveTo(x + 0.3, -0.95); c.bezierCurveTo(x + 0.25, -0.2, x, 0.5, x - 0.3, 0.95); c.bezierCurveTo(x - 0.25, 0.2, x - 0.1, -0.5, x + 0.3, -0.95) } },
  strike(c) { for (let i = 0; i < 16; i++) { const a = i * Math.PI / 8 - Math.PI / 2, r = i % 2 ? 0.45 : 1; c.lineTo(Math.cos(a) * r, Math.sin(a) * r) } c.closePath() },
  afflict(c) { c.moveTo(0.55, -0.95); c.lineTo(0.95, -0.55); c.lineTo(0, 0.4); c.lineTo(-0.4, 0); c.closePath(); c.moveTo(-0.95, 0.45); c.bezierCurveTo(-0.72, 0.68, -0.62, 0.95, -0.95, 0.98); c.bezierCurveTo(-1.25, 0.95, -1.12, 0.68, -0.95, 0.45); c.moveTo(-0.3, 0.5); c.bezierCurveTo(-0.02, 0.72, 0.05, 1, -0.3, 1); c.bezierCurveTo(-0.65, 1, -0.52, 0.72, -0.3, 0.5) },
  hinder(c) { for (const s of [-1, 1]) c.ellipse(s * 0.45, s * 0.45, 0.52, 0.34, Math.PI / 4, 0, 7), c.moveTo(0.97, 0.45) },
  ward(c) { c.moveTo(0, -1); c.quadraticCurveTo(0.45, -0.7, 0.85, -0.72); c.bezierCurveTo(0.9, 0.2, 0.55, 0.75, 0, 1); c.bezierCurveTo(-0.55, 0.75, -0.9, 0.2, -0.85, -0.72); c.quadraticCurveTo(-0.45, -0.7, 0, -1) },
}
const LINES = { Wind: 0.2, Frost: 0.17, hinder: 0.22 }

/** Draws `name`'s symbol centred at (x, y), `size` px across. */
export function drawIcon(ctx, name, x, y, size, color) {
  const draw = SHAPES[name]
  if (!draw) throw new Error(`drawIcon: no symbol for ${name}`)
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(size / 2.1, size / 2.1)
  ctx.beginPath()
  draw(ctx)
  ctx.lineCap = ctx.lineJoin = 'round'
  if (name in LINES) { ctx.lineWidth = LINES[name]; ctx.strokeStyle = color; ctx.stroke() } else { ctx.fillStyle = color; ctx.fill() }
  ctx.restore()
}

/** The state a creature is in, as [symbol, colour]: what stands beside its bars. */
export const STATUS_ICON = {
  burn: ['Fire', ELEMENT_COLOR.Fire], soaked: ['Water', ELEMENT_COLOR.Water], poison: ['Venom', ELEMENT_COLOR.Venom], chill: ['Frost', ELEMENT_COLOR.Frost], sunder: ['Stone', '#e08a5a'],
  root: ['Flora', ELEMENT_COLOR.Flora], blind: ['Gloom', '#9c8fc0'], sleep: ['Gloom', '#ffe48a'], mark: ['strike', '#ff5a5a'], shield: ['ward', '#7fd0ff'],
}
