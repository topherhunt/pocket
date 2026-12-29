// When to ask again after things that change only with how far off she is. Each sleeps until she has gone as far as she must before it could change, so a frame costs nothing while she stands and next to nothing as she moves, however many there are. Three-free. Design: design/pocket/flora/ragged-trees.md "What the game draws".
import { metres } from './tree-swap.js'

/** She must be this far (m) from where she last was before anything wakes, so what it does may come this much late. */
export const STEP_M = 0.5
const RING = 1024 // steps ahead that can be slept; what would sleep longer is asked once in that many

export class Wakes {
  /** For things numbered 0 to n - 1, none asleep yet. */
  constructor(n) {
    // Each step has a chain of what wakes at it: `first` by step, then `next` and `prev` by thing; `step` is where a thing is, -1 if awake.
    this.first = new Int32Array(RING).fill(-1)
    this.next = new Int32Array(n)
    this.prev = new Int32Array(n)
    this.step = new Int32Array(n).fill(-1)
    this.due = new Int32Array(n)
    this.gone = 0 // metres she has travelled
    this.at = null
  }

  /** Lets `i` sleep until she has gone `far` metres more. */
  sleep(i, far) {
    this.#rouse(i)
    const now = Math.floor(this.gone / STEP_M), to = Math.min(now + RING - 1, Math.max(now + 1, Math.floor((this.gone + far) / STEP_M))) % RING, was = this.first[to]
    this.step[i] = to
    this.next[i] = was
    this.prev[i] = -1
    if (was >= 0) this.prev[was] = i
    this.first[to] = i
  }

  #rouse(i) {
    const at = this.step[i], next = this.next[i], prev = this.prev[i]
    if (at < 0) return
    if (prev >= 0) this.next[prev] = next; else this.first[at] = next
    if (next >= 0) this.prev[next] = prev
    this.step[i] = -1
  }

  /** Once a frame: calls `ask` with each thing whose sleep is over with her at `head`; it sleeps again only if told to. */
  wake(head, ask) {
    if (!this.at) { this.at = { x: head.x, y: head.y, z: head.z }; return }
    const d = metres(head, this.at)
    if (d < STEP_M) return
    const from = Math.floor(this.gone / STEP_M)
    this.gone += d
    this.at.x = head.x; this.at.y = head.y; this.at.z = head.z
    const to = Math.min(from + RING, Math.floor(this.gone / STEP_M))
    let n = 0
    // All are roused before any is asked, for asking puts things back to sleep.
    for (let s = from + 1; s <= to; s++) for (let i; (i = this.first[s % RING]) >= 0;) { this.#rouse(i); this.due[n++] = i }
    for (let k = 0; k < n; k++) ask(this.due[k])
  }
}
