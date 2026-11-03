// The desk readout: hit points, position and the frame's cost, as qa- addressable lines in #hud. A headset panel replaces it when panels land (v5-client.md §B).
import { MAX_HP } from '../../v2/vitals.js'

const LINES = ['hp', 'pos', 'info', 'ms']

export function createHud(root) {
  const el = Object.fromEntries(LINES.map((k) => {
    const d = document.createElement('div')
    d.className = `qa-hud-${k}`
    root.append(d)
    return [k, d]
  }))
  return {
    /** `lines` is { pos, info, ms } text; `hp` the Health's. */
    set(hp, lines) {
      el.hp.textContent = `hp ${hp}/${MAX_HP}`
      for (const k of ['pos', 'info', 'ms']) el[k].textContent = lines[k]
    },
  }
}
