// The wild creatures' interrupts over the relay (creature-net.js, prefix `wc`): a creature this client pulled off
// the room's schedule goes out as an anchor, and a peer's anchor eases the same creature back on the same path here
// (WildWorld.interrupts / applyInterrupt). An anchor goes on a change of mode or release, and while a creature is
// still held at most once a second once it has drifted half a metre, since each one restarts the peer's catch-up.
// Anchor: [key, T, x, 0, z, heading, 0, mode, by, ox, oz, dur, releasedAt]; releasedAt null while still held.

import { snap } from './creature-net.js'

const HELD_RESEND_S = 1
const HELD_DRIFT_M = 0.5

export function wildNetLayer(world) {
  const sent = new Map()
  return {
    pending(out) {
      const now = world.now
      for (const r of world.interrupts()) {
        const last = sent.get(r.id)
        const moved = last ? Math.hypot(r.ox - last.ox, r.oz - last.oz) : Infinity
        const same = last && last.mode === r.mode && last.releasedAt === r.releasedAt
        if (same && (r.releasedAt !== null || now - last.t < HELD_RESEND_S || moved < HELD_DRIFT_M)) continue
        sent.set(r.id, { mode: r.mode, releasedAt: r.releasedAt, ox: r.ox, oz: r.oz, t: now })
        out.push([`wc:${r.id}`, snap(now), snap(r.x), 0, snap(r.z), snap(r.heading), 0, r.mode, null, snap(r.ox), snap(r.oz), snap(r.dur), r.releasedAt === null ? null : snap(r.releasedAt)])
      }
      if (sent.size > 64) for (const [id, s] of sent) if (now - s.t > 60) sent.delete(id)
    },
    // A peer's creature this client has not spawned (it is out of range here) has nothing to ease.
    apply(a) {
      const id = a[0].slice(3)
      if (!world.byId.has(id)) return
      world.applyInterrupt({ id, ox: a[9], oz: a[10], dur: a[11], releasedAt: a[12] })
    },
  }
}
