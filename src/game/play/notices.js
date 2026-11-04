// The lines the game tells her unasked ("Greypup has become Duskmane!"): PocketGame#takeNotices feeds them in, the panel shows the oldest for NOTICE_S seconds or until she dismisses it. Three-free; time is the caller's own clock.

/** How long a notice stays up undismissed, seconds. */
export const NOTICE_S = 8

export class Notices {
  constructor() {
    this.queue = []
    this.shownAt = null
  }

  add(text) {
    this.queue.push(text)
  }

  /** The text to show at time `now`, or null; a notice's seconds start when it first becomes the one shown. */
  current(now) {
    if (this.queue.length > 0 && this.shownAt === null) this.shownAt = now
    if (this.queue.length > 0 && now - this.shownAt >= NOTICE_S) {
      this.dismiss()
      if (this.queue.length > 0) this.shownAt = now
    }
    return this.queue.length === 0 ? null : this.queue[0]
  }

  dismiss() {
    this.queue.shift()
    this.shownAt = null
  }
}
