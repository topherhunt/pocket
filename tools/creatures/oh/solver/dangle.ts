/**
 * Chains that hang and swing: a flail's ball, a hook on a chain. A rig's `dangle` names the joints;
 * once a clip is solved, each chain is simulated as a string of points hung from the joint that
 * carries it, under gravity, above the ground and outside the body's `clear` capsules, and its joints
 * are turned to lie along the string.
 * No clip keys them. A looping clip is run until the swing repeats; one played once starts with the chain
 * hanging at rest. Either is closed over its last part when it ends in the pose it began in.
 */

import { type Quat, type Vec3, decompose } from "../glb.ts";
import { worldsAt } from "./body-check.ts";
import { type Solved, namesOf } from "./gait.ts";
import type { Dangle, RigMap } from "./rig-map.ts";
import {
  add,
  dot,
  jointAt,
  len,
  norm,
  qBetween,
  qConj,
  qMul,
  qNorm,
  qRotate,
  scale,
  sub,
} from "./skeleton.ts";

/** `p` moved out to `r` from the line between `a` and `b`, or `p` itself where it already stands clear. */
function outside(p: Vec3, a: Vec3, b: Vec3, r: number): Vec3 {
  const ab = sub(b, a);
  const u = Math.min(1, Math.max(0, dot(sub(p, a), ab) / dot(ab, ab)));
  const near = add(a, scale(ab, u));
  const d = len(sub(p, near));
  return d >= r || d < 1e-9 ? p : add(near, scale(sub(p, near), r / d));
}

/** Body heights per second squared, for a creature about two metres tall. */
const GRAVITY = 4.9;
/** Share of a point's speed lost each second. */
const DRAG = 1.6;
const STEPS = 12;
const PASSES = 12;
/** Share of a point's sideways speed lost in each step it spends on the ground. */
const GRIP = 0.1;
/** How far slack on the ground is pushed out each step, in heights. */
const SLACK = 0.004;
/** Cycles of a looping clip run before the one that is kept. */
const WARM = 4;
/** The last share of a looping clip that eases the chain back to its first frame. */
const CLOSE = 0.4;

const slerp = (a: Quat, b: Quat, u: number): Quat => {
  const d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  const s = d < 0 ? -1 : 1;
  // Frames and residues are close together, where a normalised lerp is a slerp for all purposes.
  return qNorm(a.map((v, k) => v * (1 - u) + s * b[k]! * u) as Quat);
};

/** `loop` plays over and over, `return` plays once and ends in the pose it began in, `stay` ends wherever it got to. */
export type Ending = "loop" | "return" | "stay";

/** Lays the rig's dangling chains into a solved clip's tracks. */
export function swingChains(solved: Solved, map: RigMap, ending: Ending): Solved {
  if (!map.dangle?.length) return solved;
  const tracks = new Map(solved.tracks);
  for (const d of map.dangle) swing({ ...solved, tracks }, map, d, ending);
  return { ...solved, tracks };
}

function swing(solved: Solved, map: RigMap, dangle: Dangle, ending: Ending): void {
  const { skel, times, tracks } = solved;
  const chain = namesOf(skel).named(dangle.chain);
  const hung = skel.parent.get(chain[0]!);
  if (!jointAt(skel, hung)) throw new Error(`dangle ${dangle.chain[0]} hangs from no joint`);
  const rest = [...chain.map((j) => skel.pos(j)), dangle.tip];
  const lengths = chain.map((_, k) => len(sub(rest[k + 1]!, rest[k]!)));
  const floor = map.ground + dangle.radius;
  const n = times.length - 1;
  const dt = times[n]! / n;

  // The string's top, which rides the carrying joint, at every frame.
  const local = decompose(skel.restLocal(chain[0]!)).translation;
  const carriers = times.map((_, i) => decompose(worldsAt(solved, i).get(hung)!));
  const top = carriers.map((c) => add(c.translation, qRotate(c.rotation, local)));

  // The body's capsules at every frame, each as its two ends.
  const { named } = namesOf(skel);
  const body = dangle.clear.map((c) => ({
    ends: times.map((_, i) => {
      const w = worldsAt(solved, i);
      return named([c.from, c.to]).map((j) => decompose(w.get(j)!).translation) as [Vec3, Vec3];
    }),
    radius: c.radius,
  }));

  // Hanging straight down, at rest.
  const points: Vec3[] = [top[0]!];
  for (const l of lengths) points.push(add(points.at(-1)!, [0, -l, 0]));
  const was = points.map((p): Vec3 => [...p]);
  const h = dt / STEPS;
  const keep = Math.exp(-DRAG * h);
  const step = (i: number) => {
    const from = top[i - 1]!;
    const to = top[i]!;
    for (let s = 1; s <= STEPS; s++) {
      for (let k = 1; k < points.length; k++) {
        const p = points[k]!;
        const v = scale(sub(p, was[k]!), keep);
        was[k] = p;
        points[k] = add(add(p, v), [0, -GRAVITY * map.height * h * h, 0]);
      }
      points[0] = add(from, scale(sub(to, from), s / STEPS));
      // A chain let down straight onto the ground has no way to choose a side, so its slack is pushed out ahead.
      for (let k = 1; k < points.length; k++) {
        const p = points[k]!;
        if (p[1] > floor + 1e-6 || len(sub(p, points[k - 1]!)) > 0.98 * lengths[k - 1]!) continue;
        const out = sub(p, points[0]!);
        const flat = Math.hypot(out[0], out[2]);
        const way: Vec3 = flat < 1e-3 ? map.frame.forward : [out[0] / flat, 0, out[2] / flat];
        points[k] = add(p, scale(way, SLACK * map.height));
      }
      const now = body.map(({ ends, radius }) => {
        const [a, b] = ends[i - 1]!;
        const [c, d] = ends[i]!;
        const mix = (p: Vec3, q: Vec3) => add(p, scale(sub(q, p), s / STEPS));
        return { a: mix(a, c), b: mix(b, d), radius };
      });
      for (let pass = 0; pass < PASSES; pass++)
        for (let k = 1; k < points.length; k++) {
          const a = points[k - 1]!;
          const b = points[k]!;
          const d = sub(b, a);
          const l = len(d);
          const off = scale(d, (l - lengths[k - 1]!) / l);
          // The weight hangs at the end, so each link gives way to the one below it, but never moves the hand.
          const give = k === 1 ? 0 : 0.7;
          points[k - 1] = add(a, scale(off, give));
          points[k] = sub(b, scale(off, 1 - give));
          const size = k === points.length - 1 ? dangle.radius : 0;
          for (const c of now) points[k] = outside(points[k]!, c.a, c.b, c.radius + size);
          if (points[k]![1] < floor) points[k] = [points[k]![0], floor, points[k]![2]];
        }
      for (let k = 1; k < points.length; k++) {
        const p = points[k]!;
        const w = was[k]!;
        if (p[1] <= floor + 1e-6)
          was[k] = [w[0] + (p[0] - w[0]) * GRIP, w[1], w[2] + (p[2] - w[2]) * GRIP];
      }
    }
  };
  if (ending === "loop") for (let c = 0; c < WARM; c++) for (let i = 1; i <= n; i++) step(i);

  // Each joint's world rotation, carried from frame to frame by the least turn, so it never flips over the top.
  const restDir = chain.map((_, k) => norm(sub(rest[k + 1]!, rest[k]!)));
  const restRot = chain.map((j) => decompose(skel.world(j)).rotation);
  const dirs = () => chain.map((_, k) => norm(sub(points[k + 1]!, points[k]!)));
  let dir = dirs();
  const rot: Quat[][] = [chain.map((_, k) => qMul(qBetween(restDir[k]!, dir[k]!), restRot[k]!))];
  for (let i = 1; i <= n; i++) {
    step(i);
    const now = dirs();
    rot.push(now.map((d, k) => qNorm(qMul(qBetween(dir[k]!, d), rot[i - 1]![k]!))));
    dir = now;
  }
  if (ending !== "stay")
    for (let i = 0; i <= n; i++) {
      const u = Math.max(0, (i / n - 1 + CLOSE) / CLOSE);
      const w = u * u * (3 - 2 * u);
      rot[i] = rot[i]!.map((q, k) => slerp(q, rot[0]![k]!, w));
    }

  chain.forEach((j, k) => {
    tracks.set(
      j,
      times.flatMap((_, i) => {
        const above = k ? rot[i]![k - 1]! : carriers[i]!.rotation;
        return qMul(qConj(above), rot[i]![k]!);
      }),
    );
  });
}
