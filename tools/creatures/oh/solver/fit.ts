/**
 * Lays a shared pose clip onto one creature's own body: its bulk, its arms and whatever it holds.
 *
 * A library fall is written on one body. On another the belly is thicker, the arm longer, the
 * weapon held at another slant, so the same handles sink the chest into the floor or drive a spear
 * through it. A spec with `fit` is solved, measured against this creature's skin, and corrected:
 *
 *   body   the root rises wherever the trunk would go under the ground, and at the end it comes
 *          down and tips over until the trunk lies steady there; each leg's foot target rises and
 *          comes down the same way for its own skin. Over `limp` the trunk lies on its `restHeight`,
 *          so a horn, a wing or a few stray vertices pass under the ground instead of propping it
 *          up, and wings fold shut
 *   arms   each jointed arm is turned, as little as will do, so that forearm, hand and held weapon
 *          stay out of the body and above the ground, going round the far side where that is the
 *          only way clear. Over `limp` it also loses its strength and sinks toward the ground, so a
 *          held weapon ends up lying flat. The first frame, and the last of a looping clip or of
 *          one with `returns`, keep their arms as written
 *
 * The wrists are posed here and not by the spec, whose wrist keys suit only the weapon it was
 * written for. `"fit": false` in a rig's `clipTweaks` plays the spec exactly as written.
 */

import { type Vec3, invert } from "../glb.ts";
import { type Arm, type ArmHandle, armSetup, isJointed, poseArm } from "./arm.ts";
import {
  type Skin,
  below,
  readSkin,
  restHeight,
  skinned,
  swinging,
  trunkOf,
  vertexAreas,
  worldsAt,
} from "./body-check.ts";
import { type Pair, type Solved, namesOf, pairsOf } from "./gait.ts";
import { poser } from "./limb.ts";
import { type Nudge, armTotals, poseClip } from "./pose.ts";
import type { ClipSpec, RigMap } from "./rig-map.ts";
import {
  type Skeleton,
  add,
  cross,
  dot,
  len,
  norm,
  qAxisAngle,
  qMul,
  qRotate,
  scale,
  sub,
  xform,
  xformDir,
} from "./skeleton.ts";

const DOFS = ["raise", "spread", "twist", "elbow", "wristPitch", "wristSpread"] as const;
type Pose6 = number[];

/** Points a limb is tested at, and points of the body it is tested against. */
const LIMB_POINTS = 44;
const BODY_POINTS = 700;
/** Distance kept from the body and the ground, as a fraction of height. */
const CLEAR = 0.006;
/** What a radian off the spec costs against the mean squared overlap (heights), and a radian between frames. */
const STIFF = 0.002;
const SMOOTH = 0.02;
const OVERLAP = 400;
/** The same for the deepest point alone, so that one finger through a face counts. */
const WORST = 60;
/** Pull of a limp arm toward the ground. */
const WEIGHT = 0.03;
/** Least drop of the trunk's middle, in heights a radian, that tips a limp body further over. */
const TOPPLE = 0.05;
/** Poses tried when looking everywhere for a clear one. */
const SEEDS = 260;
/** An arm deeper in the body than this, in heights, is sent another way round: how often, and over how many seconds. */
const DEEP = 0.014;
const DETOURS = 3;
const DETOUR = 0.3;
/** How far a wrist may turn from its rest, radians. */
const WRIST = 1.1;

/** The `n`th of an even, repeatable scatter over 0..1. */
function halton(n: number, base: number): number {
  let out = 0;
  for (let f = 1 / base, i = n; i > 0; i = Math.floor(i / base), f /= base) out += f * (i % base);
  return out;
}

/** A clip that loops, or is played once and `returns`, ends in the pose it started from. */
export const returns = (spec: ClipSpec) =>
  spec.loops !== false || (spec.fit ? spec.fit.returns === true : false);

/** 0 to 1 over the first two times; with a third and fourth, back to 0 over those. */
const ramp = (t: number, [from, to, back, home]: readonly number[]): number => {
  const u = Math.min(1, Math.max(0, (t - from!) / (to! - from!)));
  const v = u * u * (3 - 2 * u);
  return back === undefined ? v : v * (1 - ramp(t, [back, home!]));
};

/** The largest value within `r` frames, then a blur of the same width: never much under a peak, and no step. */
function envelope(v: readonly number[], r: number): number[] {
  const at = (a: readonly number[], i: number) => a[Math.min(a.length - 1, Math.max(0, i))]!;
  const peak = v.map((_, i) => {
    let m = at(v, i);
    for (let k = -r; k <= r; k++) m = Math.max(m, at(v, i + k));
    return m;
  });
  return blur(peak, r);
}
function blur(v: readonly number[], r: number): number[] {
  return v.map((_, i) => {
    let sum = 0;
    let w = 0;
    for (let k = -2 * r; k <= 2 * r; k++) {
      const g = Math.exp(-(k * k) / (r * r));
      sum += g * v[Math.min(v.length - 1, Math.max(0, i + k))]!;
      w += g;
    }
    return sum / w;
  });
}

/** `count` of `from`, spread out: each one the farthest from those already taken. */
function scatter(pos: ArrayLike<number>, from: number[], count: number): number[] {
  if (from.length <= count) return from;
  const p = (v: number): Vec3 => [pos[v * 3]!, pos[v * 3 + 1]!, pos[v * 3 + 2]!];
  const out = [from[0]!];
  const far = from.map((v) => len(sub(p(v), p(from[0]!))));
  while (out.length < count) {
    let best = 0;
    for (let i = 1; i < far.length; i++) if (far[i]! > far[best]!) best = i;
    const v = from[best]!;
    out.push(v);
    for (let i = 0; i < far.length; i++) far[i] = Math.min(far[i]!, len(sub(p(from[i]!), p(v))));
  }
  return out;
}

function normals(at: Float32Array, faces: ArrayLike<number>): Float32Array {
  const out = new Float32Array(at.length);
  const p = (v: number): Vec3 => [at[v * 3]!, at[v * 3 + 1]!, at[v * 3 + 2]!];
  for (let f = 0; f < faces.length; f += 3) {
    const [a, b, c] = [faces[f]!, faces[f + 1]!, faces[f + 2]!];
    const n = cross(sub(p(b), p(a)), sub(p(c), p(a)));
    for (const v of [a, b, c]) for (let k = 0; k < 3; k++) out[v * 3 + k]! += n[k as 0 | 1 | 2];
  }
  return out;
}

/**
 * How a wing with no `fold` of its own lies on a dead body: swung from its root to trail along the spine
 * toward the hips, then twisted about that line so its membrane lies flat on the face the body lands on.
 * Turns in the bind frame.
 */
function flankFold(solved: Solved, map: RigMap, skin: Skin, wing: Pair, laid: number): Pair["fold"] {
  const { skel } = solved;
  const root = skel.pos(wing.chain[0]!);
  const mine = below(skel, wing.chain[0]!);
  // Not skin.rest, which is in the mesh's own frame.
  const bind = skinned(skin, (j) => skel.world(j));
  const pts = skin.owner.flatMap((j, v): Vec3[] =>
    mine.has(j) ? [[bind[v * 3]!, bind[v * 3 + 1]!, bind[v * 3 + 2]!]] : [],
  );
  if (!pts.length) throw new Error(`wing ${wing.id} has no skin`);
  const far = (from: (p: Vec3) => number) => pts.reduce((m, p) => (from(p) > from(m) ? p : m));
  const tip = far((p) => len(sub(p, root)));
  const along = norm(sub(tip, root));
  const edge = far((p) => len(cross(sub(p, root), along)));
  const { byName } = namesOf(skel);
  const joint = (n: string) => {
    const j = byName.get(n);
    if (j === undefined) throw new Error(`the rig has no joint ${n}`);
    return j;
  };
  const hips = joint(map.spine[0]!);
  const chest = joint(map.spine.at(-1)!);
  // Level on a beast, upright on a biped.
  const tailward = norm(sub(skel.pos(hips), skel.pos(chest)));
  const flat = (axis: Vec3, v: Vec3) => norm(sub(v, scale(axis, dot(v, axis))));
  const { forward, lateral, centre } = map.frame;
  const out = dot(sub(root, centre), lateral) >= 0 ? lateral : scale(lateral, -1);
  const back = flat(tailward, sub([0, 1, 0], forward));
  // The chest's last pose turns the world's down into the bind frame: the face the body lies on.
  const last = worldsAt(solved, laid).get(chest);
  if (!last) throw new Error(`joint ${map.spine.at(-1)} was not posed`);
  const local: Vec3 = [-last[1]!, -last[4]!, -last[7]!];
  const lies = flat(tailward, xformDir(skel.world(chest), local));
  // Hardly outward: on whichever side the body lands, that wing's root is at the ground.
  const goal = norm(add(add(tailward, scale(out, 0.1)), scale(back, 0.1)));
  const swing = cross(along, goal);
  const swingAngle = Math.atan2(len(swing), dot(along, goal));
  const turned = qRotate(qAxisAngle(norm(swing), swingAngle), norm(cross(sub(edge, root), along)));
  // The twist that brings the membrane's normal nearest the ground's, either face down.
  const [n, o] = [flat(goal, turned), flat(goal, lies)];
  let twist = Math.atan2(dot(cross(n, o), goal), dot(n, o));
  if (twist > Math.PI / 2) twist -= Math.PI;
  if (twist < -Math.PI / 2) twist += Math.PI;
  return [
    { joint: wing.chain[0]!, axis: norm(swing), angle: swingAngle },
    { joint: wing.chain[0]!, axis: goal, angle: twist },
  ];
}

/** The frame a limp body is laid down in: the last, or the last before it gathers itself. */
const laidAt = (times: readonly number[], limp: readonly number[]) =>
  limp.length > 2 ? times.findLastIndex((t) => t <= limp[2]!) : times.length - 1;

const lowest = (at: Float32Array, verts: readonly number[]) =>
  verts.reduce((m, v) => Math.min(m, at[v * 3 + 1]!), Number.POSITIVE_INFINITY);

interface Parts {
  trunk: number[];
  legs: { id: string; verts: number[] }[];
}

function partsOf(skel: Skeleton, map: RigMap, skin: Skin): Parts {
  const { byName } = namesOf(skel);
  const joint = (n: string) => {
    const j = byName.get(n);
    if (j === undefined) throw new Error(`the rig has no joint ${n}`);
    return j;
  };
  const own = (sets: Set<number>[]) =>
    skin.owner.flatMap((j, v) => (sets.some((s) => s.has(j)) ? [v] : []));
  const legs = map.legs.map((l) => ({ id: l.id, set: below(skel, joint(l.chain[0]!)) }));
  return {
    trunk: trunkOf(skel, map, skin),
    legs: legs.map((l) => ({ id: l.id, verts: own([l.set]) })),
  };
}

const skinAt = (solved: Solved, skin: Skin, i: number) => {
  const worlds = worldsAt(solved, i);
  return skinned(skin, (j) => {
    const m = worlds.get(j);
    if (!m) throw new Error(`joint ${solved.skel.name(j)} was not posed`);
    return m;
  });
};

/**
 * How far a body laid down like this would tip over, about forward and then sideways, before it lay
 * steady: downhill from here, its middle as low over the point it rests on as it will go.
 */
function steady(
  at: Float32Array,
  verts: readonly number[],
  area: Float64Array,
  map: RigMap,
): [number, number] {
  const { forward, lateral } = map.frame;
  const pts = verts.map((v): Vec3 => [at[v * 3]!, at[v * 3 + 1]!, at[v * 3 + 2]!]);
  const index = new Map(verts.map((v, k) => [v, k]));
  const high = ([tip, dip]: [number, number]) => {
    const q = qMul(qAxisAngle(forward, tip), qAxisAngle(lateral, dip));
    const ys = pts.map((p) => qRotate(q, p)[1]);
    const mean = ys.reduce((m, y) => m + y, 0) / ys.length;
    const low = restHeight((v) => ys[index.get(v)!]!, verts, area);
    return mean - low + TOPPLE * map.height * Math.hypot(tip, dip);
  };
  const step = 0.04;
  let lean: [number, number] = [0, 0];
  let best = high(lean);
  for (let round = 0; round < 30; round++) {
    const next = Array.from({ length: 8 }, (_, k): [number, number] => [
      lean[0] + step * Math.cos((k * Math.PI) / 4),
      lean[1] + step * Math.sin((k * Math.PI) / 4),
    ])
      .map((l) => ({ l, h: high(l) }))
      .sort((a, b) => a.h - b.h)[0]!;
    if (next.h >= best) break;
    lean = next.l;
    best = next.h;
  }
  return lean;
}

/**
 * Raise or lower the root and the feet until this body's own skin meets the ground. A body going limp
 * lies on its trunk's `restHeight`, not on its lowest point, and folds its wings.
 */
function fitBody(file: string, map: RigMap, spec: ClipSpec, skin: Skin, nudge: Nudge): Solved {
  let solved = poseClip(file, map, spec, nudge);
  const parts = partsOf(solved.skel, map, skin);
  const area = vertexAreas(skin);
  const limp = spec.fit ? spec.fit.limp : undefined;
  const groups = [
    {
      verts: parts.trunk,
      into: nudge.lift,
      low: (at: Float32Array) =>
        limp ? restHeight((v) => at[v * 3 + 1]!, parts.trunk, area) : lowest(at, parts.trunk),
    },
    ...parts.legs.map((l) => ({
      verts: l.verts,
      into: nudge.legs[l.id]!,
      low: (at: Float32Array) => lowest(at, l.verts),
    })),
  ];
  if (limp) {
    const { named } = namesOf(solved.skel);
    for (const w of pairsOf(map.wings, "wings", named)) {
      const fold = w.fold.length ? [] : flankFold(solved, map, skin, w, laidAt(solved.times, limp));
      // Wings go slack from the blow, so none is still spread when the body lands on it.
      nudge.wings[w.id] = { fold, amount: solved.times.map((t) => ramp(t, [0, ...limp.slice(1)])) };
    }
    solved = poseClip(file, map, spec, nudge);
    const lean = steady(skinAt(solved, skin, laidAt(solved.times, limp)), parts.trunk, area, map);
    solved.times.forEach((t, i) => {
      const u = ramp(t, limp);
      nudge.tilt[i] = [lean[0] * u, lean[1] * u];
    });
    solved = poseClip(file, map, spec, nudge);
  }
  for (let pass = 0; pass < 4; pass++) {
    const frames = solved.times.map((_, i) => skinAt(solved, skin, i));
    for (const g of groups) {
      const low = frames.map(g.low);
      // A sole or a hem a little under the ground in the standing pose is the mesh's own.
      const floor = Math.min(0, low[0]!);
      const up = envelope(
        low.map((y) => Math.max(0, floor - y)),
        2,
      );
      const hover = limp ? Math.max(0, low[laidAt(solved.times, limp)]!) : 0;
      up.forEach((u, i) => {
        g.into[i]! += u - (limp ? hover * ramp(solved.times[i]!, limp) : 0);
      });
    }
    solved = poseClip(file, map, spec, nudge);
  }
  return solved;
}

/** One arm against one body, frame by frame. */
function fitArm(
  solved: Solved,
  map: RigMap,
  spec: ClipSpec,
  skin: Skin,
  arm: Arm,
  written: Pose6[],
) {
  const { skel, times } = solved;
  let want = written;
  const loose = swinging(skel, map);
  const limb = below(skel, arm.elbow);
  const whole = below(skel, arm.shoulder);
  const own = below(skel, arm.chain[0]!);
  const pick = (s: Set<number>, not: boolean) =>
    skin.owner.flatMap((j, v) => (s.has(j) !== not && !loose.has(j) ? [v] : []));
  const limbPts = scatter(skin.rest, pick(limb, false), LIMB_POINTS);
  const upper = scatter(
    skin.rest,
    pick(whole, false).filter((v) => !limb.has(skin.owner[v]!)),
    10,
  );
  const points = [...limbPts, ...upper];
  const body = scatter(skin.rest, pick(own, true), BODY_POINTS);
  // Each point rides its heaviest joint.
  const rest = points.map((v): { j: number; p: Vec3 } => {
    const j = skin.owner[v]!;
    const at: Vec3 = [skin.rest[v * 3]!, skin.rest[v * 3 + 1]!, skin.rest[v * 3 + 2]!];
    return { j, p: xform(invert(skel.world(j)), at) };
  });
  const clear = CLEAR * map.height;
  const limp = spec.fit ? spec.fit.limp : undefined;
  const neutral = DOFS.map((k) => arm.neutral[k] ?? 0);
  const flex = (() => {
    const p = poser(skel);
    const a = norm(sub(p.pos(arm.elbow), p.pos(arm.shoulder)));
    const b = norm(sub(p.pos(arm.wrist), p.pos(arm.elbow)));
    return Math.acos(Math.min(1, dot(a, b)));
  })();
  // Total handle limits, widened to take in the carry the rig chose for itself.
  const bounds = DOFS.map((k, d): [number, number] => {
    const [lo, hi] =
      k === "elbow"
        ? [0.1 - flex, 2.5 - flex]
        : k === "wristPitch" || k === "wristSpread"
          ? [-WRIST, WRIST]
          : [-Math.PI, Math.PI];
    return [Math.min(lo!, neutral[d]!) - neutral[d]!, Math.max(hi!, neutral[d]!) - neutral[d]!];
  });

  /** Frames that stay as written: the first, and the last of a clip that returns to its start. */
  const held = (i: number) => i === 0 || (returns(spec) && i === times.length - 1);
  const bindLocal = arm.chain.map((j) => [j, poser(skel).localRotation(j)] as const);
  // Body farther off than the arm can stretch is never what it meets.
  const reach = (() => {
    const p = poser(skel);
    const from = p.pos(arm.shoulder);
    const along = len(sub(p.pos(arm.elbow), from));
    const past = points.map((v) =>
      len(sub([skin.rest[v * 3]!, skin.rest[v * 3 + 1]!, skin.rest[v * 3 + 2]!], p.pos(arm.elbow))),
    );
    return 1.1 * (along + Math.max(...past));
  })();
  const frames = times.map((_, i) => {
    const pose = poser(skel);
    for (const [j, q] of solved.tracks)
      pose.setLocal(j, [q[i * 4]!, q[i * 4 + 1]!, q[i * 4 + 2]!, q[i * 4 + 3]!]);
    const was = pose.localTranslation(solved.root);
    const above = skel.parent.get(solved.root);
    const t = solved.rootTranslations.slice(i * 3, i * 3 + 3);
    const shift: Vec3 = [t[0]! - was[0], t[1]! - was[1], t[2]! - was[2]];
    const m = above === undefined ? null : skel.world(above);
    pose.setOffset(m ? sub(xform(m, shift), xform(m, [0, 0, 0])) : shift);
    const at = skinAt(solved, skin, i);
    const n = normals(at, skin.faces);
    const from = pose.pos(arm.shoulder);
    const near = body.filter(
      (v) => len(sub([at[v * 3]!, at[v * 3 + 1]!, at[v * 3 + 2]!], from)) < reach,
    );
    return {
      pose,
      // Flat, six numbers a point (place, normal): the search below reads it millions of times.
      body: Float64Array.from(
        near.flatMap((v) => [
          at[v * 3]!,
          at[v * 3 + 1]!,
          at[v * 3 + 2]!,
          ...norm([n[v * 3]!, n[v * 3 + 1]!, n[v * 3 + 2]!]),
        ]),
      ),
    };
  });
  type Frame = (typeof frames)[number];

  const place = (f: Frame, h: Pose6): Vec3[] => {
    for (const [j, q] of bindLocal) f.pose.setLocal(j, q);
    poseArm(
      f.pose,
      arm,
      Object.fromEntries(DOFS.map((k, d) => [k, h[d]!])) as Partial<Record<ArmHandle, number>>,
      map.frame,
    );
    return rest.map((r) => xform(f.pose.world(r.j), r.p));
  };
  /** How deep point `p` is inside the body, by the nearest skin point and its normal. */
  const inside = (f: Frame, p: Vec3): number => {
    const b = f.body;
    const [x, y, z] = p;
    let near = Number.POSITIVE_INFINITY;
    let by = -1;
    for (let k = 0; k < b.length; k += 6) {
      const dx = x - b[k]!;
      const dy = y - b[k + 1]!;
      const dz = z - b[k + 2]!;
      const d = dx * dx + dy * dy + dz * dz;
      if (d < near) {
        near = d;
        by = k;
      }
    }
    if (by < 0) throw new Error("the arm has no body within its reach to be fitted against");
    return -dot([x - b[by]!, y - b[by + 1]!, z - b[by + 2]!], [b[by + 3]!, b[by + 4]!, b[by + 5]!]);
  };
  // What already touches as the creature stands there is its own carriage, not a fault.
  const start = place(frames[0]!, want[0]!);
  const allow = start.map((p, k) =>
    k < limbPts.length ? Math.max(0, inside(frames[0]!, p) + clear) : 0,
  );
  const under = start.map((p) => Math.max(0, clear - p[1]));

  const costAt = (i: number, near: Pose6[]) => {
    const f = frames[i]!;
    const slack = limp ? ramp(times[i]!, limp) : 0;
    // Every term only adds, so a pose already dearer than `cap` is given up as Infinity.
    return (h: Pose6, cap = Number.POSITIVE_INFINITY) => {
      let c = 0;
      for (let d = 0; d < DOFS.length; d++) {
        c += STIFF * (1 - 0.85 * slack) * (h[d]! - want[i]![d]!) ** 2;
        for (const o of near) c += SMOOTH * (h[d]! - want[i]![d]! - o[d]!) ** 2;
        const [lo, hi] = bounds[d]!;
        c += 4 * (Math.max(0, lo - h[d]!) ** 2 + Math.max(0, h[d]! - hi) ** 2);
      }
      if (c > cap) return Number.POSITIVE_INFINITY;
      const pts = place(f, h);
      let over = 0;
      let worst = 0;
      let high = 0;
      for (const [k, p] of pts.entries()) {
        over += Math.max(0, clear - p[1] - under[k]!) ** 2;
        high += p[1];
      }
      c += (slack * WEIGHT * high) / pts.length;
      for (let k = 0; k < limbPts.length; k++) {
        const d = Math.max(0, inside(f, pts[k]!) + clear - allow[k]!) ** 2;
        over += d;
        worst = Math.max(worst, d);
        if (c + (OVERLAP * over) / pts.length + WORST * worst > cap)
          return Number.POSITIVE_INFINITY;
      }
      return c + (OVERLAP * over) / pts.length + WORST * worst;
    };
  };
  const solve = (i: number, seed: Pose6, near: Pose6[]): Pose6 => {
    const cost = costAt(i, near);
    let h = seed;
    let best = cost(h);
    for (let step = 0.24; step > 0.01; step *= 0.5) {
      for (let round = 0; round < 4; round++) {
        let moved = false;
        for (let d = 0; d < DOFS.length; d++) {
          for (const s of [step, -step]) {
            const next = h.map((x, k) => (k === d ? x + s : x));
            const c = cost(next, best);
            if (c < best) {
              best = c;
              h = next;
              moved = true;
              break;
            }
          }
        }
        if (!moved) break;
      }
    }
    return h;
  };
  /** The cheapest pose at one frame, looked for everywhere and not only near the spec's own. */
  const search = (i: number): Pose6 => {
    const cost = costAt(i, []);
    const seeds = [want[i]!];
    for (let n = 1; n <= SEEDS; n++)
      seeds.push(
        bounds.map(([lo, hi], d) => {
          const reach = [1.9, 1.9, 1.4, Number.POSITIVE_INFINITY, 0.8, 0.8][d]!;
          const from = Math.max(lo, want[i]![d]! - reach);
          const to = Math.min(hi, want[i]![d]! + reach);
          return from + (to - from) * halton(n, [2, 3, 5, 7, 11, 13][d]!);
        }),
      );
    return seeds
      .map((h) => ({ h, c: cost(h) }))
      .sort((a, b) => a.c - b.c)
      .slice(0, 8)
      .map(({ h }) => {
        const to = solve(i, h, []);
        return { h: to, c: cost(to) };
      })
      .sort((a, b) => a.c - b.c)[0]!.h;
  };
  /** Steer the arm toward `pose`, by a share of the way for each frame. */
  const steer = (pose: Pose6, share: (t: number) => number) => {
    want = want.map((h, i) => h.map((x, d) => x + (pose[d]! - x) * share(times[i]!)));
  };
  const depth = (h: Pose6, i: number) => {
    const pts = place(frames[i]!, h);
    return Math.max(...limbPts.map((_, k) => inside(frames[i]!, pts[k]!) + clear - allow[k]!));
  };

  // The way clear can be the far side of the body from where the spec left the arm, which no small
  // step finds: look everywhere at the end, for where a dead arm comes to rest, and then at the worst
  // frame that is left, and let the arm travel through what that finds.
  if (limp) steer(search(times.length - 1), (t) => ramp(t, limp));
  let best = { poses: want, worst: Number.POSITIVE_INFINITY };
  for (let round = 0; round <= DETOURS; round++) {
    const off = fall();
    const poses = want.map((h, i) => h.map((x, d) => x + off[i]![d]!));
    const deep = poses.map(depth);
    const worst = Math.max(...deep);
    if (worst < best.worst) best = { poses, worst };
    if (worst < DEEP * map.height || round === DETOURS) break;
    const at = deep.indexOf(worst);
    const mid = times[at]!;
    const end = times.at(-1)!;
    const away = (t: number) =>
      ramp(t, [0, DETOUR]) * (returns(spec) ? ramp(end - t, [0, DETOUR]) : 1);
    steer(search(at), (t) => away(t) * (1 - ramp(Math.abs(t - mid), [0, DETOUR])));
  }
  return best.poses.map((h, i) => h.map((x, d) => x - written[i]![d]!));

  function fall(): Pose6[] {
    const plus = (a: Pose6, b: Pose6) => a.map((x, d) => x + b[d]!);
    let off: Pose6[] = want.map(() => DOFS.map(() => 0));
    // Forward, so each frame starts from the last; then back, held by the neighbours on both sides.
    for (let i = 1; i < times.length && !held(i); i++)
      off[i] = plus(
        solve(i, plus(want[i]!, off[i - 1]!), [off[i - 1]!]),
        want[i]!.map((x) => -x),
      );
    off = smoothed(off);
    for (let i = held(times.length - 1) ? times.length - 2 : times.length - 1; i > 0; i--)
      off[i] = plus(
        solve(i, plus(want[i]!, off[i]!), off[i + 1] ? [off[i - 1]!, off[i + 1]!] : [off[i - 1]!]),
        want[i]!.map((x) => -x),
      );
    return smoothed(off);
  }

  function smoothed(v: Pose6[]): Pose6[] {
    const cols = DOFS.map((_, d) =>
      blur(
        v.map((h) => h[d]!),
        2,
      ),
    );
    return v.map((_, i) => (held(i) ? DOFS.map(() => 0) : cols.map((c) => c[i]!)));
  }
}

export function fitClip(file: string, map: RigMap, spec: ClipSpec): Solved {
  const skin = readSkin(file);
  const count = (spec.samples ?? 30) + 1;
  const zeros = () => new Array<number>(count).fill(0);
  const nudge: Nudge = {
    lift: zeros(),
    tilt: Array.from({ length: count }, () => [0, 0]),
    legs: Object.fromEntries(map.legs.map((l) => [l.id, zeros()])),
    arms: {},
    wings: {},
  };
  const free: ClipSpec = {
    ...spec,
    keys: (spec.keys ?? []).map((k) => ({ ...k, pose: withoutWrists(k.pose ?? {}) })),
  };
  let solved = fitBody(file, map, free, skin, nudge);
  const { byName } = namesOf(solved.skel);
  // The second arm has to see where the first one went.
  for (const a of (map.arms ?? []).filter(isJointed)) {
    const arm = armSetup(solved.skel, a, byName);
    const want = armTotals(free, arm.side, solved.times).map((h) => DOFS.map((k) => h[k]));
    const off = fitArm(solved, map, free, skin, arm, want);
    nudge.arms[a.id] = off.map((o) => Object.fromEntries(DOFS.map((k, d) => [k, o[d]!])));
    solved = poseClip(file, map, free, nudge);
  }
  // A shoulder can be what the body lies on, and no turn of the arm lifts that. Once limp, it lies as fitBody laid it.
  const everything = skin.owner.map((_, v) => v);
  const trunk = trunkOf(solved.skel, map, skin);
  const area = vertexAreas(skin);
  const limp = spec.fit ? spec.fit.limp : undefined;
  const low = solved.times.map((t, i) => {
    const at = skinAt(solved, skin, i);
    const strict = lowest(at, everything);
    const u = limp ? ramp(t, limp) : 0;
    return u ? strict + u * (restHeight((v) => at[v * 3 + 1]!, trunk, area) - strict) : strict;
  });
  const floor = Math.min(0, low[0]!) - CLEAR * map.height;
  envelope(
    low.map((y) => Math.max(0, floor - y)),
    2,
  ).forEach((u, i) => {
    nudge.lift[i]! += u;
  });
  if (limp) {
    // Turning the arms can lift the shoulders a body lies on.
    const hover = Math.max(0, low[laidAt(solved.times, limp)]!);
    solved.times.forEach((t, i) => {
      nudge.lift[i]! -= hover * ramp(t, limp);
    });
  }
  if (returns(spec)) {
    // Even a few millimetres of lift left on the last frame bend the knees away from the first.
    const end = solved.times.at(-1)!;
    const settle = (v: number[]) =>
      v.forEach((x, i) => {
        v[i] = v[0]! + (x - v[0]!) * ramp(end - solved.times[i]!, [0, DETOUR]);
      });
    settle(nudge.lift);
    for (const v of Object.values(nudge.legs)) settle(v);
  }
  return poseClip(file, map, free, nudge);
}

function withoutWrists(pose: NonNullable<NonNullable<ClipSpec["keys"]>[number]["pose"]>) {
  if (!pose.arms) return pose;
  const arms = Object.fromEntries(
    Object.entries(pose.arms).map(([side, h]) => {
      if (typeof h !== "object") return [side, h];
      const { wristPitch: _p, wristSpread: _s, ...rest } = h;
      return [side, rest];
    }),
  );
  return { ...pose, arms };
}
