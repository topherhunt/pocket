/**
 * How much of a creature's picture a clip changes: the idle's measure of looking alive.
 *
 * Each frame is drawn into a small depth-buffered image from the battle camera's elevation, two
 * three-quarter views, with every pixel remembering which point of the bind-pose surface it shows.
 * A pixel has changed from the first frame when the surface point it shows is not shown within `STEP`
 * pixels of it in the other frame: an edge or a surface moved further than that, which on a textured
 * model is a visible change of colour.
 */

import type { M34, Vec3 } from "../glb.ts";
import { type Skin, readSkin, skinned, worldsAt } from "./body-check.ts";
import type { Solved } from "./gait.ts";
import { cross, dot, norm } from "./skeleton.ts";

/** Pixels across the larger side of the first frame's picture, about a unit's size on the battle screen. */
const RES = 160;
/** The battle camera's elevation (render3d/battle/camera.ts). */
const ELEVATION = (50 * Math.PI) / 180;
/** Views from the front quarter on each side, in radians off the creature's forward (+X). */
const AZIMUTHS = [Math.PI / 3, -Math.PI / 3];
/** Pixels a surface point must move to count: at battle scale, less does not read as motion. */
export const STEP = 2;
/**
 * The least share of its picture an idle must change somewhere in its cycle: a little under the
 * Bellbearer's 7.9%, the stillest of the idles the owner picked as reading alive (the Kennel Hounds
 * 8.5%, Dire Wolf 11% and Mosswyrm 26% are the others).
 */
export const IDLE_MOTION = 0.075;

interface Picture {
  depth: Float32Array;
  /** The bind-pose surface point each covered pixel shows, xyz per pixel. */
  seen: Float32Array;
}

interface View {
  right: Vec3;
  up: Vec3;
  toward: Vec3;
  /** Screen origin and world units per pixel, fixed by the first frame so later motion shows. */
  x0: number;
  y0: number;
  px: number;
  size: number;
}

function viewOf(azimuth: number, at: Float32Array): View {
  const toward: Vec3 = [
    Math.cos(ELEVATION) * Math.cos(azimuth),
    Math.sin(ELEVATION),
    Math.cos(ELEVATION) * Math.sin(azimuth),
  ];
  const right = norm(cross([0, 1, 0], toward));
  const up = cross(toward, right);
  const lo = [Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY];
  const hi = [Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY];
  for (let i = 0; i < at.length; i += 3) {
    const p: Vec3 = [at[i]!, at[i + 1]!, at[i + 2]!];
    const s = [dot(p, right), dot(p, up)];
    for (let k = 0; k < 2; k++) {
      lo[k] = Math.min(lo[k]!, s[k]!);
      hi[k] = Math.max(hi[k]!, s[k]!);
    }
  }
  const px = Math.max(hi[0]! - lo[0]!, hi[1]! - lo[1]!) / RES;
  // A margin of a quarter on every side keeps a swaying body inside the picture.
  const size = Math.ceil(RES * 1.5);
  return {
    right,
    up,
    toward,
    x0: lo[0]! - RES * 0.25 * px,
    y0: lo[1]! - RES * 0.25 * px,
    px,
    size,
  };
}

function draw(skin: Skin, at: Float32Array, v: View): Picture {
  const n = v.size * v.size;
  const depth = new Float32Array(n).fill(Number.NEGATIVE_INFINITY);
  const seen = new Float32Array(n * 3);
  const sx = new Float32Array(at.length / 3);
  const sy = new Float32Array(at.length / 3);
  const sz = new Float32Array(at.length / 3);
  for (let i = 0; i < sx.length; i++) {
    const p: Vec3 = [at[i * 3]!, at[i * 3 + 1]!, at[i * 3 + 2]!];
    sx[i] = (dot(p, v.right) - v.x0) / v.px;
    sy[i] = (dot(p, v.up) - v.y0) / v.px;
    sz[i] = dot(p, v.toward);
  }
  const f = skin.faces;
  for (let t = 0; t < f.length; t += 3) {
    const a = f[t]!;
    const b = f[t + 1]!;
    const c = f[t + 2]!;
    const area = (sx[b]! - sx[a]!) * (sy[c]! - sy[a]!) - (sx[c]! - sx[a]!) * (sy[b]! - sy[a]!);
    if (Math.abs(area) < 1e-12) continue;
    const x1 = Math.max(0, Math.floor(Math.min(sx[a]!, sx[b]!, sx[c]!)));
    const x2 = Math.min(v.size - 1, Math.ceil(Math.max(sx[a]!, sx[b]!, sx[c]!)));
    const y1 = Math.max(0, Math.floor(Math.min(sy[a]!, sy[b]!, sy[c]!)));
    const y2 = Math.min(v.size - 1, Math.ceil(Math.max(sy[a]!, sy[b]!, sy[c]!)));
    for (let y = y1; y <= y2; y++)
      for (let x = x1; x <= x2; x++) {
        const px = x + 0.5;
        const py = y + 0.5;
        const wa = ((sx[b]! - px) * (sy[c]! - py) - (sx[c]! - px) * (sy[b]! - py)) / area;
        const wb = ((sx[c]! - px) * (sy[a]! - py) - (sx[a]! - px) * (sy[c]! - py)) / area;
        const wc = 1 - wa - wb;
        if (wa < 0 || wb < 0 || wc < 0) continue;
        const z = wa * sz[a]! + wb * sz[b]! + wc * sz[c]!;
        const k = y * v.size + x;
        if (z <= depth[k]!) continue;
        depth[k] = z;
        for (let d = 0; d < 3; d++)
          seen[k * 3 + d] =
            wa * skin.rest[a * 3 + d]! + wb * skin.rest[b * 3 + d]! + wc * skin.rest[c * 3 + d]!;
      }
  }
  return { depth, seen };
}

const covered = (p: Picture, k: number) => p.depth[k]! > Number.NEGATIVE_INFINITY;

/** Whether `p` shows the surface point `q` at a pixel within `r` of (x, y), to within `tol`. */
function shows(
  p: Picture,
  size: number,
  x: number,
  y: number,
  r: number,
  q: Float32Array,
  k: number,
  tol: number,
): boolean {
  for (let j = Math.max(0, y - r); j <= Math.min(size - 1, y + r); j++)
    for (let i = Math.max(0, x - r); i <= Math.min(size - 1, x + r); i++) {
      const n = j * size + i;
      if (!covered(p, n)) continue;
      const dx = p.seen[n * 3]! - q[k * 3]!;
      const dy = p.seen[n * 3 + 1]! - q[k * 3 + 1]!;
      const dz = p.seen[n * 3 + 2]! - q[k * 3 + 2]!;
      if (dx * dx + dy * dy + dz * dz <= tol * tol) return true;
    }
  return false;
}

/**
 * The share of pixels covered in either picture whose surface point the other picture does not show
 * within `step` pixels: the body's edge, or the surface under it, moved further than that.
 */
export function changed(a: Picture, b: Picture, v: View, step: number): number {
  let union = 0;
  let diff = 0;
  for (let k = 0; k < a.depth.length; k++) {
    const inA = covered(a, k);
    if (!inA && !covered(b, k)) continue;
    union++;
    const [from, to] = inA ? [a, b] : [b, a];
    if (!shows(to, v.size, k % v.size, Math.floor(k / v.size), step, from.seen, k, v.px)) diff++;
  }
  return union ? diff / union : 0;
}

/** The most of its picture a clip changes from its first frame, as a share, averaged over the views. */
export function motionOf(file: string, solved: Solved, step = STEP): number {
  const skin = readSkin(file);
  const posed = (i: number) => {
    const worlds = worldsAt(solved, i);
    return skinned(skin, (j): M34 => {
      const m = worlds.get(j);
      if (!m) throw new Error(`no posed joint ${solved.skel.name(j)}`);
      return m;
    });
  };
  const frames = solved.times.map((_, i) => posed(i));
  let sum = 0;
  for (const az of AZIMUTHS) {
    const v = viewOf(az, frames[0]!);
    const first = draw(skin, frames[0]!, v);
    let most = 0;
    for (const at of frames.slice(1))
      most = Math.max(most, changed(first, draw(skin, at, v), v, step));
    sum += most;
  }
  return sum / AZIMUTHS.length;
}
