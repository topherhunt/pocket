/**
 * Turn a gait spec into per-joint rotation tracks.
 *
 * A spec is written in terms an animator can reason about -- stride, duty
 * factor, footfall phase, step height, body bob -- rather than in quaternions.
 * Footfall phase is what separates the gaits: a walk is four beats evenly
 * spread, a trot is diagonal pairs together.
 *
 * FEET ARE DRIVEN BY POSITION, LIMBS BY IK (limb.ts); everything else (spine,
 * neck, tail) is forward kinematics on sinusoids phase-locked to the gait. That
 * split is the whole point. A leg posed by rotating its joints slides its foot
 * along the ground, and foot slide is the loudest tell of bad quadruped animation.
 *
 * Cycles are IN PLACE -- the ground moves under a stationary animal, which is
 * what a game engine wants and what the bench previews. The forward speed that
 * implies is `stride / (duty * duration)`, and `diagnose()` uses it to check that
 * a planted foot is genuinely still in the ground's frame.
 */

import type { Vec3 } from "../glb.ts";
import { decompose } from "../glb.ts";
import { type Arm, armSetup, isJointed, poseArm } from "./arm.ts";
import {
  type Limb,
  type Pose,
  contactOf,
  limbSetup,
  pivotOnToe,
  poser,
  solveLimb,
} from "./limb.ts";
import type { ClipSpec, GaitParams, LegHandles, PairMap, RigMap } from "./rig-map.ts";
import {
  type Skeleton,
  add,
  cross,
  dot,
  jointAt,
  len,
  loadSkeleton,
  norm,
  qAxisAngle,
  qBetween,
  qConj,
  qMul,
  qRotate,
  scale,
  sub,
} from "./skeleton.ts";

const TAU = Math.PI * 2;
const wrap01 = (v: number) => ((v % 1) + 1) % 1;

/** Resolves joint names to indices, dropping any this rig lacks. */
export type Named = (names: readonly string[] | undefined) => number[];

export function namesOf(skel: Skeleton): { byName: Map<string, number>; named: Named } {
  const byName = new Map(skel.joints.map((j): [string, number] => [skel.name(j), j]));
  const named: Named = (names) =>
    (names ?? []).map((n) => byName.get(n)).filter((j): j is number => j !== undefined);
  return { byName, named };
}

// --- the gait ---------------------------------------------------------------

/**
 * Where one foot sits at phase `p` in [0,1): an offset along the body's forward
 * axis and a lift above the ground.
 *
 * Stance is LINEAR by construction. The body advances at constant speed, so only
 * a linear stance keeps a planted foot still in the ground's frame; easing it
 * would look smoother in isolation and slide visibly in motion.
 */
export function footAt(
  p: number,
  {
    stride,
    duty,
    stepHeight,
    toeOff = 0,
  }: { stride: number; duty: number; stepHeight: number; toeOff?: number },
): { fore: number; lift: number; planted: boolean; pitch: number; tuck: number } {
  if (p < duty) {
    const u = p / duty;
    // The paw stays flat for most of the stance and the heel only comes up at
    // the end. Rolling it from the moment the foot lands instead puts the animal
    // on tiptoe for the whole step.
    return {
      fore: stride * (0.5 - u),
      lift: 0,
      planted: true,
      pitch: toeOff * smooth(clamp01((u - 0.55) / 0.45)),
      tuck: 0,
    };
  }
  const u = (p - duty) / (1 - duty);
  // The swing leaves and meets the ground still carrying part of the stance's
  // backward speed, and rises from it gradually; a foot that reverses in one
  // frame snaps the knee at lift-off and again at landing.
  const carry = (-FOLLOW_THROUGH * (1 - duty)) / duty;
  return {
    fore: stride * (smooth(u) - 0.5 + carry * u * (1 - u) * (1 - 2 * u)),
    lift: stepHeight * Math.sin(Math.PI * u) ** 1.5,
    planted: false,
    // Level early in the swing, so the paw is flat well before it lands.
    pitch: toeOff * (1 - smooth(clamp01(u / 0.35))),
    // How far through folding up the leg is: quick off the ground, then reaching out to land.
    tuck: Math.sin(Math.PI * u ** 0.75) ** 2,
  };
}

/** The share of a folded wrist's or hock's turn the paw below it hangs by. */
const PAW_HANG = 0.7;
/** The share of the stance's speed a foot keeps as it lifts off and as it lands. */
const FOLLOW_THROUGH = 0.5;
const smooth = (u: number) => u * u * (3 - 2 * u);
const clamp01 = (u: number) => Math.min(1, Math.max(0, u));

/**
 * Spread a total angle over a chain, so no one joint takes a visible crease.
 * Each joint inherits its parent's share as well as its own, so the tip receives
 * the whole angle and the base only a fraction: a curl, not a rigid swing.
 *
 * Sign follows the chain, not the body. Positive about the lateral axis pitches
 * a chain that points FORWARD -- the spine, the neck -- downward. A tail points
 * backward, so the same positive number lifts it.
 */
export function bend(pose: Pose, chain: readonly number[], axis: Vec3, total: number): void {
  if (!total || !chain.length) return;
  for (const j of chain) pose.rotateWorld(j, qAxisAngle(axis, total / chain.length));
}

export interface Head {
  chain: number[];
  /** faceYaw, in radians. */
  yaw: number;
}

/**
 * A mesh modelled with its head turned keeps that turn in every clip unless the
 * rig's `faceYaw` (degrees, + toward the creature's left) swings the neck back.
 * Applied before any other head turn, so pitch then lowers a straight neck.
 */
export function faceForward(pose: Pose, heads: readonly Head[], up: Vec3): void {
  for (const h of heads) bend(pose, h.chain, up, h.yaw);
}

/**
 * The main head chain plus the map's `extraHeads` (a second head on its own neck),
 * each with its faceYaw in radians. Every head takes the same pitch, yaw and roll.
 */
export function headsOf(map: RigMap, named: Named): Head[] {
  const rad = (deg: number | undefined) => ((deg ?? 0) * Math.PI) / 180;
  return [
    { chain: named(map.head), yaw: rad(map.faceYaw) },
    ...(map.extraHeads ?? []).map((h) => ({ chain: named(h.chain), yaw: rad(h.faceYaw) })),
  ];
}

/** The main tail chain plus the map's `extraTails`; every tail takes the main tail's pose. */
export const tailsOf = (map: RigMap, named: Named): number[][] => [
  named(map.tail),
  ...(map.extraTails ?? []).map((t) => named(t)),
];

/**
 * The map's `ripple` chains: short FK legs (a millipede's) that no IK plants. Each swings
 * fore and aft and lifts on the forward swing, its phase set by where its root sits along
 * the body so a wave runs down each side, the two sides half a cycle apart.
 */
export function rippleOf(
  map: RigMap,
  skel: Skeleton,
  named: Named,
): { chain: number[]; along: number; side: number }[] {
  const chains = (map.ripple ?? []).map((c) => named(c));
  const roots = chains.map((c) => skel.pos(c[0]!));
  const xs = roots.map((p) => dot(p, map.frame.forward));
  const lo = Math.min(...xs);
  const span = Math.max(...xs) - lo || 1;
  return chains.map((chain, k) => ({
    chain,
    along: (xs[k]! - lo) / span,
    side: dot(roots[k]!, map.frame.lateral) > 0 ? 0 : 0.5,
  }));
}

export type Ripple = ReturnType<typeof rippleOf>[number];

/** Where in its stroke a ripple leg is at `u` (0..1 through the clip). */
export const rippleAngle = (
  r: Ripple,
  u: number,
  spec: Pick<GaitParams, "rippleFreq" | "rippleWaves">,
): number => TAU * (u * spec.rippleFreq + r.along * spec.rippleWaves + r.side);

/** The leg's posed direction, so a turn about it reads fore-aft after bodyPath turns the segment. */
export const rippleDir = (pose: Pose, r: Ripple, up: Vec3): Vec3 => {
  const j = r.chain[0]!;
  return norm(
    r.chain.length > 1 ? sub(pose.pos(r.chain[1]!), pose.pos(j)) : qRotate(pose.rotation(j), up),
  );
};

/** One stroke at angle `a`: a positive sine swings the tip forward, and the lift peaks on the forward swing. */
export function strokeRipple(
  pose: Pose,
  r: Ripple,
  a: number,
  swing: number,
  lift: number,
  fwd: Vec3,
  up: Vec3,
): void {
  const j = r.chain[0]!;
  const d = rippleDir(pose, r, up);
  pose.rotateWorld(j, qAxisAngle(norm(cross(d, fwd)), swing * Math.sin(a)));
  pose.rotateWorld(j, qAxisAngle(norm(cross(d, up)), (lift * (1 + Math.cos(a))) / 2));
}

/** `bend` on every head chain at once. */
export const bendHeads = (pose: Pose, heads: readonly Head[], axis: Vec3, total: number): void => {
  for (const h of heads) bend(pose, h.chain, axis, total);
};

/**
 * Lay a legless body -- the map's `tail`, rooted behind the head -- along a sideways
 * sine y(s) = amp·L·sin(2π(waves·s/L − phase)), s the distance back from the root and L
 * the body's flat length. Each bone keeps its rest length and drop and only changes
 * heading, so a coiled bind uncoils onto the curve; the root turns onto the curve's
 * heading at s = 0. Returns the sideways shift that puts the root on the curve, for the
 * caller's body offset. Rotating joints by a sinusoid instead swings the body about its
 * root and reads as a floor polisher, not a slither.
 */
export function bodyPath(
  pose: Pose,
  skel: Skeleton,
  root: number,
  chain: readonly number[],
  frame: { forward: Vec3; lateral: Vec3 },
  { amp, waves = 1, phase = 0 }: { amp: number; waves?: number; phase?: number },
): number {
  const { forward: fwd, lateral: lat } = frame;
  const tip = chain[chain.length - 1];
  if (tip === undefined) throw new Error("bodyPath needs the map's tail chain, and it is empty");
  const up: Vec3 = [0, 1, 0];
  const rest = [root, ...chain].map((j) => skel.pos(j));
  const bones = rest.slice(1).map((p, k) => sub(p, rest[k]!));
  const flat = bones.map((b) => len(sub(b, scale(up, dot(b, up)))));
  const L = flat.reduce((s, f) => s + f, 0);
  const k = (TAU * waves) / L;
  const A = amp * L;
  const slope = (s: number) => A * k * Math.cos(k * s - TAU * phase);
  const back = (s: number) => norm(sub(scale(lat, slope(s)), fwd));
  pose.rotateWorld(root, qBetween(fwd, norm(sub(fwd, scale(lat, slope(0))))));
  let s = flat[0]!;
  for (let i = 0; i < chain.length - 1; i++) {
    const h = flat[i + 1]!;
    const dir = back(s + h / 2);
    const want = add(scale(dir, h), scale(up, dot(bones[i + 1]!, up)));
    pose.rotateWorld(chain[i]!, qBetween(sub(pose.pos(chain[i + 1]!), pose.pos(chain[i]!)), want));
    s += h * -dot(dir, fwd);
  }
  // The tip joint has no child to aim at; a Blender bone runs along its local +Y.
  const restDir = qRotate(decompose(skel.world(tip)).rotation, up);
  const want = add(
    scale(back(s), len(sub(restDir, scale(up, dot(restDir, up))))),
    scale(up, dot(restDir, up)),
  );
  pose.rotateWorld(tip, qBetween(qRotate(pose.rotation(tip), up), want));
  return A * Math.sin(-TAU * phase);
}

/**
 * Give every joint a clip drives an entry for this frame, even one the frame
 * leaves at its rest rotation. Without it a keyframe that happens to be zero --
 * the first key of a sit, say -- writes no rotation, and the track comes out a
 * sample short of the times it is sampled against.
 */
export function seed(pose: Pose, joints: readonly number[]): void {
  for (const j of joints) pose.setLocal(j, pose.localRotation(j));
}

export const DEFAULTS: GaitParams = {
  duration: 1,
  samples: 24,
  stride: 0.55,
  stepHeight: 0.12,
  duty: 0.62,
  // Tripo binds a creature standing at nearly full leg extension -- the fox has
  // 4mm of slack in a 355mm leg -- so a stride reaches past what the limb can
  // do and the foot skates. Dropping the body first is what buys the bend back,
  // which is why this defaults to a real value rather than zero.
  crouch: 0.045,
  toeOff: 0.3,
  // A walk and a trot rise twice per cycle, once under each diagonal pair; a
  // gallop rises once, on the single suspension, which is what `bobFreq` is for.
  // `bobPhase` shifts where in the cycle the top of the rise lands, in radians:
  // a gait's bob is phase-locked to footfall by construction, but a wingbeat's
  // is not -- a flying animal rises through the DOWNSTROKE, a quarter cycle off
  // where the default puts it.
  // Radians the wrist (front legs) and hock (hind legs) fold at mid-swing, the paw hanging
  // from them toes down. A walking dog lifts its paw by the wrist; without it the leg
  // swings like a stilt. Quadrupeds only.
  wristFlex: 0,
  hockFlex: 0,
  bodyBob: 0,
  bobFreq: 2,
  bobPhase: 0,
  bodySway: 0,
  // `spineFlexPhase` is `bobPhase` for the back: a gallop's flexion peaks at
  // the gather, a bound's at the hinds' landing, and where that falls in the
  // cycle is the spec's footfall order, not the solver's.
  spineYaw: 0,
  spineRoll: 0,
  spineFlex: 0,
  spineFlexPhase: 0,
  // Radians of phase each joint trails the one before: a body wave on a long
  // chain (a serpent, a fish) needs nearer a full cycle across it than 0.4 gives.
  spineLag: 0.4,
  // A sprawler's body wave, in radians: at `undulatePhase` (of the cycle) the hips are yawed this far to
  // the right and the shoulders as far to the left, the back a C between them, so the body carries the left
  // hind and right fore forward. The head looks ahead and the tail carries the wave on, trailing by `tailLag`.
  undulate: 0,
  undulatePhase: 0,
  // How far out to its side a foot arcs at mid-swing, a fraction of the wheelbase.
  stepOut: 0,
  tailLag: 0.8,
  tailSway: 0,
  tailLift: 0,
  tailLiftFreq: 2,
  headBob: 0,
  headYaw: 0,
  headYawPhase: 0,
  // A legless body on `bodyPath`: `pathAmp` (fraction of body length) and `pathWaves`
  // shape the curve, `pathTravel` is how many wavelengths run down it per cycle (1 for
  // a slither, 0 for a resting S), `pathSway` rocks its phase back and forth.
  pathAmp: 0,
  pathWaves: 1,
  pathTravel: 0,
  pathSway: 0,
  // Wings and forelimbs, on a rig whose map names them. Each is a MIRRORED PAIR
  // taking one amplitude, because an animator thinks "beat the wings", not
  // "roll the left one +0.6 and the right one -0.6". The map's `side` carries
  // the sign, so a spec never has to know which way round the rig is built.
  // `wingTuck` is pose.ts's `tuck`: a roll about forward after the sweep.
  wingSpread: 0,
  wingSweep: 0,
  wingTuck: 0,
  wingBeat: 0,
  wingTwist: 0,
  wingFreq: 1,
  // `wingFlat` 0..1 lays each wing level and straight out to the side, however it was bound, so its beat
  // pushes air down (see wings.ts): every airborne clip sets it, and the other handles start from there.
  // `wingTips` 0..1 moves the beat from every joint alike to the outer ones, so the shoulders stay still.
  // `wingReach` draws the outer joints out to this many times their distance, for a wing too short to fly on.
  // `wingOpen` 0..1 opens a wing that names a `fold`: 0 stands with it folded, 1 is its spread bind.
  wingFlat: 0,
  wingTips: 0,
  wingReach: 1,
  wingOpen: 0,
  armPitch: 0,
  armSpread: 0,
  armSwing: 0,
  // A jointed arm (see arm.ts) takes its carriage at the shoulder and elbow
  // instead of along the chain, and swings against the leg on its own side:
  // `armSwing` is the shoulder's amplitude, `elbowSwing` how much further the
  // elbow folds as the arm comes forward.
  armRaise: 0,
  armTwist: 0,
  armElbow: 0,
  elbowSwing: 0,
  // How far each wrist circles once a cycle: a lance held upright sways at its tip.
  wristSway: 0,
  // Constant carriage, applied before the waves. A Tripo bind pose is whatever
  // the generator felt like -- the fox's tail lies on the ground, where it hides
  // the hind legs -- so a clip has to state the posture it wants. `tailYaw` swings a tail
  // modelled curled to one side back behind (+ toward the creature's right; see `bend`).
  spinePitch: 0,
  headPitch: 0,
  tailPitch: 0,
  tailYaw: 0,
  // Overrides for the IK joint limits -- see `solveLimb`. A fast gait folds a
  // leg harder than a walk does.
  limits: {},
  // In the air nothing is load-bearing, so the legs ride with the body instead
  // of staying pinned to a world point, and no foot counts as planted. Without
  // it a flying creature's feet hang in space while its body bobs past them.
  airborne: false,
  // Per-leg offsets on the stance station, in the same units as a pose clip's
  // leg handles: `{ hindLeft: { fore, lat, lift, pitch } }`, `pitch` tilting
  // the foot toes-down about the lateral axis once the leg is placed. This is
  // what hangs the legs under a flying animal with its claws pointed down.
  legHold: {},
  // Airborne legs swinging loose fore and aft, a fraction of wheelbase, each leg a quarter
  // cycle behind the last, `dangleFreq` times per clip (0 follows the wingbeat). A slow
  // dangle is a long clip with several beats in it: duration 1.5, wingFreq 6, dangleFreq 1.
  legDangle: 0,
  dangleFreq: 0,
  // `ripple` legs: swing and lift in radians, `rippleFreq` strokes per clip, `rippleWaves`
  // waves along the body at once. Pose clips take them too, see pose.ts.
  rippleSwing: 0,
  rippleLift: 0,
  rippleFreq: 2,
  rippleWaves: 1.5,
};

const NO_HOLD: LegHandles = { fore: 0, lat: 0, lift: 0, pitch: 0 };

export interface Pair {
  id: string;
  side: number;
  chain: number[];
  fold: { joint: number; axis: Vec3; angle: number }[];
  /** The turn at its root that lays it level for flight, see wings.ts. */
  flat?: { axis: Vec3; angle: number };
}

/** Lay a wing `amount` (0..1) of the way flat for flight, the axis riding along with the body. */
export function flattenWing(pose: Pose, skel: Skeleton, wing: Pair, amount: number): void {
  if (!amount) return;
  if (!wing.flat) throw new Error(`the spec lays wing ${wing.id} flat, and the rig map has no turn for it`);
  const { axis, angle } = wing.flat;
  pose.rotateWorld(wing.chain[0]!, qAxisAngle(qRotate(bodyTurn(pose, skel, wing), axis), angle * amount));
}

/** How far the clip has turned what a wing hangs from. */
function bodyTurn(pose: Pose, skel: Skeleton, wing: Pair) {
  const body = skel.parent.get(wing.chain[0]!);
  if (!jointAt(skel, body)) throw new Error(`wing ${wing.id} hangs off no joint`);
  return qMul(pose.rotation(body), qConj(decompose(skel.world(body)).rotation));
}

/** Turn a wing `amount` (0..1) of the way to its `fold`, the axes riding along with the body. */
export function foldWing(pose: Pose, skel: Skeleton, wing: Pair, amount: number): void {
  if (!wing.fold.length || !amount) return;
  const turn = bodyTurn(pose, skel, wing);
  for (const f of wing.fold)
    pose.rotateWorld(f.joint, qAxisAngle(qRotate(turn, f.axis), f.angle * amount));
}

/**
 * The mirrored FK chains -- wings, forelimbs -- a rig map may name, resolved to
 * joints. `side` is +1 on the creature's left and -1 on its right; a rig map
 * without the group simply yields none and every handle for it goes unused.
 */
export function pairsOf(list: readonly PairMap[] | undefined, key: string, named: Named): Pair[] {
  return (list ?? []).map((p) => {
    const chain = named(p.chain);
    if (chain.length !== p.chain.length) {
      throw new Error(`rig map ${key} "${p.id}" names a joint this rig does not have`);
    }
    const fold = (p.fold ?? []).map((f) => ({
      joint: chain[p.chain.indexOf(f.bone)]!,
      axis: norm(f.axis),
      angle: f.angle,
    }));
    return { id: p.id, side: p.side, chain, fold, ...(p.flat ? { flat: p.flat } : {}) };
  });
}

/** Every wing joint past its root drawn out by `reach`. */
export const reachesOf = (wings: readonly Pair[], reach: number): Map<number, number> =>
  new Map(reach === 1 ? [] : wings.flatMap((w) => w.chain.slice(1).map((j): [number, number] => [j, reach])));

/**
 * The map's arms split by kind: `jointed` ones carry shoulder/elbow/wrist and
 * are posed by arm.ts, `plain` ones are mirrored chains driven like wings.
 */
export function armsOf(
  map: RigMap,
  skel: Skeleton,
  byName: Map<string, number>,
  named: Named,
): { jointed: Arm[]; plain: Pair[] } {
  const all = map.arms ?? [];
  return {
    jointed: all.filter(isJointed).map((a) => armSetup(skel, a, byName)),
    plain: pairsOf(
      all.filter((a) => !isJointed(a)),
      "arms",
      named,
    ),
  };
}

/**
 * The leg on an arm's side of the body, for swinging the arm against it. Sides
 * are read off the rest feet rather than the map's ids, so a map that calls its
 * legs whatever it likes still pairs them up.
 */
function sameSideLeg<L extends Limb>(legs: readonly L[], side: number, lat: Vec3): L | undefined {
  const mid = legs.reduce((s, l) => s + dot(l.restFoot, lat), 0) / legs.length;
  return legs.find((l) => Math.sign(dot(l.restFoot, lat) - mid) === side);
}

/**
 * A mesh modelled mid-flight holds its feet up off the ground; the map's `perch`
 * names how far (`height`, metres), which legs hang by some other height (`feet`), and how much
 * to raise the tails (`tail`, radians), so ground clips can stand it on its feet. Airborne clips ignore it.
 */
export function perchOf<L extends Limb>(
  map: RigMap,
  legs: L[],
  airborne: boolean | undefined,
): { legs: L[]; sink: number; tail: number } {
  const p = airborne ? undefined : map.perch;
  if (!p) return { legs, sink: 0, tail: 0 };
  const down = (l: L, v: Vec3): Vec3 => [v[0], v[1] - (p.feet?.[l.id] ?? p.height), v[2]];
  return {
    legs: legs.map((l) => ({ ...l, restFoot: down(l, l.restFoot), restContact: down(l, l.restContact) })),
    sink: p.height,
    tail: p.tail ?? 0,
  };
}

/** One foot in one sampled frame, for `diagnose`. `floor` is a pose clip's deliberately lowered plant height. */
export interface Foot {
  id: string;
  target: Vec3;
  planted: boolean;
  actual: Vec3;
  contact: Vec3;
  floor?: number;
}

/** A clip solved to per-joint tracks, plus what `diagnose` needs to score it. */
export interface Solved {
  skel: Skeleton;
  map: RigMap;
  spec: { duty: number; duration: number };
  times: number[];
  /** Node index -> flat [x,y,z,w, ...], one quaternion per time. */
  tracks: Map<number, number[]>;
  root: number;
  rootTranslations: number[];
  /** Node index -> flat [x,y,z, ...], for the joints a clip stretches. */
  scales?: Map<number, number[]>;
  /** Node index -> how many times its bound distance from its parent it stands off, for the whole clip. */
  reaches?: Map<number, number>;
  /** Node index -> flat [x,y,z, ...], its own translation, for the joints a clip draws off their place. */
  slides?: Map<number, number[]>;
  frames: { u: number; t: number; bob: number; sway: number; feet: Foot[] }[];
  legs: Limb[];
  stride: number;
  stepHeight: number;
}

/** The first root joint of a pose, which carries the body's translation track. */
export function rootOf(pose: Pose): number {
  const r = pose.roots[0];
  if (r === undefined) throw new Error("the rig has no root joint");
  return r;
}

/** Append one frame's local rotations to the clip's tracks. */
export function record(tracks: Map<number, number[]>, pose: Pose): void {
  for (const [j, q] of pose.posed()) {
    let track = tracks.get(j);
    if (!track) {
      track = [];
      tracks.set(j, track);
    }
    track.push(...q);
  }
}

/**
 * A joint only some frames touched would write a short track, which glTF
 * cannot represent. Nothing in a solve is conditional on the frame, so this
 * firing means a leg or a wave silently skipped a sample.
 */
export function checkTracks(skel: Skeleton, tracks: Map<number, number[]>, n: number): void {
  for (const [j, q] of tracks) {
    if (q.length !== (n + 1) * 4)
      throw new Error(`joint ${skel.name(j)} got ${q.length / 4} of ${n + 1} samples`);
  }
}

export function solveClip(rigFile: string, map: RigMap, rawSpec: ClipSpec): Solved {
  const spec = { ...DEFAULTS, ...rawSpec };
  const skel = loadSkeleton(rigFile);
  const { byName, named } = namesOf(skel);

  const { forward: fwd, lateral: lat } = map.frame;
  const up: Vec3 = [0, 1, 0];
  const stride = spec.stride * map.wheelbase;
  const stepHeight = spec.stepHeight * map.height;

  const perch = perchOf(
    map,
    map.legs.map((l) => ({ ...limbSetup(skel, l, byName), phase: spec.phases?.[l.id] ?? 0 })),
    spec.airborne,
  );
  const legs = perch.legs;
  const foreLeg = map.legs.map((l) => l.station.fore > 0);
  const spine = named(map.spine);
  const heads = headsOf(map, named);
  const tails = tailsOf(map, named);
  const tail = tails[0]!;
  const wings = pairsOf(map.wings, "wings", named);
  const arms = armsOf(map, skel, byName, named);
  const ripple = rippleOf(map, skel, named);
  const driven = [
    ...spine,
    ...heads.flatMap((h) => h.chain),
    ...tails.flat(),
    ...legs.flatMap((l) => l.chain),
    ...wings.flatMap((w) => w.chain),
    ...arms.plain.flatMap((a) => a.chain),
    ...arms.jointed.flatMap((a) => a.chain),
    ...ripple.flatMap((r) => r.chain),
  ];
  // A jointed arm swings in step with the opposite leg, which is the same as
  // saying it is half a cycle off the leg on its own side: at that leg's
  // touchdown the arm is furthest back. A body with no leg on that side swings it from phase 0.
  const armPhase = arms.jointed.map((a) => sameSideLeg(legs, a.side, lat)?.phase ?? 0);

  const reaches = reachesOf(wings, spec.wingReach);
  const n = spec.samples;
  const times: number[] = [];
  const tracks = new Map<number, number[]>();
  const frames: Solved["frames"] = [];
  const rootTranslations: number[] = [];
  let root: number | null = null;

  for (let i = 0; i <= n; i++) {
    const u = i / n;
    times.push(u * spec.duration);
    const pose = poser(skel);
    seed(pose, driven);
    for (const [j, k] of reaches) pose.setReach(j, k);
    if (root === null) root = rootOf(pose);

    // Body: the standing crouch, a vertical bob at twice the stride rate -- each
    // diagonal pair passes under the body once per half cycle -- and a lateral
    // sway at the stride rate.
    const bob =
      Math.cos(TAU * u * spec.bobFreq + spec.bobPhase) * spec.bodyBob * map.height -
      spec.crouch * map.height -
      perch.sink;
    const sway = Math.sin(TAU * u) * spec.bodySway * map.height;
    let body = add(scale(up, bob), scale(lat, sway));
    pose.setOffset(body);

    // Spine, neck and tail: FK sinusoids phase-locked to the gait. Each joint in
    // a chain lags the one before it, which is what reads as follow-through.
    const wave = (
      list: readonly number[],
      amp: number,
      axis: Vec3,
      freq: number,
      lagPer: number,
      phase = 0,
      tips = 0,
    ) => {
      if (!amp || !list.length) return;
      list.forEach((j, k) => {
        const share = (1 - tips) / list.length + (tips * 2 * k) / (list.length * Math.max(1, list.length - 1));
        const a = Math.sin(TAU * u * freq - k * lagPer + phase) * amp * (list.length > 1 ? share : 1);
        pose.rotateWorld(j, qAxisAngle(axis, a));
      });
    };
    bend(pose, spine, lat, spec.spinePitch);
    faceForward(pose, heads, up);
    bendHeads(pose, heads, lat, spec.headPitch);
    for (const c of tails) {
      bend(pose, c, lat, spec.tailPitch + perch.tail);
      bend(pose, c, up, spec.tailYaw);
    }
    wave(spine, spec.spineYaw, up, 1, spec.spineLag);
    wave(spine, spec.spineRoll, fwd, 2, 0.3);
    if (spec.undulate) {
      const c = (k: number) => spec.undulate * Math.cos(TAU * (u - spec.undulatePhase) - k * spec.tailLag);
      pose.rotateWorld(root, qAxisAngle(up, -c(0)));
      bend(pose, spine.filter((j) => j !== root), up, 2 * c(0));
      bendHeads(pose, heads, up, -c(0));
      for (const t of tails) t.forEach((j, k) => pose.rotateWorld(j, qAxisAngle(up, (2 * c(k + 1)) / t.length)));
    }
    // Back flexion: negligible at a walk, and the whole engine of a gallop.
    wave(spine, spec.spineFlex, lat, 1, 0.25, spec.spineFlexPhase);
    if (spec.pathAmp) {
      const phase = spec.pathTravel * u + spec.pathSway * Math.sin(TAU * u);
      body = add(
        body,
        scale(
          lat,
          bodyPath(pose, skel, root, tail, map.frame, {
            amp: spec.pathAmp,
            waves: spec.pathWaves,
            phase,
          }),
        ),
      );
      pose.setOffset(body);
    }
    for (const c of tails) {
      wave(c, spec.tailSway, up, 1, spec.tailLag, Math.PI);
      wave(c, spec.tailLift, lat, spec.tailLiftFreq, 0.6);
    }
    for (const h of heads) {
      wave(h.chain, spec.headBob, lat, 2, 0.5);
      wave(h.chain, spec.headYaw, up, 1, 0.5, spec.headYawPhase);
    }
    for (const r of ripple)
      strokeRipple(pose, r, rippleAngle(r, u, spec), spec.rippleSwing, spec.rippleLift, fwd, up);

    // Wings beat about the body's forward axis, so the two have to turn
    // opposite ways to both go down; the twist that pitches the leading edge is
    // the same on both, and rides a quarter cycle ahead of the beat, which is
    // where a real wing's thrust comes from. Arms swing in antiphase instead of
    // mirrored -- that is a phase offset, not a sign flip.
    for (const w of wings) {
      foldWing(pose, skel, w, 1 - spec.wingOpen);
      flattenWing(pose, skel, w, spec.wingFlat * (w.fold.length ? spec.wingOpen : 1));
      bend(pose, w.chain, fwd, (spec.wingSpread + (map.wingRest?.spread ?? 0) * (1 - spec.wingOpen)) * w.side);
      bend(pose, w.chain, up, (spec.wingSweep + (map.wingRest?.sweep ?? 0) * (1 - spec.wingOpen)) * w.side);
      bend(pose, w.chain, fwd, (spec.wingTuck + (map.wingRest?.tuck ?? 0) * (1 - spec.wingOpen)) * w.side);
      wave(w.chain, spec.wingBeat * w.side, fwd, spec.wingFreq, 0.7, 0, spec.wingTips);
      wave(w.chain, spec.wingTwist, lat, spec.wingFreq, 0.5, Math.PI / 2);
    }
    for (const a of arms.plain) {
      bend(pose, a.chain, lat, spec.armPitch);
      bend(pose, a.chain, fwd, spec.armSpread * a.side);
      wave(a.chain, spec.armSwing, lat, 1, 0.4, a.side > 0 ? 0 : Math.PI);
    }
    arms.jointed.forEach((a, k) => {
      const swing = -Math.cos(TAU * (u + armPhase[k]!));
      poseArm(
        pose,
        a,
        {
          raise: spec.armRaise + spec.armSwing * swing,
          spread: spec.armSpread,
          twist: spec.armTwist,
          elbow: spec.armElbow + spec.elbowSwing * swing,
          wristPitch: spec.wristSway * swing,
          wristSpread: spec.wristSway * Math.sin(TAU * (u + armPhase[k]!)),
        },
        map.frame,
      );
    });

    // Legs last: they reach a world-space target, so everything that moves a
    // shoulder has to already be in place before the IK runs.
    const feet: Foot[] = [];
    legs.forEach((leg, k) => {
      const f = footAt(wrap01(u + leg.phase), {
        stride,
        duty: spec.duty,
        stepHeight,
        toeOff: spec.toeOff,
      });
      const hold = spec.legHold[leg.id] ?? NO_HOLD;
      const dangle =
        spec.legDangle *
        Math.sin(TAU * (u * (spec.dangleFreq || spec.wingFreq) - k / 4)) *
        map.wheelbase;
      const side = Math.sign(dot(sub(leg.restFoot, map.frame.centre), lat));
      const out = (f.lift / (stepHeight || 1)) * spec.stepOut * map.wheelbase * side;
      const target = pivotOnToe(
        leg,
        add(
          add(
            add(
              spec.airborne ? add(leg.restFoot, body) : leg.restFoot,
              scale(fwd, f.fore + (hold.fore ?? 0) * map.wheelbase + dangle),
            ),
            scale(lat, (hold.lat ?? 0) * map.wheelbase + out),
          ),
          scale(up, f.lift + (hold.lift ?? 0) * map.height),
        ),
        f.pitch,
        lat,
      );
      const flex = (foreLeg[k] ? spec.wristFlex : spec.hockFlex) * f.tuck;
      solveLimb(pose, leg, target, {
        ...spec.limits,
        flex,
        pitch: f.pitch + PAW_HANG * flex + (hold.pitch ?? 0),
        pitchAxis: lat,
      });
      feet.push({
        id: leg.id,
        target,
        planted: f.planted && !spec.airborne,
        actual: pose.pos(leg.foot),
        contact: contactOf(pose, leg),
      });
    });

    record(tracks, pose);
    rootTranslations.push(...pose.localTranslation(root));
    frames.push({ u, t: u * spec.duration, bob, sway, feet });
  }
  if (root === null) throw new Error("a clip needs at least one sample");
  checkTracks(skel, tracks, n);

  return {
    skel,
    map,
    spec,
    times,
    tracks,
    root,
    rootTranslations,
    reaches,
    frames,
    legs,
    stride,
    stepHeight,
  };
}

// --- checking ---------------------------------------------------------------

export interface Diagnosis {
  speed: number;
  ikStance: number;
  ikSwing: number;
  stanceSlide: number;
  /** Below the height it plants at is a foot through the floor. */
  penetration: number;
  /** A stance foot measurably above its plant height is the animal skating on air. */
  stanceFloat: number;
  loopGap: number;
}

/**
 * Numbers that say whether a solved clip is any good, for the gate and for
 * deciding what to change before re-rendering a sheet.
 *
 * `stanceSlide` is the one that matters. The clip runs in place, so in the
 * ground's frame a planted foot travels forward at `stride / (duty * duration)`;
 * subtracting that motion leaves a number that should be zero. It catches both
 * IK error and a stance curve that is not linear.
 */
export function diagnose(solved: Solved): Diagnosis {
  const { frames, map, spec, stride, times } = solved;
  const fwd = map.frame.forward;
  const speed = stride / (spec.duty * spec.duration);

  // Height is measured against each leg's OWN rest contact, not against one
  // ground plane. A foot joint sits wherever the rigger put it inside the paw --
  // half a metre up, on the fen dragon -- so "how far off the floor" is not a
  // question the joint can answer, while "did this foot leave the height it
  // plants at" is, on any rig. Read at the toe where the map names one: a
  // toe-off lifts the ankle by design and the toe is what must not move. A pose
  // foot carries its own `floor` when the spec lowered it on purpose.
  const restY = new Map(solved.legs.map((l): [string, number] => [l.id, l.restContact[1]]));
  const floorOf = (f: Foot) => {
    if (f.floor !== undefined) return f.floor;
    const y = restY.get(f.id);
    if (y === undefined)
      throw new Error(`a frame has foot ${f.id}, which the solve has no leg for`);
    return y;
  };

  // Stance and swing residuals are different facts. A stance foot that misses
  // its target is skating; a swing foot that misses one just did not lift as far
  // as the spec asked, because the leg ran out of leg. Only the first is a bug.
  let ikStance = 0;
  let ikSwing = 0;
  let sunk = 0;
  let stanceFloat = 0;
  const settled = new Map<string, { i: number; p: Vec3 }[]>();
  for (let i = 0; i < frames.length; i++) {
    for (const f of frames[i]!.feet) {
      const miss = len(sub(f.actual, f.target));
      if (f.planted) ikStance = Math.max(ikStance, miss);
      else ikSwing = Math.max(ikSwing, miss);
      sunk = Math.max(sunk, floorOf(f) - f.contact[1]);
      if (!f.planted) continue;
      stanceFloat = Math.max(stanceFloat, f.contact[1] - floorOf(f));
      // Undo the ground's motion, so a correctly planted foot holds still.
      let pts = settled.get(f.id);
      if (!pts) {
        pts = [];
        settled.set(f.id, pts);
      }
      pts.push({ i, p: add(f.contact, scale(fwd, speed * times[i]!)) });
    }
  }

  // Only compare samples from ADJACENT frames: the jump between the end of one
  // stance and the start of the next is the swing the foot took in between, not
  // a slip, and measuring it would swamp the number this is trying to report.
  let stanceSlide = 0;
  for (const pts of settled.values()) {
    for (let k = 1; k < pts.length; k++) {
      const a = pts[k - 1]!;
      const b = pts[k]!;
      if (b.i !== a.i + 1) continue;
      stanceSlide = Math.max(stanceSlide, len(sub(b.p, a.p)));
    }
  }

  // The loop point: sample 0 and sample n are the same phase, so every track
  // must come back where it started or the clip pops once per cycle.
  let loopGap = 0;
  for (const q of solved.tracks.values()) {
    const a = q.slice(0, 4);
    const b = q.slice(q.length - 4);
    const d = Math.abs(a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]! + a[3]! * b[3]!);
    loopGap = Math.max(loopGap, 2 * Math.acos(Math.min(1, d)));
  }

  return {
    speed,
    ikStance,
    ikSwing,
    stanceSlide,
    penetration: Math.max(0, sunk),
    stanceFloat,
    loopGap,
  };
}
