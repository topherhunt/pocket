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
 *   lies   for a sleep, the body is laid by `lieDown` instead, and each jointed arm rests on the
 *          ground clear of it, one way for the whole clip
 *   eats   for a meal off the ground, only this: see `reachDown`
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
/** Seconds a fitted clip takes from its first frame, as keyed, to the full nudge the fit gives it. */
const ONSET = 0.1;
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
 * How a wing with no `fold` of its own shuts: swung from its root to trail along the spine toward the
 * hips, then twisted about that line so its membrane lies flat, on a sleeper against its own flank and
 * on a dead body, given the frame it is `laid` in, on the face it lands on. Turns in the bind frame.
 */
function flankFold(solved: Solved, map: RigMap, skin: Skin, wing: Pair, laid?: number): Pair["fold"] {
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
  const under = (frame: number) => {
    const last = worldsAt(solved, frame).get(chest);
    if (!last) throw new Error(`joint ${map.spine.at(-1)} was not posed`);
    return xformDir(skel.world(chest), [-last[1]!, -last[4]!, -last[7]!]);
  };
  const lies = flat(tailward, laid === undefined ? out : under(laid));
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

const along = (at: Float32Array, v: number, axis: Vec3) =>
  at[v * 3]! * axis[0] + at[v * 3 + 1]! * axis[1] + at[v * 3 + 2]! * axis[2];

/** The jaw's share of a head's skin, clear of whatever horns or crest it carries. */
function jawOf(head: number[], bind: Float32Array, forward: Vec3): number[] {
  const half = (axis: Vec3) =>
    head.map((v) => along(bind, v, axis)).sort((a, b) => a - b)[head.length >> 1]!;
  const [mid, tall] = [half(forward), half([0, 1, 0])];
  return head.filter((v) => along(bind, v, forward) >= mid && bind[v * 3 + 1]! <= tall);
}

/** A head's skin, or that of the part it is set in when the face belongs to its body. */
function headSkin(skel: Skeleton, skin: Skin, joint: number): number[] {
  const mine = below(skel, joint);
  const head = skin.owner.flatMap((j, v) => (mine.has(j) ? [v] : []));
  for (let j = skel.parent.get(joint); !head.length; j = skel.parent.get(j)) {
    if (j === undefined) throw new Error("no skin on the head or anything it is set in");
    head.push(...skin.owner.flatMap((o, v) => (o === j ? [v] : [])));
  }
  return head;
}

/** How near the ground a meal is eaten, in head lengths: a jaw already this close is let be. */
const NEAR = 0.02;
/** How far a head may push into the ground for its jaw to reach it, in its own lengths: tusks and a beard do. */
const ROOTS = 0.09;

/**
 * Bring an eater's jaw to the ground where the clip has it lowest: the body dips over bending forelegs and
 * sinks, the back slumps and the neck nods, by as little as does it. Other frames take the share of that
 * which their own head is down, and more, so that a meal is mostly eaten low.
 */
function reachDown(file: string, map: RigMap, spec: ClipSpec, skin: Skin, nudge: Nudge): Solved {
  const solved = poseClip(file, map, spec, nudge);
  const { skel } = solved;
  const { byName } = namesOf(skel);
  const joint = byName.get(map.head.at(-1)!);
  if (joint === undefined) throw new Error("an eater needs a head");
  const head = headSkin(skel, skin, joint);
  const { forward } = map.frame;
  const bind = skinned(skin, (j) => skel.world(j));
  const chin = jawOf(head, bind, forward);
  const jaw = chin.length ? chin : head;
  const snout = [...head]
    .sort((a, b) => along(bind, b, forward) - along(bind, a, forward))
    .slice(0, Math.ceil(head.length / 8));
  const middle = (at: Float32Array, verts: number[]): Vec3 =>
    scale(
      verts.reduce((m, v) => add(m, [at[v * 3]!, at[v * 3 + 1]!, at[v * 3 + 2]!]), [0, 0, 0] as Vec3),
      1 / verts.length,
    );
  /** How far the muzzle is tucked back past straight down, 0 to 1. */
  const tucked = (at: Float32Array) =>
    Math.max(0, -dot(norm(sub(middle(at, snout), middle(at, head))), forward));
  const long = Math.max(
    ...[0, 1, 2].map((a) => {
      const of = head.map((v) => bind[v * 3 + a]!);
      return Math.max(...of) - Math.min(...of);
    }),
  );
  const area = vertexAreas(skin);
  const trunk = trunkOf(skel, map, skin);
  const rests = (at: Float32Array, verts: number[]) =>
    restHeight((v) => at[v * 3 + 1]!, verts, area) / map.height;
  const clear = Math.max(0, rests(bind, trunk));
  // Any of a hydra's heads may be the one that eats, and none may go under.
  const heads = [head, ...(map.extraHeads ?? []).map((h) => headSkin(skel, skin, byName.get(h.chain.at(-1)!)!))].flat();
  const deep = solved.times.map((_, i) => lowest(skinAt(solved, skin, i), heads) / long);
  const [least, most] = [Math.min(...deep), Math.max(...deep)];
  if (least > -ROOTS && least < NEAR) return solved;
  const share = deep.map((y) => (spec.fit!.eats && most - least > 0.05 ? 1 - ((y - least) / (most - least)) ** 2 : 1));
  const when = solved.times[deep.indexOf(least)]!;
  type Bend = [dip: number, nod: number, drop: number, slump: number, level: number];
  const bent = ([dip, nod, drop, slump, level]: Bend, share: number[]): Nudge => ({
    ...nudge,
    lift: share.map((u) => -drop * map.height * u),
    tilt: share.map((u) => [0, dip * u]),
    chin: { ...nudge.chin, nod, slump, level },
    share,
  });
  const keys = spec.keys ?? [];
  const bite = keys.reduce((m, k) => (Math.abs(k.t - when) < Math.abs(m.t - when) ? k : m)).pose;
  const still: ClipSpec = { ...spec, samples: 1, keys: [{ t: 0, pose: bite }, { t: 1, pose: bite }] };
  // A body with no legs lies where it is, and only its front comes down.
  const legless = !map.legs.length;
  // A pillar bows from its waist: tipped whole it would drive its front leg into the ground.
  const pillar = map.spine.length > 2 && map.legs.length > 4;
  const bounds: Bend[] = legless
    ? [[0, -1.2, 0, 0, 0], [1.4, 1.4, 0, 0, 1.6]]
    : [[pillar ? 0 : -0.2, -1.2, 0, 0, 0], [pillar ? 0.1 : 0.9, 2.4, 0.45, 1.8, 1.6]];
  const limbs = [...(map.arms ?? []).map((a) => a.chain), ...(legless ? [] : (map.ripple ?? []))];
  const armed = new Set(limbs.flatMap((chain) => [...below(skel, byName.get(chain[0]!)!)]));
  const reaching = skin.owner.flatMap((j, v) => (armed.has(j) ? [v] : []));
  const face = new Set(heads);
  const rest = skin.owner.flatMap((j, v) => (armed.has(j) || face.has(v) ? [] : [v]));
  const [buried, sunk] = [reaching, rest].map((verts) => (verts.length ? Math.min(0, lowest(bind, verts)) : 0)) as [number, number];
  const cost = (b: Bend) => {
    const now = skinAt(poseClip(file, map, still, bent(b, [1, 1])), skin, 0);
    const [low, gap] = [lowest(now, heads) / long, rests(now, jaw) * (map.height / long)];
    const [dip, nod, drop, slump, level] = b;
    return (
      4 * Math.max(0, low) +
      8 * Math.max(0, -0.6 * ROOTS - low) +
      1.5 * Math.max(0, gap - 0.05) +
      6 * Math.max(0, (sunk - lowest(now, rest)) / map.height - 0.03) +
      4 * Math.max(0, clear / 3 - rests(now, trunk)) +
      0.5 * tucked(now) +
      0.15 * Math.abs(dip) +
      0.1 * Math.abs(nod) +
      0.5 * drop +
      0.15 * slump +
      0.05 * level
    );
  };
  let best = { miss: Number.POSITIVE_INFINITY, bend: [0, 0, 0, 0, 0] as Bend };
  const attempt = (bend: Bend) => {
    const miss = cost(bend);
    if (miss < best.miss - 1e-5) best = { miss, bend };
  };
  for (const dip of pillar ? [0] : [0, 0.2, 0.45, 0.7])
    for (const nod of [-0.9, -0.45, 0, 0.45, 0.9, 1.6])
      for (const drop of legless ? [0] : [0, 0.15]) for (const level of [0, 0.8]) for (const slump of map.spine.length > 2 ? [0, 1] : [0]) attempt([dip, nod, drop, slump, level]);
  for (let step = 1; step > 0.05; ) {
    const was = best.miss;
    [0.2, 0.3, 0.1, 0.3, 0.4].forEach((size, i) => {
      for (const turn of [-1, 1]) {
        const bend: Bend = [...best.bend];
        bend[i] = Math.max(bounds[0]![i]!, Math.min(bounds[1]![i]!, bend[i]! + turn * size * step));
        attempt(bend);
      }
    });
    if (best.miss > was - 1e-4) step /= 2;
  }
  const { bend } = best;
  Object.assign(nudge, bent(bend, share));
  if (reaching.length)
    for (; nudge.raise < 1.5; nudge.raise += 0.1)
      if (lowest(skinAt(poseClip(file, map, still, { ...nudge, ...bent(bend, [1, 1]) }), skin, 0), reaching) > buried - 0.02 * map.height) break;
  // A bite taken to the side can go deeper than the one that was fitted.
  const eaten = poseClip(file, map, spec, nudge);
  const deeper = eaten.times.map((_, i) => Math.max(0, -0.9 * ROOTS * long - lowest(skinAt(eaten, skin, i), heads)));
  nudge.lift = nudge.lift.map((y, i) => y + deeper[i]!);
  return poseClip(file, map, spec, nudge);
}

/** How far a sleeper's thighs may sink out of sight, in heights, before they hold its trunk up. */
const SINKS = 0.15;
/** How far the ground presses into a lying body, in heights, and how far it may be pitched or its head bowed, radians. */
const PRESS = 0.015;
const SLOPE = 0.3;
/** How far off the ground a jaw may lie, in heights, before the spine slumps to bring it down. */
const REACH = 0.02;
const BOW = 1.3;
/** How far a sleeper's muzzle may point up or down, radians, before it looks stuck in the ground. */
const NOSES = 0.15;
/** How far under the ground a sleeper's wing may reach, in heights, before it is drawn up. */
const DRAGS = 0.04;

/**
 * Lay a sleeper on the ground: the skin of its trunk's rear and front thirds, its feet and its tail all
 * down, and with "chin" the head bowed until the jaw rests there too, turned onto its `cheek` as far as its
 * horns let it. Leaves in `nudge` what that took. Measured on the first frame, which a sleep breathes out on, and the same for every frame, so
 * the body breathes as written, over a head that stays down.
 */
function lieDown(
  file: string,
  map: RigMap,
  spec: ClipSpec,
  skin: Skin,
  nudge: Nudge,
  lies: "belly" | "chin",
): Solved {
  const first = spec.keys?.[0]?.pose ?? {};
  const still: ClipSpec = {
    ...spec,
    samples: 1,
    keys: [
      { t: 0, pose: first },
      { t: 1, pose: first },
    ],
  };
  const standing = poseClip(file, map, still);
  const { skel } = standing;
  const { byName } = namesOf(skel);
  const joint = (n: string) => {
    const j = byName.get(n);
    if (j === undefined) throw new Error(`the rig has no joint ${n}`);
    return j;
  };
  const owned = (js: Set<number>) => skin.owner.flatMap((j, v) => (js.has(j) ? [v] : []));
  const area = vertexAreas(skin);
  const { forward } = map.frame;
  const trunk = owned(new Set(map.spine.map(joint)));
  if (!trunk.length) throw new Error("a sleeper needs skin on its spine to lie on");
  const bind = skinned(skin, (j) => skel.world(j));
  const order = trunk.map((v) => along(bind, v, forward)).sort((a, b) => a - b);
  const [back, ahead] = [order[Math.floor(order.length / 3)]!, order[Math.floor((order.length * 2) / 3)]!];
  const ends = [
    trunk.filter((v) => along(bind, v, forward) <= back),
    trunk.filter((v) => along(bind, v, forward) >= ahead),
  ];
  const thighs = owned(new Set(map.legs.map((l) => joint(l.chain[0]!))));
  const head = owned(below(skel, joint(map.head.at(-1)!)));
  const jaw = jawOf(head, bind, forward);
  // A deep throat may be skinned to the neck.
  const throat = owned(below(skel, joint(map.head[0]!)));
  const feet = map.legs.map((l) => ({
    id: l.id,
    verts: owned(below(skel, joint(l.chain.at(-2)!))),
  }));
  let [lift, dip, rock] = [0, 0, 0];
  let chin = { nod: 0, slump: 0, bow: 0, level: 0, turned: 1, tail: 0 };
  const leg = Object.fromEntries(map.legs.map((l) => [l.id, 0]));
  const shut = spec.fit && spec.fit.shut;
  const wings = pairsOf(map.wings, "wings", namesOf(skel).named).map((w) => ({
    id: w.id,
    fold: shut && !w.fold.length ? flankFold(standing, map, skin, w) : [],
    hitch: { spread: 0, sweep: 0, tuck: 0 },
    verts: owned(below(skel, w.chain[0]!)),
  }));
  const laid = (times: number): Nudge => ({
    ...nudge,
    lift: Array(times).fill(lift),
    tilt: Array.from({ length: times }, () => [0, dip]),
    legs: Object.fromEntries(Object.entries(leg).map(([k, u]) => [k, Array(times).fill(u)])),
    chin,
    wings: Object.fromEntries(
      wings.map(({ id, fold, hitch }) => [id, { fold, hitch: { ...hitch }, amount: Array(times).fill(shut ? 1 : 0) }]),
    ),
  });
  const look = () => skinAt(poseClip(file, map, still, laid(2)), skin, 0);
  const rests = (at: Float32Array, verts: number[]) =>
    restHeight((v) => at[v * 3 + 1]!, verts, area);
  const settle = () => {
    for (let pass = 0; pass < 10; pass++) {
      const at = look();
      const [rear, front] = ends.map((h) => rests(at, h)) as [number, number];
      const run = (h: number[]) => h.reduce((s, v) => s + along(at, v, forward), 0) / h.length;
      const span = Math.max(0.1 * map.height, run(ends[1]!) - run(ends[0]!));
      // About the lateral axis, a positive turn takes the front down.
      const turn = 0.7 * Math.atan2(front - rear, span);
      dip = Math.max(-0.08 - 0.35 * chin.slump, Math.min(SLOPE, dip + turn));
      if (rock) dip = rock;
      const down = look();
      const sunk = thighs.length ? rests(down, thighs) + SINKS * map.height : Number.POSITIVE_INFINITY;
      lift -= Math.min(rests(down, trunk) + PRESS * map.height, sunk);
      const now = look();
      for (const f of feet) if (f.verts.length) leg[f.id]! -= lowest(now, f.verts);
    }
  };
  const front = [...head].sort((a, b) => along(bind, b, forward) - along(bind, a, forward));
  const [muzzle, nape] = [front.slice(0, head.length >> 2), front.slice(-(head.length >> 2))];
  /** How far the muzzle points below where it stands, radians. */
  const slopes = (at: Float32Array) => {
    const mean = (vs: number[], k: number) => vs.reduce((sum, v) => sum + at[v * 3 + k]!, 0) / vs.length;
    const [x, y, z] = [0, 1, 2].map((k) => mean(muzzle, k) - mean(nape, k)) as Vec3;
    return Math.atan2(-y, Math.hypot(x, z));
  };
  const dips = (at: Float32Array) => slopes(at) - Math.min(SLOPE, slopes(bind));
  const layHead = () => {
    const face = jaw.length ? jaw : head;
    const floor = -PRESS * map.height;
    const weight = face.reduce((sum, v) => sum + area[v]!, 0);
    // The bow and cheek that lay the jaw lowest, the muzzle level, without burying the head.
    let best = Number.POSITIVE_INFINITY;
    let laidBest = chin;
    const tries = [1, 0.5, 0, -0.5, -1].flatMap((turned) =>
      [0, 0.4, 0.8, 1.2].flatMap((level) =>
        Array.from({ length: 18 }, (_, i) => ({ bow: BOW * (i / 8 - 1), level, turned })),
      ),
    );
    for (const { bow, level, turned } of tries) {
      chin = { ...chin, bow, level, turned };
      const at = look();
      const high = face.reduce((sum, v) => sum + area[v]! * at[v * 3 + 1]!, 0) / weight;
      const buried =
        4 * Math.max(0, floor - rests(at, face)) +
        4 * Math.max(0, floor - rests(at, throat)) +
        0.5 * Math.max(0, -lowest(at, head));
      const nosed = Math.max(0, Math.abs(dips(at)) - NOSES);
      const miss = (high + buried) / map.height + 0.2 * nosed + 0.05 * (1 - turned) + 0.02 * (Math.abs(bow) + level);
      if (miss < best) [best, laidBest] = [miss, chin];
    }
    chin = laidBest;
    // Slumping to reach the ground must not leave the rump in the air either.
    return best + (rock ? 0.4 : 1) * Math.max(0, rests(look(), ends[0]!)) / map.height;
  };
  /** Wings that hang lower than a lying body reaches are drawn up out of the ground, close against it. */
  const hitchUp = () => {
    const { lateral, centre } = map.frame;
    for (const w of wings) {
      if (!w.verts.length || lowest(look(), w.verts) > -DRAGS * map.height) continue;
      const cost = () => {
        const at = look();
        const top = trunk.reduce((m, v) => Math.max(m, at[v * 3 + 1]!), 0);
        const sum = w.verts.reduce((total, v) => {
          const y = at[v * 3 + 1]!;
          const out = Math.abs(along(at, v, lateral) - dot(centre, lateral));
          return total + 10 * Math.max(0, -y) + out + 2 * Math.max(0, y - top);
        }, 0);
        const { spread, sweep, tuck } = w.hitch;
        return sum / w.verts.length / map.height + 0.02 * Math.hypot(spread, sweep, tuck);
      };
      let least = cost();
      for (let step = 0.4; step > 0.04; step /= 2)
        for (let better = true; better; ) {
          better = false;
          for (const f of ["spread", "sweep", "tuck"] as const)
            for (const turn of [-step, step]) {
              w.hitch[f] += turn;
              const now = cost();
              if (now < least - 1e-4) [least, better] = [now, true];
              else w.hitch[f] -= turn;
            }
        }
    }
  };
  settle();
  if (lies === "chin" && head.length) {
    // A short neck reaches the ground only from a spine slumped over, and a neckless head from a round belly
    // rocked forward; a body neither helps keeps its own.
    let least = layHead();
    if (rests(look(), jaw.length ? jaw : head) > REACH * map.height) {
      const was = { lift, dip, chin, leg: { ...leg } };
      let kept = was;
      for (const slump of [0.3, 0.6, 0.9, 1.2]) {
        chin = { ...chin, slump, bow: 0, level: 0, turned: 1 };
        settle();
        const at = layHead();
        if (at < least - 0.03) [least, kept] = [at, { lift, dip, chin, leg: { ...leg } }];
      }
      const level = was.dip;
      for (const turn of [0.12, 0.24, 0.36, 0.48]) {
        rock = level + turn;
        chin = { ...chin, slump: 0, bow: 0, level: 0, turned: 1 };
        settle();
        const at = layHead();
        if (at < least - 0.03) [least, kept] = [at, { lift, dip, chin, leg: { ...leg } }];
      }
      rock = 0;
      ({ lift, dip, chin } = kept);
      Object.assign(leg, kept.leg);
    }
  }
  const tail = owned(new Set((map.tail ?? []).slice(1).flatMap((n) => [...below(skel, joint(n))])));
  if (tail.length) {
    let best = Number.POSITIVE_INFINITY;
    let laidBest = 0;
    for (let drop = -1.5; drop <= 1.5; drop += 0.1) {
      chin.tail = drop;
      const miss = Math.abs(rests(look(), tail) + PRESS * map.height) / map.height + 0.01 * Math.abs(drop);
      if (miss < best) [best, laidBest] = [miss, drop];
    }
    chin.tail = laidBest;
  }
  hitchUp();
  Object.assign(nudge, laid(nudge.lift.length));
  let solved = poseClip(file, map, spec, nudge);
  if (lies === "chin" && head.length) {
    const down = lowest(look(), head);
    const rises = (steady: number[]) => {
      solved = poseClip(file, map, spec, { ...nudge, steady });
      return solved.times.map((_, i) => lowest(skinAt(solved, skin, i), head) - down);
    };
    // A head laid back along its flank may go down as its neck comes up, so each frame's own answer is measured.
    let [was, rise] = [nudge.steady, rises(nudge.steady)];
    const least = { steady: [...was], off: rise.map(Math.abs) };
    let next = was.map((u) => u + 0.06);
    for (let pass = 0; pass < 6; pass++) {
      const now = rises(next);
      now.forEach((y, i) => {
        if (Math.abs(y) < least.off[i]!) [least.steady[i], least.off[i]] = [next[i]!, Math.abs(y)];
      });
      const after = next.map((u, i) => {
        const slope = (now[i]! - rise[i]!) / (u - was[i]!);
        return Math.abs(slope) > 0.02 * map.height ? Math.max(-0.5, Math.min(0.5, u - now[i]! / slope)) : u;
      });
      [was, rise, next] = [next, now, after.map((u, i) => (Math.abs(u - next[i]!) < 1e-4 ? u + 1e-3 : u))];
    }
    // The first and last frames are one pose.
    nudge.steady = blur(least.steady, 1).map((u, i, all) => (i === 0 || i === all.length - 1 ? 0 : u));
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
  const lies = spec.fit ? spec.fit.lies : undefined;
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
    k < limbPts.length && !lies ? Math.max(0, inside(frames[0]!, p) + clear) : 0,
  );
  const under = start.map((p) => (lies ? 0 : Math.max(0, clear - p[1])));

  const costAt = (i: number, near: Pose6[]) => {
    const f = frames[i]!;
    const slack = limp ? ramp(times[i]!, limp) : lies ? 1 : 0;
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

  if (lies) {
    const rested = search(0).map((x, d) => x - written[0]![d]!);
    return written.map(() => rested);
  }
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
    chin: { nod: 0, slump: 0, bow: 0, level: 0, turned: 1, tail: 0 },
    raise: 0,
    steady: zeros(),
    share: new Array<number>(count).fill(1),
  };
  const free: ClipSpec = {
    ...spec,
    keys: (spec.keys ?? []).map((k) => ({ ...k, pose: withoutWrists(k.pose ?? {}) })),
  };
  // A legless sleeper's body lies already: only its reared front has to come down.
  if (spec.fit && (spec.fit.eats || (spec.fit.lies === "chin" && !map.legs.length))) return reachDown(file, map, spec, skin, nudge);
  const lies = spec.fit ? spec.fit.lies : undefined;
  let solved = lies
    ? lieDown(file, map, free, skin, nudge, lies)
    : fitBody(file, map, free, skin, nudge);
  const { byName } = namesOf(solved.skel);
  // The second arm has to see where the first one went.
  for (const a of (map.arms ?? []).filter(isJointed)) {
    const arm = armSetup(solved.skel, a, byName);
    const want = armTotals(free, arm.side, solved.times).map((h) => DOFS.map((k) => h[k]));
    const off = fitArm(solved, map, free, skin, arm, want);
    nudge.arms[a.id] = off.map((o) => Object.fromEntries(DOFS.map((k, d) => [k, o[d]!])));
    solved = poseClip(file, map, free, nudge);
  }
  if (lies) return solved;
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
    // The envelope lifts the frames before a fall too: the first frame keeps none of it, and the last none either.
    const end = solved.times.at(-1)!;
    const settle = (v: number[]) =>
      v.forEach((x, i) => {
        v[i] = x * ramp(solved.times[i]!, [0, ONSET]) * ramp(end - solved.times[i]!, [0, DETOUR]);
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
