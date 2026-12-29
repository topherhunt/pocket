// What of a building lights itself at night, drawn from its manifest entry's `lights`: boxes in game metres (tools/mesh/adaptive/still.py
// game_frame) round each window and lantern. A texel glows where its surface lies in a box and it is bright, so the frames and bars stay dark.
import { readAccessor } from './delight.mjs'
import { readGlbChunks } from '../../tripo-pack.mjs'
import { decodeMap } from '../../mesh/adaptive/stamp.mjs'

// The brightest channel, 0 to 1, at which a texel starts to glow and at which it glows fully: painted wood is below the first, every pane above.
const DARK = 0.5, LIT = 0.64
/** Texels the mask spreads past a UV island's edge, so filtering across the edge draws no dark seam over a pane. */
const SPREAD = 4

/** The built map `bytes` of `file` (heightM tall) as a PAM whose alpha is 255 where plain and 128 where it glows fully, as stamp.mjs glowMask writes it. */
export function windowMask(id, file, bytes, { heightM, lights }) {
  const { json, bin } = readGlbChunks(file), prim = json.meshes[0].primitives[0]
  const pos = readAccessor(json, bin, prim.attributes.POSITION), uv = readAccessor(json, bin, prim.attributes.TEXCOORD_0), idx = readAccessor(json, bin, prim.indices)
  const { pam, start } = decodeMap(bytes), px = Math.sqrt((pam.length - start) / 4)
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]
  for (let i = 0; i < pos.length; i++) { lo[i % 3] = Math.min(lo[i % 3], pos[i]); hi[i % 3] = Math.max(hi[i % 3], pos[i]) }
  const m = heightM / (hi[1] - lo[1]), from = [(lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2]
  const glow = new Int16Array(px * px).fill(-1), lit = lights.map(() => 0) // -1 where no triangle draws

  for (let t = 0; t < idx.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => ({ u: uv[2 * idx[t + k]] * px, v: uv[2 * idx[t + k] + 1] * px, p: from.map((o, n) => (pos[3 * idx[t + k] + n] - o) * m) }))
    const area = (b.u - a.u) * (c.v - a.v) - (c.u - a.u) * (b.v - a.v)
    if (!area) continue
    for (let y = Math.max(0, Math.floor(Math.min(a.v, b.v, c.v))); y < Math.min(px, Math.max(a.v, b.v, c.v)); y++) {
      for (let x = Math.max(0, Math.floor(Math.min(a.u, b.u, c.u))); x < Math.min(px, Math.max(a.u, b.u, c.u)); x++) {
        const du = x + 0.5 - a.u, dv = y + 0.5 - a.v
        const wb = (du * (c.v - a.v) - (c.u - a.u) * dv) / area, wc = ((b.u - a.u) * dv - du * (b.v - a.v)) / area
        if (wb < 0 || wc < 0 || wb + wc > 1) continue
        const at = a.p.map((q, n) => q * (1 - wb - wc) + b.p[n] * wb + c.p[n] * wc), texel = y * px + x
        const box = lights.findIndex((l) => ['x', 'y', 'z'].every((k, n) => at[n] >= l[k][0] && at[n] <= l[k][1]))
        const o = start + 4 * texel, bright = Math.max(pam[o], pam[o + 1], pam[o + 2]) / 255
        const share = box < 0 ? 0 : Math.min(1, Math.max(0, (bright - DARK) / (LIT - DARK)))
        glow[texel] = Math.max(glow[texel], Math.round(127 * share))
        if (share === 1) lit[box]++
      }
    }
  }
  const dark = lit.flatMap((n, i) => n < 20 ? [`${JSON.stringify(lights[i])} (${n} texels)`] : [])
  if (dark.length) throw new Error(`${id}: nothing bright enough to be a window in ${dark.join(', ')}`)

  for (let pass = 0; pass < SPREAD; pass++) {
    const was = glow.slice()
    for (let i = 0; i < was.length; i++) {
      if (was[i] >= 0) continue
      const x = i % px
      glow[i] = Math.max(-1, x ? was[i - 1] : -1, x < px - 1 ? was[i + 1] : -1, was[i - px] ?? -1, was[i + px] ?? -1)
    }
  }
  for (let i = 0; i < glow.length; i++) pam[start + 4 * i + 3] = 255 - Math.max(0, glow[i])
  return { pam, lit }
}
