// Regional fences built in code (props/list.md per coast): one run of ground points in the town's frame, as render/trades.js's fields hand them over, drawn into the town's prop arrays. A gate is the gap between two runs.
import THREE from '../../three-instance.js'
import { LAYER } from '../../textures.js'
import { TINT } from '../../buildings/parts.js'
import { addGeometry } from './signposts.js'
import { mulberry32 } from '../../sim/mathx.js'

const WHITE = [1, 1, 1]
const JUNIPER = [3.0, 2.8, 2.6]
const BAMBOO = [1.5, 1.4, 0.75]
const MUD = [1.2, 0.86, 0.56]
const ID = new THREE.Matrix4()
const V = (x, y, z) => new THREE.Vector3(x, y, z)

// Flat-shaded triangles gathered per material, flushed as one geometry each.
function sink() {
  const parts = new Map()
  const tri = (layer, tint, ...vs) => {
    const k = `${layer}|${tint}`
    if (!parts.has(k)) parts.set(k, { layer, tint, p: [] })
    for (const v of vs) parts.get(k).p.push(v.x, v.y, v.z)
  }
  const flush = (out) => {
    for (const { layer, tint, p } of parts.values()) {
      const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(p, 3))
      g.computeVertexNormals()
      addGeometry(out, g, ID, layer, tint)
    }
  }
  return { tri, flush }
}

// A crooked pole through `path` (Vector3s), `sides` sides of radius r, every ring jittered; capped with a point at the top end when `cap`.
function pole(s, rand, path, r, sides, layer, tint, cap = false) {
  const turn = rand() * 6.28
  const rings = path.map((c, i) => {
    const d = path[Math.min(i + 1, path.length - 1)].clone().sub(path[Math.max(i - 1, 0)]).normalize()
    const a = Math.abs(d.y) < 0.9 ? V(0, 1, 0) : V(1, 0, 0)
    const u = a.cross(d).normalize()
    const w = d.clone().cross(u)
    return Array.from({ length: sides }, (_, k) => {
      const t = turn + (k + (rand() - 0.5) * 0.4) * ((Math.PI * 2) / sides)
      const rr = r * (0.8 + rand() * 0.4)
      return c.clone().addScaledVector(u, Math.cos(t) * rr).addScaledVector(w, Math.sin(t) * rr)
    })
  })
  for (let i = 1; i < rings.length; i++) {
    for (let k = 0; k < sides; k++) {
      const k1 = (k + 1) % sides
      const [a0, a1, b0, b1] = [rings[i - 1][k], rings[i - 1][k1], rings[i][k], rings[i][k1]]
      s.tri(layer, tint, a0, b1, a1, a0, b0, b1)
    }
  }
  if (!cap) return
  const top = rings.at(-1)
  const tip = path.at(-1).clone().add(path.at(-1).clone().sub(path.at(-2)).setLength(r * 0.8))
  for (let k = 0; k < sides; k++) s.tri(layer, tint, top[k], tip, top[(k + 1) % sides])
}

// An upright from ground point p, `h` tall, leaning and kinked `kink` m at its middle.
function upright(rand, p, h, kink) {
  const lean = V((rand() - 0.5) * 0.08, 0, (rand() - 0.5) * 0.08)
  const mid = p.clone().add(V((rand() - 0.5) * kink, h / 2, (rand() - 0.5) * kink)).addScaledVector(lean, 0.5)
  return [p.clone().add(V(0, -0.1, 0)), mid, p.clone().add(V(0, h, 0)).add(lean)]
}

// A rail from a to b at height y over each, overshooting both by `over` and sagging `sag` at its middle, set `side` m off the line.
function rail(rand, a, b, y, over, sag, side) {
  const d = b.clone().sub(a).setY(0).normalize()
  const n = V(-d.z, 0, d.x).multiplyScalar(side)
  const p = a.clone().addScaledVector(d, -over).add(n).setY(a.y + y + (rand() - 0.5) * 0.05)
  const q = b.clone().addScaledVector(d, over).add(n).setY(b.y + y + (rand() - 0.5) * 0.05)
  return [p, p.clone().lerp(q, 0.5).add(V(0, -sag, 0)), q]
}

const STYLES = {
  // Split rails, three-sided, lapped on the outside of hand-split posts.
  forest(s, rand, pts) {
    for (const p of pts) pole(s, rand, upright(rand, p, 1.1 + rand() * 0.12, 0.02), 0.07, 5, LAYER.BARK, WHITE, true)
    for (let i = 1; i < pts.length; i++) {
      for (const y of [0.45, 0.85]) pole(s, rand, rail(rand, pts[i - 1], pts[i], y, 0.12, 0.03, 0.07 * (i % 2 ? 1 : -1)), 0.055, 3, LAYER.TIMBER_BEAM, WHITE)
    }
  },
  // Stakes with withies woven between them: a wavy panel that bulges out and in between stakes, its top ragged.
  swamp(s, rand, pts) {
    const stakes = []
    for (let i = 1; i < pts.length; i++) {
      const n = Math.max(2, Math.ceil(pts[i - 1].distanceTo(pts[i]) / 0.7))
      for (let k = i === 1 ? 0 : 1; k <= n; k++) stakes.push(pts[i - 1].clone().lerp(pts[i], k / n))
    }
    for (const p of stakes) pole(s, rand, upright(rand, p, 0.95 + rand() * 0.15, 0.03), 0.035, 3, LAYER.BARK, WHITE, true)
    const line = []
    stakes.forEach((p, i) => {
      if (i > 0) {
        const q = stakes[i - 1]
        const d = p.clone().sub(q).setY(0).normalize()
        line.push({ p: q.clone().lerp(p, 0.5), n: V(-d.z, 0, d.x).multiplyScalar(0.03 * (i % 2 ? 1 : -1)) })
      }
      line.push({ p, n: V() })
    })
    const t = 0.02
    let prev = null
    for (const { p, n } of line) {
      const d = (prev ? p.clone().sub(prev.p) : V(1, 0, 0)).setY(0).normalize()
      const across = V(-d.z, 0, d.x).multiplyScalar(t)
      const lo = p.y + 0.1
      const hi = p.y + 0.72 + (rand() - 0.5) * 0.1
      const c = { p, out: [lo, hi].map((y) => p.clone().setY(y).add(n).add(across)), in: [lo, hi].map((y) => p.clone().setY(y).add(n).sub(across)) }
      if (prev) {
        s.tri(LAYER.THATCH, TINT.reed, prev.out[0], c.out[0], c.out[1], prev.out[0], c.out[1], prev.out[1])
        s.tri(LAYER.THATCH, TINT.reed, prev.in[0], c.in[1], c.in[0], prev.in[0], prev.in[1], c.in[1])
        s.tri(LAYER.THATCH, TINT.reed, prev.out[1], c.out[1], c.in[1], prev.out[1], c.in[1], prev.in[1])
      }
      prev = c
    }
  },
  // Canes lashed upright to two bamboo rails between thicker posts.
  jungle(s, rand, pts) {
    for (const p of pts) pole(s, rand, upright(rand, p, 1.25, 0.01), 0.05, 5, LAYER.PLASTER, BAMBOO, true)
    for (let i = 1; i < pts.length; i++) {
      const [a, b] = [pts[i - 1], pts[i]]
      for (const y of [0.3, 0.9]) pole(s, rand, rail(rand, a, b, y, 0.08, 0.01, 0.05), 0.03, 4, LAYER.PLASTER, BAMBOO)
      const n = Math.max(2, Math.round(a.distanceTo(b) / 0.42))
      for (let k = 1; k < n; k++) {
        const p = a.clone().lerp(b, (k + (rand() - 0.5) * 0.3) / n)
        const d = b.clone().sub(a).setY(0).normalize()
        pole(s, rand, upright(rand, p.add(V(-d.z, 0, d.x).multiplyScalar(0.085)), 1.0 + rand() * 0.15, 0.01), 0.025, 3, LAYER.PLASTER, BAMBOO)
      }
    }
  },
  // A low mud wall, its top slumped round and wandering in height, closed at both ends of the run.
  desert(s, rand, pts) {
    const prof = (h) => [[-0.19, -0.15], [-0.17, h - 0.06], [-0.09, h + 0.02], [0.09, h + 0.02], [0.17, h - 0.06], [0.19, -0.15]]
    const at = []
    for (let i = 1; i < pts.length; i++) {
      const n = Math.max(1, Math.ceil(pts[i - 1].distanceTo(pts[i]) / 0.7))
      for (let k = i === 1 ? 0 : 1; k <= n; k++) at.push(pts[i - 1].clone().lerp(pts[i], k / n))
    }
    const rings = at.map((p, i) => {
      const d = at[Math.min(i + 1, at.length - 1)].clone().sub(at[Math.max(i - 1, 0)]).setY(0).normalize()
      const n = V(-d.z, 0, d.x)
      const wob = (rand() - 0.5) * 0.04
      return prof(0.8 + (rand() - 0.5) * 0.12).map(([x, y]) => p.clone().addScaledVector(n, x + wob).add(V(0, y, 0)))
    })
    for (let i = 1; i < rings.length; i++) {
      for (let k = 1; k < 6; k++) {
        const [a0, a1, b0, b1] = [rings[i - 1][k - 1], rings[i - 1][k], rings[i][k - 1], rings[i][k]]
        s.tri(LAYER.PLASTER, MUD, a0, a1, b1, a0, b1, b0)
      }
    }
    for (const [r, flip] of [[rings[0], false], [rings.at(-1), true]]) {
      for (let k = 2; k < 6; k++) s.tri(LAYER.PLASTER, MUD, ...(flip ? [r[0], r[k], r[k - 1]] : [r[0], r[k - 1], r[k]]))
    }
  },
  // Low and earthy beside the adobe: crooked grey juniper posts and two thin crooked poles.
  canyon(s, rand, pts) {
    for (const p of pts) pole(s, rand, upright(rand, p, 0.85 + rand() * 0.15, 0.22), 0.065, 5, LAYER.TIMBER_BEAM, JUNIPER, true)
    for (let i = 1; i < pts.length; i++) {
      for (const y of [0.32, 0.64]) {
        const r = rail(rand, pts[i - 1], pts[i], y, 0.1, 0.04, 0.06 * (i % 2 ? 1 : -1))
        r[1].add(V((rand() - 0.5) * 0.08, 0, (rand() - 0.5) * 0.08))
        pole(s, rand, r, 0.04, 4, LAYER.TIMBER_BEAM, JUNIPER)
      }
    }
  },
}
STYLES.snow = STYLES.forest

/** One fence run along `pts` (ground points in the town's frame) in `biome`'s style, into prop arrays `out`. Seeded off its first point, so a run keeps its shape. */
export function fenceRun(out, pts, biome) {
  const style = STYLES[biome]
  if (!style) throw new Error(`fenceRun: no fence for biome ${biome}`)
  const rand = mulberry32(Math.round(pts[0].x * 97) * 7919 + Math.round(pts[0].z * 89))
  const s = sink()
  style(s, rand, pts)
  s.flush(out)
}
