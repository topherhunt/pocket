// The Debug panel (design/pocket/systems/v5-client.md §C Debug): a DOM panel over the desktop page, opened by the Debug button or the backquote key. It switches the world overlay and its layers, skips the clock, starts a new game in one click, and reads out the survey flight. It is DOM only; the headset never shows it.

const STYLE = `
.qa-debug-toggle { position: fixed; right: 8px; top: 8px; z-index: 30; font: 12px monospace; padding: 4px 8px; background: #101826; color: #cfe3ff; border: 1px solid #3a4a66; border-radius: 4px; cursor: pointer; }
.qa-debug-panel { position: fixed; right: 8px; top: 40px; z-index: 30; width: 230px; padding: 10px; display: none; flex-direction: column; gap: 6px; font: 12px/1.4 monospace; background: rgba(16, 24, 38, 0.92); color: #cfe3ff; border: 1px solid #3a4a66; border-radius: 4px; }
.qa-debug-panel button { font: inherit; padding: 4px 8px; background: #1d2b44; color: inherit; border: 1px solid #3a4a66; border-radius: 3px; cursor: pointer; }
.qa-debug-panel button.on { background: #2f6b3f; }
.qa-debug-panel label { display: flex; gap: 6px; align-items: center; }
.qa-debug-panel .qa-debug-fly { white-space: pre; min-height: 3.2em; color: #9ec4ff; }
`

/**
 * `overlay` is overlay.js's result, `newGame()` starts the game over, `fly` is { takeoff(), land(), active }, `skipHours(hours)` moves the clock on, `terrain` is terrain.js's result.
 * The result: { open(on), update(text), el } where `text` is the flight read-out.
 */
export function createDebugPanel({ overlay, newGame, fly, skipHours, terrain }) {
  const style = document.createElement('style')
  style.textContent = STYLE
  document.head.append(style)

  const el = (tag, cls, text) => {
    const e = document.createElement(tag)
    e.className = cls
    if (text !== undefined) e.textContent = text
    e.tabIndex = -1 // Space belongs to flight, never to a focused button
    return e
  }
  const toggle = el('button', 'qa-debug-toggle', 'Debug')
  const panel = el('div', 'qa-debug-panel')
  const swap = el('button', 'qa-debug-overlay')
  const ground = el('button', 'qa-debug-terrain')
  const flight = el('button', 'qa-debug-flight')
  const readout = el('div', 'qa-debug-fly')
  const skip = el('button', 'qa-debug-skip', '+5 hours')
  const fresh = el('button', 'qa-debug-new-game', 'New game')
  const layers = el('div', 'qa-debug-layers')

  const paint = () => {
    swap.textContent = overlay.shown ? 'Overlay: on' : 'Overlay: off'
    swap.classList.toggle('on', overlay.shown)
    ground.textContent = terrain.lattice ? 'Terrain: island mesh' : 'Terrain: rooms'
    ground.classList.toggle('on', terrain.lattice)
    flight.textContent = fly.active ? 'Land' : 'Fly'
  }
  swap.addEventListener('click', () => { overlay.show(!overlay.shown); swap.blur(); paint() })
  ground.addEventListener('click', () => { terrain.showLattice(!terrain.lattice); ground.blur(); paint() })
  flight.addEventListener('click', () => { if (fly.active) fly.land(); else fly.takeoff(); flight.blur(); paint() })
  skip.addEventListener('click', () => { skipHours(5); skip.blur() })
  fresh.addEventListener('click', () => newGame())
  for (const { name } of overlay.layers()) {
    const label = document.createElement('label')
    const box = document.createElement('input')
    box.type = 'checkbox'
    box.checked = true
    box.tabIndex = -1
    box.className = `qa-debug-layer-${name}`
    box.addEventListener('change', () => { overlay.setLayer(name, box.checked); box.blur() })
    label.append(box, name)
    layers.append(label)
  }
  panel.append(swap, layers, ground, flight, readout, skip, fresh)
  document.body.append(toggle, panel)

  const open = (on) => {
    panel.style.display = on ? 'flex' : 'none'
    paint()
  }
  toggle.addEventListener('click', () => { open(panel.style.display !== 'flex'); toggle.blur() })
  addEventListener('keydown', (e) => { if (e.code === 'Backquote' && !e.repeat) open(panel.style.display !== 'flex') })
  paint()
  return {
    el: panel,
    open,
    update(text) {
      if (readout.textContent !== text) readout.textContent = text
      flight.textContent = fly.active ? 'Land' : 'Fly'
    },
  }
}
