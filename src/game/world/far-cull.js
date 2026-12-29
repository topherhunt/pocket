// Which far trees are worth a card. Past CULL_M the haze has taken a tree to its ground's colour, so only one that stands against the sky is drawn; and past HIDE_M none is that a rise beside it hides from her. Both are told from how high the land climbs, as seen from the tree's own top, along DIRS ways round, worked out once as it is planted. Three-free. Design: design/pocket/flora/ragged-trees.md "What the game draws".
import { isFar } from './tree-swap.js'

export const CULL_M = 1000
export const HIDE_M = 500
const DIRS = 16, FROM = 32 // metres from the tree at which the look round starts: any nearer is its own ground
const RISE_M = 450 // how far off a rise may hide it, less than HIDE_M by a clump's reach
const SPARE_M = 5 // how much higher than its top a rise must be to hide it: the relief is coarse
const SEA_M = 6000 // where the sea's horizon is taken to lie
const SLACK = 0.003 // rise over run by which a tree must clear the land behind it to come, or fall short of it to go
export const SWEEP_S = 1 // how often each far card is asked again
export const SWEEP_MS = 0.1 // the most a frame may spend asking, past which the rest waits
const BATCH = 16 // asked between looks at the clock

/** Asks after `n` things in turn, each once in SWEEP_S, a few a frame and within SWEEP_MS; the first step asks after all. */
export class Sweep {
  constructor(n) {
    this.n = n
    this.next = 0
    this.owed = n
    this.last = null
  }

  /** Once a frame: calls `ask` with the index of each thing now due. */
  step(ask, clock = () => performance.now()) {
    const start = clock(), first = this.last === null
    if (!first) this.owed = Math.min(this.n, this.owed + (this.n * (start - this.last)) / (1000 * SWEEP_S))
    this.last = start
    for (let done = 0; this.owed >= 1; done++) {
      if (!first && done && done % BATCH === 0 && clock() - start >= SWEEP_MS) return
      ask(this.next)
      this.next = (this.next + 1) % this.n
      this.owed--
    }
  }
}

/** The island's shape: `data`, a square of the highest ground in each cell, in tenths of a metre, over -half to half either way (public/world-v19/relief.bin). */
export class Relief {
  constructor(data, half) {
    this.data = data
    this.half = half
    this.side = Math.sqrt(data.length)
    if (!Number.isInteger(this.side)) throw new Error(`relief: ${data.length} cells are no square`)
    this.res = (2 * half) / this.side
  }

  /** The highest ground (m) about (x, z), 0 at sea and beyond the edge. */
  at(x, z) {
    const i = Math.floor((x + this.half) / this.res), j = Math.floor((z + this.half) / this.res)
    return i < 0 || j < 0 || i >= this.side || j >= this.side ? 0 : this.data[j * this.side + i] / 10
  }
}

/** What stands round a tree or clump at (x, z) whose top is `top` high: `{ sky, rise }`, each the steepest climb from that top along every way, `sky` to any land or the sea's horizon and `rise` to what is near enough and high enough to hide it. */
export function outlook({ x, z, top }, relief) {
  const sky = new Float32Array(DIRS).fill(-top / SEA_M), rise = new Float32Array(DIRS).fill(-Infinity)
  for (let d = 0; d < DIRS; d++) {
    const a = (d / DIRS) * 2 * Math.PI, ux = Math.cos(a), uz = Math.sin(a)
    for (let s = FROM; s < 2 * relief.half; s += Math.max(relief.res, s * 0.06)) {
      const over = relief.at(x + ux * s, z + uz * s) - top
      sky[d] = Math.max(sky[d], over / s)
      if (s < RISE_M) rise[d] = Math.max(rise[d], (over - SPARE_M) / s)
    }
  }
  return { sky, rise }
}

/** Whether what stands at (o.x, o.z), `o.top` high and with `o.outlook`, is worth drawing from `head`, `d` metres off; `gone` is whether it is left out now. */
export function worth(o, head, d, gone) {
  if (!isFar(d, HIDE_M, gone)) return true
  const dx = head.x - o.x, dz = head.z - o.z, up = (o.top - head.y) / Math.hypot(dx, dz), slack = gone ? SLACK : -SLACK
  const way = (Math.atan2(dz, dx) / (2 * Math.PI) + 1) * DIRS, i = Math.floor(way), { sky, rise } = o.outlook
  // Hidden only if it is so along both of the ways that lie either side of her.
  if (Math.min(rise[i % DIRS], rise[(i + 1) % DIRS]) > slack - up) return false
  if (!isFar(d, CULL_M, gone)) return true
  const j = i + DIRS / 2, f = way - i
  return up > sky[j % DIRS] * (1 - f) + sky[(j + 1) % DIRS] * f + slack
}
