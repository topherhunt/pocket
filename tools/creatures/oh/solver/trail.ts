/**
 * A legless body running along a path through the air or under the ground, every bone following the
 * one ahead of it: a burrow, a breach, a dive. The path starts as the body's own standing line, tail
 * to head, runs on through the spec's `trail.points`, and with `home` comes back to that standing line
 * from behind, so the clip ends in the pose it started from.
 *
 * Points are [fore, up, lat] in body lengths (tail joint to head joint), measured from the ground under
 * the rig's centre; `up` is the height of the body's middle, so a body lying down runs at about its own
 * half thickness. Where the head is comes from the `run` handle: 0 is standing, 1 the first point, 2 the
 * second, and one past the last is home. A key may go back to a lower `run`, which draws the body back
 * along its path, or jump between two stretches where the whole body is under the ground. A bend too
 * tight for the body throws, naming the `run` where it lies.
 */

import type { Quat, Vec3 } from "../glb.ts";
import type { Pose } from "./limb.ts";
import type { RigMap, TrailSpec } from "./rig-map.ts";
import {
  add,
  dot,
  len,
  norm,
  qAxisAngle,
  qBetween,
  qConj,
  qMul,
  qRotate,
  scale,
  sub,
} from "./skeleton.ts";

/** Curve samples per body length. */
const FINE = 80;
/** The sharpest turn the path may make, in radians over a tenth of a body length: a bend a fifth of a length across. */
const SHARPEST = 1;

export interface Trail {
  /** The head's distance along the path at a `run` value. */
  arcOf(run: number): number;
  /** Lays the body with its head at distance `arc`, rolled `roll` radians about its own line; */
  lay(arc: number, roll: number, offset: Vec3): void;
}

/**
 * The cubic spline through `knots` whose bend never jumps, spaced by the distance between them: the bend
 * spreads along each stretch instead of bunching at a knot. Returns the point at `u` (0..1) of stretch `k`.
 */
export function splineThrough(knots: readonly Vec3[]): (k: number, u: number) => Vec3 {
  const n = knots.length;
  const h = knots.slice(1).map((p, k) => len(sub(p, knots[k]!)));
  if (h.some((x) => x < 1e-6)) throw new Error("two points of the trail are in the same place");
  const slope = h.map((x, k) => scale(sub(knots[k + 1]!, knots[k]!), 1 / x));
  // Second derivatives, by elimination down the rows and back; none at either end.
  const bend: Vec3[] = knots.map(() => [0, 0, 0]);
  const upper = knots.map(() => 0);
  for (let i = 1; i < n - 1; i++) {
    const pivot = 2 * (h[i - 1]! + h[i]!) - h[i - 1]! * upper[i - 1]!;
    upper[i] = h[i]! / pivot;
    const rhs = scale(sub(slope[i]!, slope[i - 1]!), 6);
    bend[i] = scale(sub(rhs, scale(bend[i - 1]!, h[i - 1]!)), 1 / pivot);
  }
  for (let i = n - 2; i > 0; i--) bend[i] = sub(bend[i]!, scale(bend[i + 1]!, upper[i]!));
  return (k, u) => {
    const v = 1 - u;
    const straight = add(scale(knots[k]!, v), scale(knots[k + 1]!, u));
    const sag = add(scale(bend[k]!, v ** 3 - v), scale(bend[k + 1]!, u ** 3 - u));
    return add(straight, scale(sag, h[k]! ** 2 / 6));
  };
}

/** The path from the body as `pose` now stands. `body` runs tail to head and includes `root`. */
export function trailOf(
  pose: Pose,
  map: RigMap,
  spec: TrailSpec,
  body: readonly number[],
  root: number,
): Trail {
  const { forward, lateral, centre } = map.frame;
  const stand = body.map((j) => pose.pos(j));
  const turns = body.map((j) => pose.rotation(j));
  const bones = stand.slice(1).map((p, k) => len(sub(p, stand[k]!)));
  const length = bones.reduce((s, b) => s + b, 0);
  const points = spec.points.map(
    ([fore, up, lat]): Vec3 =>
      add(
        add([centre[0], 0, centre[2]], scale(forward, fore * length)),
        add(scale(lateral, lat * length), [0, up * length, 0]),
      ),
  );
  const knots = [...stand, ...points, ...(spec.home ? stand : [])];
  // A path that comes home is a loop, so its ends are bent by the same neighbours and both stand alike.
  const around = spec.home ? points : [];
  const curve = splineThrough([...around, ...knots, ...around]);

  const line: Vec3[] = [knots[0]!];
  const arcs = [0];
  /** The distance along the path of each knot. */
  const at = [0];
  const last = knots.length - (spec.home ? 0 : 1);
  for (let k = 0; k < last; k++) {
    const to = knots[k + 1] ?? points[0]!;
    const steps = Math.max(4, Math.ceil((FINE * len(sub(to, knots[k]!))) / length));
    for (let i = 1; i <= steps; i++) {
      const p = curve(around.length + k, i / steps);
      arcs.push(arcs[arcs.length - 1]! + len(sub(p, line[line.length - 1]!)));
      line.push(p);
    }
    at.push(arcs[arcs.length - 1]!);
  }
  // Each sample's turn from the first, carried along the path by the least rotation at each step, so
  // nothing spins where the path runs straight up or straight back.
  const ahead = line.map((p, i) =>
    norm(i + 1 < line.length ? sub(line[i + 1]!, p) : sub(p, line[i - 1]!)),
  );
  const carried: Quat[] = [[0, 0, 0, 1]];
  for (let i = 1; i < line.length; i++)
    carried.push(qMul(qBetween(ahead[i - 1]!, ahead[i]!), carried[i - 1]!));

  const find = (s: number): { i: number; u: number } => {
    const end = arcs[arcs.length - 1]!;
    if (s < -1e-6 || s > end + 1e-6)
      throw new Error(`the trail runs from 0 to ${end.toFixed(3)}, and a key asks for ${s}`);
    let [lo, hi] = [0, arcs.length - 1];
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (arcs[mid]! <= s) lo = mid;
      else hi = mid;
    }
    return { i: lo, u: Math.min(1, Math.max(0, (s - arcs[lo]!) / (arcs[hi]! - arcs[lo]!))) };
  };
  const pointAt = (s: number): Vec3 => {
    const { i, u } = find(s);
    return add(scale(line[i]!, 1 - u), scale(line[i + 1]!, u));
  };
  const turnAt = (s: number): { turn: Quat; dir: Vec3 } => {
    const { i, u } = find(s);
    const between = qBetween(ahead[i]!, ahead[i + 1]!);
    const axis: Vec3 = [between[0], between[1], between[2]];
    const part: Quat =
      len(axis) < 1e-9 ? [0, 0, 0, 1] : qAxisAngle(axis, 2 * Math.atan2(len(axis), between[3]) * u);
    return { turn: qMul(part, carried[i]!), dir: qRotate(part, ahead[i]!) };
  };

  const head = body.length - 1;
  const homeTail = head + points.length + 1;
  const reach = FINE / 10;
  /** Throws if the stretch the body lies in, off its standing line, bends tighter than the body can. */
  const checkBends = (from: number, to: number) => {
    for (let i = 0; i + reach < line.length && arcs[i + reach]! <= to; i++) {
      if (arcs[i]! < Math.max(from, at[head]!) || (spec.home && arcs[i]! > at[homeTail]!)) continue;
      const cos = dot(ahead[i]!, ahead[i + reach]!);
      const turn = Math.acos(Math.min(1, Math.max(-1, cos)));
      const over = (arcs[i + reach]! - arcs[i]!) / length;
      if (turn <= (SHARPEST * over) / 0.1) continue;
      const k = at.filter((s) => s <= arcs[i]!).length - 1;
      const run = k - head + (arcs[i]! - at[k]!) / (at[k + 1]! - at[k]!);
      throw new Error(
        `the trail turns ${turn.toFixed(2)} radians within ${over.toFixed(2)} of a body length at run ${run.toFixed(1)}: round the bend off`,
      );
    }
  };
  // A path that leaves its own plane comes home twisted about its line; that twist is let out evenly on the way.
  let twist = 0;
  if (spec.home) {
    const { turn, dir } = turnAt(at[0]!);
    const r = qMul(turnAt(at[homeTail]!).turn, qConj(turn));
    twist = 2 * Math.atan2(dot([r[0], r[1], r[2]], dir), r[3]);
    if (twist > Math.PI) twist -= 2 * Math.PI;
    if (twist < -Math.PI) twist += 2 * Math.PI;
  }
  const untwist = (s: number) => {
    if (!twist) return 0;
    const u = (s - at[head]!) / (at[homeTail]! - at[head]!);
    return -twist * Math.min(1, Math.max(0, u));
  };

  const place = body.indexOf(root);
  if (place < 0) throw new Error("the trail's body chain leaves out the root joint");

  return {
    arcOf(run) {
      const last = points.length + (spec.home ? 1 : 0);
      if (run < 0 || run > last)
        throw new Error(`trail.run goes from 0 to ${last} on this path, got ${run}`);
      const stop = (k: number) =>
        k <= points.length ? at[head + k]! : at[homeTail + body.length - 1]!;
      const k = Math.min(Math.floor(run), last - 1);
      return stop(k) + (stop(k + 1) - stop(k)) * (run - k);
    },
    lay(arc, roll, offset) {
      const moved = arc - at[head]!;
      checkBends(moved, arc);
      const turnBody = (k: number, aim?: { from: number; to: number }) => {
        const s = at[k]! + moved;
        const { turn, dir } = turnAt(s);
        const spin = qAxisAngle(dir, roll + untwist(s) - untwist(at[k]!));
        const want = qMul(qMul(spin, qMul(turn, qConj(turnAt(at[k]!).turn))), turns[k]!);
        const j = body[k]!;
        pose.rotateWorld(j, qMul(want, qConj(pose.rotation(j))));
        if (!aim) return;
        // Carrying the turn along leaves the bone a little off the curve; aim it at the next joint's place.
        const here = pose.pos(body[aim.from]!);
        const now = sub(pose.pos(body[aim.to]!), here);
        pose.rotateWorld(j, qBetween(now, sub(pointAt(at[aim.to]! + moved), here)));
      };
      turnBody(place);
      pose.setOffset(add(offset, sub(pointAt(at[place]! + moved), pose.pos(root))));
      for (let k = place + 1; k <= head; k++)
        turnBody(k, k < head ? { from: k, to: k + 1 } : undefined);
      for (let k = place - 1; k >= 0; k--) turnBody(k, k > 0 ? { from: k, to: k - 1 } : undefined);
    },
  };
}
