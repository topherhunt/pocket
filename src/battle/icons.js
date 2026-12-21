// The element and move-type symbols (public/symbols, made by tools/concept/symbols.mjs), tinted for a canvas.
export const ELEMENT_COLOR = { Fire: '#ff6a2b', Water: '#3d8df5', Flora: '#4fbf4f', Stone: '#b3a48e', Wind: '#8fe3d0', Frost: '#d3f2fb', Venom: '#b95fe8', Gloom: '#8f7bd0', Sinew: '#dd9a50' }

let sheet = null, cells = null
const PX = 128, tinted = new Map()

export async function loadIcons() {
  const [list, image] = await Promise.all([
    fetch('/symbols/symbols.json').then((r) => { if (!r.ok) throw new Error(`symbols.json: HTTP ${r.status}`); return r.json() }),
    new Promise((go, no) => { const i = new Image(); i.onload = () => go(i); i.onerror = () => no(new Error('symbols/flat.webp did not load')); i.src = '/symbols/flat.webp' }),
  ])
  cells = new Map(list.names.map((n, i) => [n, [(i % list.across) * PX, Math.floor(i / list.across) * PX]]))
  sheet = image
}

function tint(name, color) {
  const key = `${name} ${color}`
  if (tinted.has(key)) return tinted.get(key)
  const at = cells.get(name in ELEMENT_COLOR ? `element-${name.toLowerCase()}` : `move-${name}`)
  if (!at) throw new Error(`drawIcon: no symbol for ${name}`)
  const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d')
  canvas.width = canvas.height = PX
  ctx.drawImage(sheet, ...at, PX, PX, 0, 0, PX, PX)
  ctx.globalCompositeOperation = 'source-in'
  ctx.fillStyle = color
  ctx.fillRect(0, 0, PX, PX)
  tinted.set(key, canvas)
  return canvas
}

/** Draws the symbol of `name`, an element or a move type, centred at (x, y), `size` px across. */
export function drawIcon(ctx, name, x, y, size, color) {
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(tint(name, color), x - size / 2, y - size / 2, size, size)
}

/** The state a creature is in, as [symbol, colour]: what stands beside its bars. */
export const STATUS_ICON = {
  burn: ['Fire', ELEMENT_COLOR.Fire], soaked: ['Water', ELEMENT_COLOR.Water], poison: ['Venom', ELEMENT_COLOR.Venom], chill: ['Frost', ELEMENT_COLOR.Frost], sunder: ['Stone', '#e08a5a'],
  root: ['hinder', '#8fd06a'], blind: ['Gloom', '#9c8fc0'], sleep: ['Gloom', '#ffe48a'], mark: ['strike', '#ff5a5a'], shield: ['ward', '#7fd0ff'],
}
