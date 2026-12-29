// What placement needs to know of each picked tree's mesh, at scale 1. Three-free.
const MANY_FEET = { 'mangrove-stilt': 1.2, 'thorn-knot': 1, 'jungle-banyan': 2.6, 'jungle-kapok': 2.2 } // trees on many feet, whose outer ones may hang: how far out (m) they must find ground

/** `species` (loadTreeArt's Map) as id -> `{ crown, foot, deep }`: the crown's width, how far from its middle it crosses the ground, and how far its foot runs down. */
export function treeSizes(species) {
  return Object.fromEntries([...species].map(([id, { geometry, crown }]) => {
    const p = geometry.attributes.position, ix = geometry.index.array
    let foot = 0
    for (let i = 0; i < ix.length; i += 3) for (let e = 0; e < 3; e++) {
      const a = ix[i + e], b = ix[i + ((e + 1) % 3)], ya = p.getY(a), yb = p.getY(b)
      if (ya < 0 === yb < 0) continue
      const t = ya / (ya - yb)
      foot = Math.max(foot, Math.hypot(p.getX(a) + (p.getX(b) - p.getX(a)) * t, p.getZ(a) + (p.getZ(b) - p.getZ(a)) * t))
    }
    if (!(foot > 0)) throw new Error(`content: ${id} does not reach the ground`)
    return [id, { crown, foot: MANY_FEET[id] ?? foot, deep: -geometry.boundingBox.min.y }]
  }))
}
