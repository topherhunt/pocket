/**
 * Clips built from hand-authored keyframes rather than a footfall cycle.
 *
 * Sitting and lying down have no gait to synthesise -- there is no stride, no
 * duty factor, no phase offset, just a body that goes from one shape to another.
 * So they are written as a handful of key poses and interpolated.
 *
 * A pose is deliberately a SMALL VOCABULARY of body-frame scalars, not joint
 * rotations: a rig map gives the same handles on any quadruped, and a spec
 * written in `{ spine: { pitch } }` works on a fox and a stag while one written
 * in quaternions for `bone_14` works on neither. The feet still go through IK,
 * which is what keeps a sitting animal's front paws on the ground instead of
 * hovering wherever the hip rotation left them.
 *
 * Handles, all optional, all relative so they carry across body sizes:
 *   root   lift, fore, lat    fractions of height / wheelbase
 *          pitch, yaw, roll   radians, the whole body turned about its hips
 *   spine  pitch, yaw, roll   radians, spread along the chain
 *   head   pitch, yaw, roll   radians, spread along the neck
 *   rider  pitch, yaw, roll   radians, spread from the seat to the head of whoever
 *                             rides on the rig's `rider` joints
 *          tip                radians, the whole rider rolled rigidly at the seat:
 *                             same sign as roll, for one sliding out of the saddle
 *          bow, cheek         the head only, after those: about where the muzzle now points,
 *                             down, and over onto its right cheek
 *   tail   pitch, yaw, curl   radians, spread along the tail
 *          swing              radians, the whole tail turned rigidly at its root,
 *                             same sign as pitch: a scorpion's strike throws the
 *                             tail forward from the base while pitch opens its arch
 *          wave, phase        with the spec's `bodyPath: true`, a legless body laid on
 *                             gait.ts's `bodyPath` S of amplitude `wave` (fraction of
 *                             body length) instead of its bind coil; `waves` on the
 *                             spec sets how many S bends fit along it
 *   swell  head, tail         stretches the chain's last joint and all it carries, such as a
 *                             skull or a jaw: `all` evenly, and `long`, `tall` and `wide` on top,
 *                             each a share of its size added, so 0 is its own size and 1 double.
 *                             They are the joint's own axes nearest the body's forward, up and side
 *   trail  run                with the spec's `trail: { points, home }`, how far the head has
 *                             gone along that path, counted in its points, the body
 *                             following after; see trail.ts. Needs `flow`. The other
 *                             handles shape the standing pose the path leaves from
 *          roll               radians, the whole body rolled about its own line
 *   wings  spread, sweep      radians, mirrored across the pair
 *          tuck               radians, turned about forward AFTER the sweep: rolls a
 *                             wing swept back flat against the flank, which
 *                             spread cannot, being applied before it
 *          open               0..1, how far a wing that names a `fold` is opened to
 *                             its spread bind; it stands folded at 0
 *          left, right        the same four for one wing, added to the pair's
 *   arms   pitch, spread      radians, mirrored across the pair
 *          fold               radians the last joint turns in toward the mouth
 *          left, right        the same three for one plain arm, added to the pair's
 *          left, right, both  per-arm handles for a jointed arm, see arm.ts;
 *                             `both` is added to each side
 *   legs   <legId>: { fore, lat, lift, pitch }  foot target offset, paw tilt
 *          under              0..1, unscaled: slides the base the offsets are
 *                             measured from, fore-aft, from the rest foot to
 *                             under the leg's top joint. A fold-down places the
 *                             foot against the shoulder; a mesh standing
 *                             mid-stride would otherwise fold each leg differently
 *          ground             0..1, unscaled: lowers that base to the rig's ground.
 *                             A no-op where the foot joint is a hoof; a hare's
 *                             hind foot joint is its ankle, 16cm up
 *          carried            0..1, unscaled: moves that base with the leg's top joint and
 *                             turns the offsets to the way that end of the body now
 *                             faces, so a curled-up sleeper's paws stay beneath it
 *          all: { ... }       added to every leg, so one spec carries a pounce
 *                             across rigs whatever they name their legs
 *
 * By default the body comes to rest at every key, which suits a blow or a held pose
 * and makes a fall look posed. `flow: true` runs the motion through the keys instead,
 * stopping a handle only where it turns back. A key then sets ONLY the handles it
 * names (without `flow` an omitted handle reads zero), so arms and head can trail the
 * body on keys of their own; a handle holds its last value to the end, and `{}` is the
 * standing pose, which returns everything to zero. A key marked `hit: true` is an
 * impact: its handles reach it still speeding up, and leave it from rest.
 *
 * `crouch` drops the body by a fraction of height on every key, as a gait's
 * does, so a pose clip stands at the same height as the idle it cuts from.
 *
 * `ripple` legs (gait.ts's `rippleOf`) keep stroking through a pose clip by the spec's
 * `rippleSwing`, `rippleLift`, `rippleFreq` and `rippleWaves`, clip time standing for the
 * cycle. `rippleTuck` (radians) curls each one in under the belly, eased in over the whole
 * clip while the stroke fades, for a death; set on a rig without ripple chains, any of these throws.
 *
 * `riderOptional: true` lets a shared spec written on a mount pose its rider and
 * still play on a riderless body; without it, `rider` keys on such a body throw.
 *
 * `unweighted: [legId, ...]` names feet that are not carrying the animal, which
 * is what a dig needs: the forepaws work at ground level without standing on it.
 *
 * `scale: { <group>: <number> }` dials one group of handles down (or up) for one
 * body, defaulting to 1 so a spec that omits it is unchanged. A shared spec is
 * relative, so it mostly carries across animals -- but only mostly, and where it
 * does not the mismatch is confined to a group. Foot offsets go by `wheelbase`,
 * right for a gait but too far for a fold-down on a long body: a hare does not
 * stretch its forepaws twice as far ahead as a fox just because its body is
 * twice as long, it stretches them as far as its legs go. Tail angles are the
 * same story the other way -- the fox's sit sweeps its tail 2 radians, which a
 * hare's short thick tail turns inside out at the base.
 */

import { type Vec3, decompose } from "../glb.ts";
import { ARM_HANDLES, type ArmHandle, poseArm } from "./arm.ts";
import { type Knot, easeAt, flowAt } from "./curve.ts";
import {
  DEFAULTS,
  type Foot,
  type Pair,
  type Solved,
  armsOf,
  bend,
  bendHeads,
  bodyPath,
  checkTracks,
  faceForward,
  flattenWing,
  foldWing,
  headsOf,
  namesOf,
  pairsOf,
  perchOf,
  reachesOf,
  record,
  rippleAngle,
  rippleDir,
  rippleOf,
  rootOf,
  seed,
  strokeRipple,
  tailsOf,
} from "./gait.ts";
import { contactOf, limbSetup, poser, solveLimb } from "./limb.ts";
import type {
  ClipSpec,
  Handles,
  LegHandles,
  PoseKey,
  RigMap,
  SwellHandle,
  WingHandle,
} from "./rig-map.ts";
import {
  type Skeleton,
  add,
  cross,
  dot,
  jointAt,
  loadSkeleton,
  norm,
  qAxisAngle,
  qConj,
  qMul,
  qRotate,
  scale,
  sub,
} from "./skeleton.ts";
import { trailOf } from "./trail.ts";

/**
 * Which of the joint's own axes a swell along a body direction stretches: a scale can only run along
 * those, and one well off the direction would pull the part askew.
 */
function swellAxis(skel: Skeleton, j: number, handle: SwellHandle, along: Vec3): number {
  const m = skel.world(j);
  const near = [0, 3, 6].map((k) => Math.abs(dot([m[k]!, m[k + 1]!, m[k + 2]!], along)));
  const axis = near.indexOf(Math.max(...near));
  if (near[axis]! < Math.SQRT1_2)
    throw new Error(`joint ${skel.name(j)} lies too far askew to swell ${handle}`);
  return axis;
}

type Key = PoseKey & { pose: NonNullable<PoseKey["pose"]> };
type Group = "root" | "spine" | "head" | "rider" | "tail" | "trail" | "wings" | "arms";

/**
 * One handle's value over the clip. Where the spec flows, a key sets only the handles it names,
 * so a limb can trail the body on keys of its own; `{}` is the standing pose and sets them all.
 */
function trackOf(
  keys: readonly Key[],
  pick: (pose: Key["pose"]) => number | undefined,
  flow: boolean,
): (t: number) => number {
  if (!flow) {
    const knots = keys.map((k) => ({ t: k.t, v: pick(k.pose) ?? 0 }));
    return (t) => easeAt(knots, t);
  }
  const knots = flowKnots(keys, pick);
  return (t) => flowAt(knots, t);
}

const flowKnots = (keys: readonly Key[], pick: (pose: Key["pose"]) => number | undefined): Knot[] =>
  keys.flatMap((k, i): Knot[] => {
    const v = pick(k.pose) ?? (i === 0 || !Object.keys(k.pose).length ? 0 : undefined);
    return v === undefined ? [] : [{ t: k.t, v, hit: k.hit ?? false }];
  });

/** `trackOf`, worked out once per handle. */
function tracksOf(keys: readonly Key[], flow: boolean) {
  const made = new Map<string, (t: number) => number>();
  return (t: number, handle: string, pick: (pose: Key["pose"]) => number | undefined): number => {
    let track = made.get(handle);
    if (!track) {
      track = trackOf(keys, pick, flow);
      made.set(handle, track);
    }
    return track(t);
  };
}

export type Hitch = Record<"spread" | "sweep" | "tuck", number>;

/** Corrections fit.ts lays over the spec, one entry per frame: heights in world units, arm handles in radians. */
export interface Nudge {
  lift: number[];
  legs: Record<string, number[]>;
  arms: Record<string, Partial<Record<ArmHandle, number>>[]>;
  /** Radians the whole body leans from where the spec laid it, about forward and then sideways. */
  tilt: [number, number][];
  /** Radians added to the head's pitch, the spine's, the head's `bow`, the skull's levelling on that bowed neck and the
   *  tail's pitch, with the share of the head's `cheek` it turns. */
  chin: { nod: number; slump: number; bow: number; level: number; turned: number; tail: number };
  /** Radians every arm, and any leg with no pair, is pitched up at its root to clear the ground its body bows to. */
  raise: number;
  /** Radians the head bows further on each frame, to stay down while the body under it breathes. */
  steady: number[];
  /** How much of `raise` and of `chin.nod`, `slump` and `level` each frame takes. */
  share: number[];
  /** A wing going limp: `amount` of the way shut along its own fold, or along `fold` when it has none; its handles fade as it shuts, and `hitch` (radians of them) holds a sleeper's wing clear of the ground. */
  wings: Record<string, { fold: Pair["fold"]; amount: number[]; hitch?: Hitch }>;
}

/** One arm's handles as the spec keys them, at each of `times`. */
export function armTotals(
  spec: ClipSpec,
  side: number,
  times: readonly number[],
): Record<ArmHandle, number>[] {
  const keys = (spec.keys ?? []).map((k): Key => ({ ...k, pose: k.pose ?? {} }));
  const sample = tracksOf(keys, spec.flow ?? false);
  const which = side > 0 ? "left" : "right";
  return times.map(
    (t) =>
      Object.fromEntries(
        ARM_HANDLES.map((f) => [
          f,
          (sample(t, `both.${f}`, (p) => p.arms?.both?.[f]) +
            sample(t, `${which}.${f}`, (p) => p.arms?.[which]?.[f])) *
            (spec.scale?.arms ?? 1),
        ]),
      ) as Record<ArmHandle, number>,
  );
}

export function poseClip(rigFile: string, map: RigMap, rawSpec: ClipSpec, nudge?: Nudge): Solved {
  const spec = { samples: 30, crouch: 0, ...rawSpec };
  if (!Array.isArray(spec.keys) || spec.keys.length < 2) {
    throw new Error("a pose clip needs at least two keys");
  }
  const keys: Key[] = spec.keys.map((k) => ({ ...k, pose: k.pose ?? {} }));
  for (let i = 1; i < keys.length; i++) {
    const was = keys[i - 1]!.t;
    const now = keys[i]!.t;
    if (!(now > was)) throw new Error(`pose keys must ascend in time, got ${was} then ${now}`);
  }
  const duration = spec.duration ?? keys[keys.length - 1]!.t;

  const skel = loadSkeleton(rigFile);
  const { byName, named } = namesOf(skel);
  const { forward: fwd, lateral: lat } = map.frame;
  const up: Vec3 = [0, 1, 0];

  // A sit folds a hind leg further than any gait does, so a pose spec may widen
  // the IK's joint limits: `limits: { fold, straighten, hipLimit }` in radians.
  const limits = spec.limits ?? {};
  const perch = perchOf(
    map,
    map.legs.map((l) => limbSetup(skel, l, byName)),
    spec.airborne,
  );
  const legs = perch.legs;
  const spine = named(map.spine);
  const heads = headsOf(map, named);
  const rider = named(map.rider ?? []);
  if (!rider.length && !spec.riderOptional && keys.some((k) => k.pose.rider))
    throw new Error("the spec poses a rider, and this rig names no `rider` joints");
  const tails = tailsOf(map, named);
  const tail = tails[0]!;
  const wings = pairsOf(map.wings, "wings", named);
  const arms = armsOf(map, skel, byName, named);
  const ripple = rippleOf(map, skel, named);
  const rippleSwing = spec.rippleSwing ?? 0;
  const rippleLift = spec.rippleLift ?? 0;
  const rippleTuck = spec.rippleTuck ?? 0;
  const rippleCycle = {
    rippleFreq: spec.rippleFreq ?? DEFAULTS.rippleFreq,
    rippleWaves: spec.rippleWaves ?? DEFAULTS.rippleWaves,
  };
  if ((rippleSwing || rippleLift || rippleTuck) && !ripple.length)
    throw new Error("the spec strokes or tucks `ripple` legs, and this rig names none");
  const driven = [
    ...spine,
    ...heads.flatMap((h) => h.chain),
    ...rider,
    ...tails.flat(),
    ...legs.flatMap((l) => l.chain),
    ...wings.flatMap((w) => w.chain),
    ...arms.plain.flatMap((a) => a.chain),
    ...arms.jointed.flatMap((a) => a.chain),
    ...ripple.flatMap((r) => r.chain),
  ];
  // The whole body turns about the hips, not about the root joint: Tripo puts a
  // human's root on the ground between the feet, and a lie-down pivoted there
  // would swing the torso through the floor. A legless body turns about its root.
  const pivot = legs.length
    ? scale(
        legs.reduce((s, l) => add(s, skel.pos(l.hip)), [0, 0, 0] as Vec3),
        1 / legs.length,
      )
    : skel.pos(rootJoint(skel));

  const scaleOf = spec.scale ?? {};
  const flow = spec.flow ?? false;
  if (!flow && keys.some((k) => k.hit))
    throw new Error("a `hit` key needs the spec's `flow: true`");
  if (spec.trail && !flow) throw new Error("a `trail` needs the spec's `flow: true`");
  if (!spec.trail && keys.some((k) => k.pose.trail))
    throw new Error("the spec keys `trail`, and has no `trail` path");
  const runs = flowKnots(keys, (p) => p.trail?.run);
  const sample = tracksOf(keys, flow);
  const at = (t: number, group: Group, field: string) =>
    sample(t, `${group}.${field}`, (p) => (p[group] as Handles | undefined)?.[field]) *
    (scaleOf[group] ?? 1);
  const legRaw = (t: number, id: string, field: keyof LegHandles) =>
    sample(t, `legs.${id}.${field}`, ({ legs }) => {
      const own = legs?.[id]?.[field];
      const all = legs?.all?.[field];
      return own === undefined && all === undefined ? undefined : (own ?? 0) + (all ?? 0);
    });
  const legAt = (t: number, id: string, field: keyof LegHandles) =>
    legRaw(t, id, field) * (scaleOf.legs ?? 1);
  const wingAt = (t: number, side: number, field: WingHandle) => {
    const which = side > 0 ? "left" : "right";
    return (
      at(t, "wings", field) +
      sample(t, `wings.${which}.${field}`, (p) => p.wings?.[which]?.[field]) * (scaleOf.wings ?? 1)
    );
  };
  const armAt = (t: number, which: "left" | "right" | "both", field: ArmHandle) =>
    sample(t, `arms.${which}.${field}`, (p) => p.arms?.[which]?.[field]) * (scaleOf.arms ?? 1);
  // Feet this clip declares are not carrying the animal. A digging forepaw rakes
  // backwards through the dirt at its own rest height, so by geometry it is
  // planted -- but it bears no weight, and scoring it as stance reports the
  // intended stroke as skating. The hind feet still have to hold still.
  const unweighted = new Set(spec.unweighted ?? []);
  // A leg that `follows` another is posed by its twin's keys; keys of its own would be ignored.
  const keyOf = new Map(map.legs.map((l) => [l.id, l.follows ?? l.id]));
  for (const l of map.legs) {
    if (!l.follows) continue;
    if (unweighted.has(l.id) || keys.some((k) => k.pose.legs?.[l.id]))
      throw new Error(`the spec keys leg ${l.id}, which follows ${l.follows}; key that leg`);
  }
  const keyFor = (id: string) => {
    const k = keyOf.get(id);
    if (k === undefined) throw new Error(`the rig map has no leg ${id}`);
    return k;
  };

  const reaches = reachesOf(wings, spec.wingReach ?? 1);
  const n = spec.samples;
  const times: number[] = [];
  const tracks = new Map<number, number[]>();
  const scales = new Map<number, number[]>();
  const swells = (["head", "tail"] as const).flatMap((part) => {
    if (!keys.some((k) => k.pose.swell?.[part])) return [];
    const j = (part === "head" ? heads[0]!.chain : tail).at(-1);
    if (j === undefined) throw new Error(`the spec swells the ${part}, and this rig names none`);
    const track: number[] = [];
    scales.set(j, track);
    const ways = (
      [
        ["long", fwd],
        ["tall", up],
        ["wide", lat],
      ] as const
    )
      .filter(([f]) => keys.some((k) => k.pose.swell?.[part]?.[f] !== undefined))
      .map(([f, along]) => ({ f, axis: swellAxis(skel, j, f, along) }));
    return [{ part, track, ways }];
  });
  const frames: Solved["frames"] = [];
  const rootTranslations: number[] = [];
  let root: number | null = null;

  for (let i = 0; i <= n; i++) {
    const t = (i / n) * duration;
    times.push(t);
    const pose = poser(skel);
    if (root === null) root = rootOf(pose);
    // The root is a track like any other once a key turns it, so every frame
    // has to carry it, including the ones where the turn is zero.
    seed(pose, [root, ...driven]);
    for (const [j, k] of reaches) pose.setReach(j, k);

    let offset = add(
      add(
        scale(
          up,
          (at(t, "root", "lift") - spec.crouch) * map.height - perch.sink + (nudge?.lift[i] ?? 0),
        ),
        scale(fwd, at(t, "root", "fore") * map.wheelbase),
      ),
      scale(lat, at(t, "root", "lat") * map.wheelbase),
    );
    // Turning the root joint turns everything about the root's own origin, so
    // the offset also carries the hips back to where they were.
    const [tip, dip] = nudge?.tilt[i] ?? [0, 0];
    const turn = qMul(
      qMul(qAxisAngle(fwd, tip), qAxisAngle(lat, dip)),
      qMul(
        qMul(qAxisAngle(fwd, at(t, "root", "roll")), qAxisAngle(up, at(t, "root", "yaw"))),
        qAxisAngle(lat, at(t, "root", "pitch")),
      ),
    );
    if (turn[3] < 1) {
      pose.rotateWorld(root, turn);
      const arm = sub(pivot, pose.pos(root));
      offset = add(offset, sub(arm, qRotate(turn, arm)));
    }
    pose.setOffset(offset);

    bend(pose, spine, lat, at(t, "spine", "pitch") + (nudge ? nudge.chin.slump * nudge.share[i]! : 0));
    bend(pose, spine, up, at(t, "spine", "yaw"));
    bend(pose, spine, fwd, at(t, "spine", "roll"));
    faceForward(pose, heads, up);
    bendHeads(pose, heads, lat, at(t, "head", "pitch") + (nudge ? nudge.chin.nod * nudge.share[i]! : 0));
    bendHeads(pose, heads, up, at(t, "head", "yaw"));
    bendHeads(pose, heads, fwd, at(t, "head", "roll"));
    const bow = at(t, "head", "bow") + (nudge ? nudge.chin.bow + nudge.steady[i]! : 0);
    const cheek = at(t, "head", "cheek") * (nudge?.chin.turned ?? 1);
    for (const h of heads) {
      const j = h.chain.at(-1)!;
      const bound = decompose(skel.world(j)).rotation;
      const muzzle = () => qRotate(qMul(pose.rotation(j), qConj(bound)), qRotate(qAxisAngle(up, -h.yaw), fwd));
      if (bow) bend(pose, h.chain, norm(cross(up, muzzle())), bow);
      const level = nudge ? nudge.chin.level * nudge.share[i]! : 0;
      if (level) bend(pose, [j], norm(cross(up, muzzle())), -level);
      if (cheek) bend(pose, h.chain, muzzle(), cheek);
    }
    if (rider.length) {
      bend(pose, rider.slice(0, 1), fwd, at(t, "rider", "tip"));
      bend(pose, rider, lat, at(t, "rider", "pitch"));
      bend(pose, rider, up, at(t, "rider", "yaw"));
      bend(pose, rider, fwd, at(t, "rider", "roll"));
    }
    if (spec.bodyPath) {
      const shift = bodyPath(pose, skel, root, tail, map.frame, {
        amp: at(t, "tail", "wave"),
        waves: spec.waves ?? 1,
        phase: at(t, "tail", "phase"),
      });
      offset = add(offset, scale(lat, shift));
      if (spec.rears) {
        const drop = (at: (j: number) => Vec3) => dot(sub(at(root), at(tail[0]!)), up);
        offset = add(offset, scale(up, drop((j) => pose.pos(j)) - drop((j) => skel.pos(j))));
      }
      pose.setOffset(offset);
    }
    for (const c of tails.filter((c) => c.length)) {
      const swing = at(t, "tail", "swing");
      if (swing) pose.rotateWorld(c[0]!, qAxisAngle(lat, swing));
      bend(pose, c, lat, at(t, "tail", "pitch") + (nudge?.chin.tail ?? 0) + at(t, "tail", "curl") + perch.tail);
      bend(pose, c, up, at(t, "tail", "yaw"));
    }
    if (spec.trail) {
      const body = [...[...tail].reverse(), root, ...heads[0]!.chain];
      const trail = trailOf(pose, map, spec.trail, body, root);
      const arc = flowAt(
        runs.map((k) => ({ ...k, v: trail.arcOf(k.v) })),
        t,
      );
      trail.lay(arc, at(t, "trail", "roll"), offset);
    }
    // Mirrored pairs: one number opens or sweeps both, the map's `side` negating
    // whichever has to turn the other way. See `pairsOf` in gait.ts.
    for (const w of wings) {
      const limp = nudge?.wings[w.id];
      const u = limp ? limp.amount[i]! : 0;
      const shut = Math.max(0, 1 - wingAt(t, w.side, "open") - (spec.wingOpen ?? 0));
      if (limp && !w.fold.length) foldWing(pose, skel, { ...w, fold: limp.fold }, u);
      else foldWing(pose, skel, w, shut + (1 - shut) * u);
      flattenWing(pose, skel, w, (spec.wingFlat ?? 0) * (w.fold.length ? 1 - shut : 1) * (1 - u));
      const wing = (f: "spread" | "sweep" | "tuck") =>
        ((wingAt(t, w.side, f) + (map.wingRest?.[f] ?? 0) * shut) * (1 - u) + (limp?.hitch?.[f] ?? 0)) * w.side;
      bend(pose, w.chain, fwd, wing("spread"));
      bend(pose, w.chain, up, wing("sweep"));
      bend(pose, w.chain, fwd, wing("tuck"));
    }
    for (const a of arms.plain) {
      const which = a.side > 0 ? "left" : "right";
      const own = (f: "pitch" | "spread" | "fold") =>
        at(t, "arms", f) +
        sample(t, `arms.${which}.${f}`, (p) => p.arms?.[which]?.[f]) * (scaleOf.arms ?? 1);
      bend(pose, a.chain, lat, own("pitch"));
      bend(pose, a.chain, fwd, own("spread") * a.side);
      bend(pose, a.chain.slice(-1), up, -own("fold") * a.side);
    }
    for (const a of arms.jointed) {
      const which = a.side > 0 ? "left" : "right";
      const h: Partial<Record<ArmHandle, number>> = {};
      for (const f of ARM_HANDLES)
        h[f] = armAt(t, "both", f) + armAt(t, which, f) + (nudge?.arms[a.id]?.[i]?.[f] ?? 0);
      poseArm(pose, a, h, map.frame);
    }
    if (nudge?.raise)
      for (const a of [...arms.plain, ...arms.jointed, ...(map.legs.length ? ripple : [])])
        pose.rotateWorld(a.chain[0]!, qAxisAngle(lat, -nudge.raise * nudge.share[i]!));
    if (ripple.length) {
      const s = t / duration;
      const tuck = rippleTuck ? s * s * (3 - 2 * s) : 0;
      for (const r of ripple) {
        const a = rippleAngle(r, s, rippleCycle);
        // The segment's own axes, so a body rolled on its side tucks its legs to its belly, not into the ground.
        const seg = skel.parent.get(r.chain[0]!)!;
        const turn = qMul(pose.rotation(seg), qConj(decompose(skel.world(seg)).rotation));
        const [f, u] = [qRotate(turn, fwd), qRotate(turn, up)];
        strokeRipple(pose, r, a, rippleSwing * (1 - tuck), rippleLift * (1 - tuck), f, u);
        // Opposite the lift's turn: the tip comes in toward the midline and under.
        if (tuck) bend(pose, r.chain, norm(cross(u, rippleDir(pose, r, u))), rippleTuck * tuck);
      }
    }

    for (const { part, track, ways } of swells) {
      const of = (f: SwellHandle) => sample(t, `swell.${part}.${f}`, (p) => p.swell?.[part]?.[f]);
      const even = 1 + of("all");
      const size: Vec3 = [even, even, even];
      for (const { f, axis } of ways) size[axis]! += of(f);
      if (Math.min(...size) <= 0) throw new Error(`the ${part} is swelled below nothing at ${t}s`);
      track.push(...size);
    }

    const feet: Foot[] = [];
    for (const leg of legs) {
      const key = keyFor(leg.id);
      const under = legRaw(t, key, "under");
      const drop = legRaw(t, key, "ground") * (map.ground - leg.restFoot[1]);
      const carried = legRaw(t, key, "carried");
      const base = add(
        add(leg.restFoot, scale(fwd, under * dot(sub(skel.pos(leg.hip), leg.restFoot), fwd))),
        scale(up, drop),
      );
      const segment = skel.parent.get(leg.hip)!;
      const ahead = qRotate(qMul(pose.rotation(segment), qConj(decompose(skel.world(segment)).rotation)), fwd);
      const facing = qAxisAngle(up, carried * Math.atan2(dot(ahead, lat), dot(ahead, fwd)));
      const hip = skel.pos(leg.hip);
      const moved = sub(pose.pos(leg.hip), hip);
      const place = add(
        add(hip, scale(sub(moved, scale(up, dot(moved, up))), carried)),
        qRotate(facing, sub(base, hip)),
      );
      const target = add(
        add(
          add(place, scale(qRotate(facing, fwd), legAt(t, key, "fore") * map.wheelbase)),
          scale(qRotate(facing, lat), legAt(t, key, "lat") * map.wheelbase),
        ),
        scale(up, legAt(t, key, "lift") * map.height + (nudge?.legs[leg.id]?.[i] ?? 0)),
      );
      solveLimb(pose, leg, target, { ...limits, pitch: legAt(t, key, "pitch"), pitchAxis: lat });
      // A pose clip has no swing, so every foot is load-bearing unless the spec
      // deliberately lifted it. Measured against the leg's OWN rest foot, lowered
      // only by the spec's `ground`, not a single ground plane: `map.ground` is
      // the lowest joint in the rig, while a foot joint sits wherever the rigger
      // put it -- the hare's hind pair are ankles 16cm up -- so against one plane
      // a leg reads permanently airborne and drops out of the slide check.
      const planted = !unweighted.has(key) && target[1] - leg.restFoot[1] - drop < 1e-4;
      feet.push({
        id: leg.id,
        target,
        planted,
        actual: pose.pos(leg.foot),
        contact: contactOf(pose, leg),
        floor: leg.restContact[1] + drop,
      });
    }

    record(tracks, pose);
    rootTranslations.push(...pose.localTranslation(root));
    frames.push({ u: i / n, t, bob: 0, sway: 0, feet });
  }
  if (root === null) throw new Error("a clip needs at least one sample");
  checkTracks(skel, tracks, n);

  // `diagnose` measures against a ground that slides backward, which a pose clip
  // has none of. Zero stride zeroes that speed, and stance slide then reports
  // plain drift of a foot that was supposed to stay put.
  return {
    skel,
    map,
    frames,
    times,
    tracks,
    root,
    rootTranslations,
    reaches,
    ...(scales.size ? { scales } : {}),
    legs,
    stride: 0,
    stepHeight: 0,
    spec: { duration, duty: 1 },
  };
}

function rootJoint(skel: Skeleton): number {
  const r = skel.joints.find((j) => !jointAt(skel, skel.parent.get(j)));
  if (r === undefined) throw new Error("the rig has no root joint");
  return r;
}
