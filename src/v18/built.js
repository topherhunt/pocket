// What is cut through and left standing in v18's rock: tunnels and rock arches, as fields laid over the ground's own (field.js). Three-free.
import { noise2, noise3, clamp, lerp, smoothstep } from '../v16/noise.js'
import { RES } from './relief.js'

const MOUTH = 3.5 // how far (m) a bore runs on past its ends, and an arch into the rock

const O = [0, 0, 0, 0]
/** A bore's section t metres along: [sideways offset, floor, half-width, height], the same array each time. Past its ends the floor climbs, so it never trenches the ground outside. */
export function section(l, t) {
  const q = clamp(t / l.len, 0, 1), e = Math.sin(Math.PI * q), wide = 0.5 + 0.5 * noise2((q * l.len) / 6, 0.5, l.seed), high = 0.5 + 0.5 * noise2((q * l.len) / 8, 9.5, l.seed)
  O[0] = Math.min(3, l.len * 0.07) * e * noise2((q * l.len) / 14, 3.5, l.seed); O[1] = lerp(l.ay, l.by, q) + 0.5 * Math.max(0, -t, t - l.len); O[2] = l.half + 1.1 * wide * wide; O[3] = l.tall + 0.7 * high * e
  return O
}

/** links -> null where none is a tunnel or an arch, else { at(k, x, y, z, d), bot(k), top(k), under(x, y, z) }. under: 0..1, how far inside a tunnel a point lies. */
export function makeBuilt(D, links) {
  const { w, x0, z0, S } = D, list = links.filter((l) => l.kind === 'tunnel' || l.kind === 'arch').map((l) => { const len = Math.hypot(l.bx - l.ax, l.bz - l.az); return { ...l, len, dx: (l.bx - l.ax) / len, dz: (l.bz - l.az) / len } })
  if (!list.length) return null
  const of = new Map() // cell -> the links over it
  list.forEach((l, q) => {
    const far = MOUTH + 1 + (l.kind === 'arch' ? l.w * 1.6 + 1.5 : 5), i0 = Math.floor((Math.min(l.ax, l.bx) - far - x0) / RES), i1 = Math.ceil((Math.max(l.ax, l.bx) + far - x0) / RES), j0 = Math.floor((Math.min(l.az, l.bz) - far - z0) / RES), j1 = Math.ceil((Math.max(l.az, l.bz) + far - z0) / RES)
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const px = x0 + i * RES - l.ax, pz = z0 + j * RES - l.az, t = px * l.dx + pz * l.dz; if (t < -MOUTH - 1 || t > l.len + MOUTH + 1 || Math.abs(pz * l.dx - px * l.dz) > far - MOUTH) continue; const k = j * w + i; if (!of.has(k)) of.set(k, []); of.get(k).push(q) }
  })
  const bore = (l, x, y, z) => {
    const px = x - l.ax, pz = z - l.az, t = px * l.dx + pz * l.dz
    section(l, t)
    const s = pz * l.dx - px * l.dz - O[0]
    return Math.max((Math.hypot(s / O[2], Math.max(y - O[1], 0) / O[3]) - 1) * Math.min(O[2], O[3]) + 0.3 * noise3(x / 3.1, y / 3.1, z / 3.1, S + 440), O[1] - y, Math.abs(t - l.len / 2) - l.len / 2 - MOUTH)
  }
  // An arch: a humped deck over an underside that springs from both walls to a crown.
  const span = (l, x, y, z) => {
    const px = x - l.ax, pz = z - l.az, t = px * l.dx + pz * l.dz, s = Math.abs(pz * l.dx - px * l.dz), q = clamp(t / l.len, 0, 1), c = (2 * q - 1) ** 2
    const deck = lerp(l.ay, l.by, q) + 0.04 * l.len * (1 - c), thick = 1.2 + 0.025 * l.len + l.rise * (1 - Math.sqrt(1 - c)) + 0.5 * noise3(x / 5, y / 5, z / 5, S + 430), hw = l.w * (1 + 0.5 * c) + 0.35 * noise3(x / 6, y / 4, z / 6, S + 431)
    return Math.max(y - deck, deck - thick - y, s - hw, Math.max(-t, t - l.len) - MOUTH)
  }
  return {
    at(k, x, y, z, d) { const o = of.get(k); if (o) for (const q of o) { const l = list[q]; d = l.kind === 'arch' ? Math.min(d, span(l, x, y, z)) : Math.max(d, -bore(l, x, y, z)) } return d },
    bot(k) { let v = Infinity; for (const q of of.get(k) ?? []) { const l = list[q]; v = Math.min(v, Math.min(l.ay, l.by) - 2 - (l.kind === 'arch' ? l.rise + 2 : 0)) } return v },
    top(k) { let v = -Infinity; for (const q of of.get(k) ?? []) { const l = list[q]; v = Math.max(v, Math.max(l.ay, l.by) + 0.04 * l.len + 2) } return v },
    cells: of,
    under(x, y, z) { let v = 0; for (const l of list) if (l.kind === 'tunnel') { const px = x - l.ax, pz = z - l.az, t = px * l.dx + pz * l.dz; if (t < -4 || t > l.len + 4) continue; section(l, t); if (y > O[1] - 0.7 && y < O[1] + O[3] + 1.5 && Math.abs(pz * l.dx - px * l.dz - O[0]) < O[2] + 1.5) v = Math.max(v, smoothstep(-2, 1.5, Math.min(t, l.len - t))) } return v },
  }
}
