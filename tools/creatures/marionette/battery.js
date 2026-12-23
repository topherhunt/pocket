// A headset test's speed battery: each state forward and then in reverse, so a warming headset does not read as a cost, with an empty scene between. The far creatures' states are here; tools/trees/wood/headset.js brings its own.
import { quantile, r2 } from '/src/v2/perf-trace.js'

const SETTLE_MS = 800
const MEASURE_MS = 2500
const MIN_FRAMES = 20
/** 160 is the game's limit (DRAW.max). The larger ones push past the display's own rate, which hides any cost that fits in a frame. */
export const CROWDS = [160, 640, 1280]
const HOWS = ['puppet', 'card', 'mesh']

export const CREATURE_STATES = CROWDS.flatMap((n) => HOWS.map((how) => ({ how, n })))

function stepsOf(states) {
  const out = []
  for (const [round, list] of [[1, states], [2, states.toReversed()]]) list.forEach((s, i) => { if (i % 3 === 0) out.push({ how: 'none', n: 0, round }); out.push({ ...s, round }) })
  out.push({ how: 'none', n: 0, round: 2 })
  return out
}

export class Battery {
  /** `mode` names the trace for scripts/trace-report.mjs; `states` are `{ how, n }`. */
  constructor(mode, states, context) {
    this.mode = mode
    this.context = context
    this.steps = stepsOf(states)
    this.at = 0
    this.samples = []
    this.startedAt = new Date().toISOString()
    this.t0 = performance.now()
    this.#begin(this.t0)
  }

  get step() { return this.steps[this.at] }
  get done() { return this.at >= this.steps.length }

  #begin(now) {
    this.from = now
    this.head = null
    this.f = { ms: [], js: 0, render: 0, calls: 0, tris: 0, move: 0, turn: 0 }
  }

  /** One frame. Its draw is this step's; its interval, `ms`, is the frame before, which the settling time makes the same step's. */
  frame({ now, ms, jsMs, renderMs, calls, tris, head }) {
    const into = now - this.from, { f } = this
    if (into < SETTLE_MS) return
    this.head ??= head
    f.ms.push(ms)
    f.js += jsMs
    f.render += renderMs
    f.calls += calls
    f.tris += tris
    f.move = Math.max(f.move, Math.hypot(head.x - this.head.x, head.y - this.head.y, head.z - this.head.z))
    const d = head.yaw - this.head.yaw
    f.turn = Math.max(f.turn, Math.abs(Math.atan2(Math.sin(d), Math.cos(d))))
    if (into < SETTLE_MS + MEASURE_MS || f.ms.length < MIN_FRAMES) return
    const n = f.ms.length, sorted = f.ms.toSorted((a, b) => a - b), hz = this.context.refreshHz
    this.samples.push({
      ...this.step, t: r2(now - this.t0), frames: n,
      ms: r2(sorted.reduce((s, v) => s + v, 0) / n), p50: r2(quantile(sorted, 0.5)), p95: r2(quantile(sorted, 0.95)), max: r2(sorted[n - 1]),
      late: hz ? r2(sorted.filter((v) => v > 1500 / hz).length / n) : null, // share of frames that missed the display's rate
      jsMs: r2(f.js / n), renderMs: r2(f.render / n), calls: Math.round(f.calls / n), tris: Math.round(f.tris / n),
      moveCm: Math.round(f.move * 100), turnDeg: Math.round((f.turn * 180) / Math.PI),
    })
    this.at++
    this.#begin(now)
  }

  trace(aborted) {
    return { mode: this.mode, startedAt: this.startedAt, seconds: r2((performance.now() - this.t0) / 1000), aborted, context: this.context, samples: this.samples }
  }
}
