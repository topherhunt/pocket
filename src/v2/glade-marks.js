// Marking a hidden Leafkin glade's entrance (design/pocket/peoples/leafkin.md Glades): she may mark it when she is near its mouth and has either seen a gatherer go in (render/leafkin.js `witnessed`) or found the mouth itself. Pure; PocketHost keeps the marks and main.js asks.

/** `reachM`: how near the mouth point she must stand to mark it after seeing a gatherer go in; `foundM`: how near, in front of the mouth, to mark it unaided. */
export const MARK = { reachM: 12, foundM: 4 }

/**
 * Whether she may mark the glade whose mouth is `mouth` (an Entrances site: x, z the mouth point, nx, nz its outward normal) with her head at `head` ({ x, z }); `witnessed` is whether she has seen its gatherer go in.
 * The mouth is a small dark opening seen only from its front, so finding it unaided means standing in the half-plane before it.
 */
export function markable(mouth, head, witnessed) {
  const dx = head.x - mouth.x, dz = head.z - mouth.z
  const d = Math.hypot(dx, dz)
  if (witnessed && d <= MARK.reachM) return true
  return d <= MARK.foundM && dx * mouth.nx + dz * mouth.nz > 0
}
