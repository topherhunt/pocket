// The opening wreck (bible §7; quests/opening.md beats 1-2; design/pocket/workstreams/shipwrecks.md deliverable 1): the kit laid round the opening cove planWorld sites, inside the clearing its SiteRegistry entry holds (OPENING.clear). Three-free.

import { OPENING } from './world-plan.js'

// Each piece's longest side in metres and how many remesh tiers shipped (a remesh drops a tier no seal holds). Every piece is laid with its long axis on local +x (render/wrecks.js turns the mast's off z); a hull half's intact end, stem or transom, is its +x end. The props' crates, barrels, sacks and rope coils are town-props.js's TOWN_PROPS.
export const WRECK_KIT = {
  'hull-bow': { size: 12, tiers: 3 },
  'hull-stern': { size: 12, tiers: 3 },
  'mast-broken': { size: 14, tiers: 3 },
  'yard-sail': { size: 9, tiers: 3 },
  'sailcloth-heap': { size: 3, tiers: 3 },
  'plank-debris': { size: 2.5, tiers: 2 },
  'sea-chest': { size: 0.9, tiers: 3 },
}

// The hull's two halves lie along the tideline, `out` m seaward of the first wet ground, rolled `roll` radians onto their seaward side so the deck faces the cove, their broken ends `overlap` m into each other. The cargo spills up the shingle `spill` m inland of the hull and `fan` m to either side of its middle, never within `keep` m of the spawn.
export const WRECK = { out: 1, roll: 1.2, overlap: 0.8, offset: 6, spill: [4, 20], fan: 12, keep: 3 }
// The cargo up the shingle, [id, count]; the ones `LOOT` names are salvage.
const CARGO = [['crate', 4], ['barrel', 3], ['sea-chest', 1], ['rope-coil', 2], ['grain-sack', 2], ['plank-debris', 2]]
export const LOOT = new Set(['crate', 'barrel', 'sea-chest'])

function hash(...ns) {
  let h = 2166136261
  for (const n of ns) h = Math.imul(h ^ Math.round(n * 100), 16777619)
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909)
    return ((h ^= h >>> 16) >>> 0) / 4294967296
  }
}

/**
 * The opening wreck round `spawn` (planWorld's `{ x, z, nx, nz }`, its unit
 * pointing inland) as { pieces, anchors }: each piece `{ id, x, z, yaw, roll,
 * r, loot }` with its long axis (local +x) at `yaw` and rolled `roll` about it,
 * `r` the radius it keeps clear; anchors are the beats' spots `{ x, z }`. `half`
 * is a piece's half extents { hx, hz } as loaded; `wet(x, z)` the plan's own
 * water test. Throws where the cove has no tideline or a piece would leave the
 * opening's clearing.
 */
export function layoutOpeningWreck(spawn, { half, wet }) {
  const { nx, nz } = spawn
  const tx = -nz, tz = nx
  // Inland metres `s` and metres `l` along the shore (towards +t) from the spawn.
  const at = (s, l) => ({ x: spawn.x + nx * s + tx * l, z: spawn.z + nz * s + tz * l })
  // A yaw laying local +x along (ax, az).
  const along = (ax, az) => Math.atan2(-az, ax)
  let tide = null
  for (let s = 0; s > -OPENING.clear; s--) {
    const p = at(s, WRECK.offset)
    if (wet(p.x, p.z)) { tide = s; break }
  }
  if (tide === null) throw new Error('layoutOpeningWreck: no tideline within the opening\'s clearing')
  const hullS = tide - WRECK.out
  const rand = hash(spawn.x, spawn.z, 7741)
  const pieces = []
  const put = (id, s, l, yaw, roll = 0) => {
    const { hx, hz } = half[id]
    const p = at(s, l)
    pieces.push({ id, x: p.x, z: p.z, yaw, roll, r: Math.hypot(hx, hz), loot: LOOT.has(id) })
  }
  // The halves' broken ends meet at the hull's middle, the bow towards +t. With local +x along t a negative roll turns the deck (local +y) inland, so the stern, turned end for end, rolls the other way.
  const bowHalf = half['hull-bow'].hx, sternHalf = half['hull-stern'].hx
  put('hull-bow', hullS, WRECK.offset + bowHalf - WRECK.overlap / 2, along(tx, tz), -WRECK.roll)
  put('hull-stern', hullS, WRECK.offset - sternHalf + WRECK.overlap / 2, along(-tx, -tz), WRECK.roll)
  // The mast stood on the deck, so with the deck to the cove it lies up the shingle; the yard beside it.
  const mastLen = half['mast-broken'].hx
  put('mast-broken', hullS + 3 + mastLen, WRECK.offset + 2, along(nx * 0.97 + tx * 0.26, nz * 0.97 + tz * 0.26))
  put('yard-sail', hullS + 4 + half['yard-sail'].hx, WRECK.offset - 4, along(nx * 0.9 - tx * 0.44, nz * 0.9 - tz * 0.44))
  // The sailcloth over the shipmate (beat 4), up the shingle past the stern.
  put('sailcloth-heap', hullS + 8, WRECK.offset - 13, rand() * Math.PI * 2)
  const taken = pieces.map((p) => ({ x: p.x, z: p.z, r: p.r }))
  // The mast and yard are long: their footprints are their own lines, sampled every metre.
  for (const p of pieces.slice(2, 4)) {
    const c = Math.cos(p.yaw), sn = -Math.sin(p.yaw), hx = half[p.id].hx
    for (let u = -hx; u <= hx; u++) taken.push({ x: p.x + c * u, z: p.z + sn * u, r: half[p.id].hz })
  }
  // The hull halves likewise along the tideline.
  for (const p of pieces.slice(0, 2)) {
    const c = Math.cos(p.yaw), sn = -Math.sin(p.yaw), hx = half[p.id].hx
    for (let u = -hx; u <= hx; u += 2) taken.push({ x: p.x + c * u, z: p.z + sn * u, r: 2.5 })
  }
  const clear = (x, z, r) => !wet(x, z) && Math.hypot(x - spawn.x, z - spawn.z) > WRECK.keep + r && taken.every((q) => Math.hypot(q.x - x, q.z - z) > q.r + r + 0.3)
  for (const [id, n] of CARGO) {
    let placed = 0
    for (let tries = 0; tries < 200 && placed < n; tries++) {
      const s = hullS + WRECK.spill[0] + rand() * (WRECK.spill[1] - WRECK.spill[0])
      const l = WRECK.offset + (rand() * 2 - 1) * WRECK.fan
      const p = at(s, l)
      const r = Math.hypot(half[id].hx, half[id].hz)
      if (!clear(p.x, p.z, r)) continue
      put(id, s, l, rand() * Math.PI * 2)
      taken.push({ x: p.x, z: p.z, r })
      placed++
    }
    if (placed < n) throw new Error(`layoutOpeningWreck: room for ${placed} of ${n} ${id}`)
  }
  // Beat 2's survivor drags a crate out of the surf past the bow.
  const bowEnd = WRECK.offset + 2 * bowHalf + 3
  put('crate', tide + 0.5, bowEnd, rand() * Math.PI * 2)
  const anchors = { hull: at(hullS, WRECK.offset), survivor: at(tide + 1.5, bowEnd + 1.2), sailcloth: at(hullS + 8, WRECK.offset - 13) }
  for (const p of [...pieces, ...Object.values(anchors)]) {
    const d = Math.hypot(p.x - spawn.x, p.z - spawn.z) + (p.r ?? 0)
    if (d > OPENING.clear) throw new Error(`layoutOpeningWreck: ${p.id ?? 'an anchor'} reaches ${d.toFixed(0)} m from the spawn, past the opening's ${OPENING.clear} m clearing`)
  }
  return { pieces, anchors }
}
