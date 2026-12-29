// A posable copy of a skeleton, and the IK that plants a leg's foot on a target.
import { type M34, type Quat, type Vec3, compose, decompose, invert, mul } from "../glb.ts";
import type { LegMap, LimbLimits } from "./rig-map.ts";
import {
  type Skeleton,
  add,
  cross,
  dot,
  jointAt,
  len,
  norm,
  qAxisAngle,
  qBetween,
  qConj,
  qMul,
  qRotate,
  sub,
  xformDir,
  scale,
} from "./skeleton.ts";

const IDENTITY: M34 = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];

// --- posing -----------------------------------------------------------------

export interface Pose {
  roots: number[];
  setLocal(j: number, q: Quat): void;
  /** Move the whole skeleton by a world-space vector. */
  setOffset(v: Vec3): void;
  world(j: number): M34;
  pos(j: number): Vec3;
  rotation(j: number): Quat;
  localRotation(j: number): Quat;
  localTranslation(j: number): Vec3;
  /** Draw joint `j` out to `k` times its distance from its parent. */
  setReach(j: number, k: number): void;
  /** Rotate joint `j` by `delta` about its own origin, `delta` given in world space. */
  rotateWorld(j: number, delta: Quat): void;
  posed(): Map<number, Quat>;
}

/**
 * A skeleton with local rotations overridden joint by joint, plus one world
 * offset on the root. World transforms are rebuilt from scratch whenever
 * anything changes: the hierarchy is a few dozen joints, so the simple thing is
 * fast enough and cannot go stale mid-solve.
 */
export function poser(skel: Skeleton): Pose {
  const local = new Map<number, Quat>();
  const roots = skel.joints.filter((j) => !jointAt(skel, skel.parent.get(j)));
  // Where each root joint's parent chain puts it. Non-joint nodes above the
  // skeleton (the armature's own transform) are part of the bind and stay fixed.
  const above = new Map(
    roots.map((r): [number, M34] => {
      const p = skel.parent.get(r);
      return [r, p === undefined ? IDENTITY : skel.world(p)];
    }),
  );
  const reach = new Map<number, number>();
  let offset: Vec3 = [0, 0, 0];
  let cache: Map<number, M34> | null = null;

  const localMatrix = (j: number): M34 => {
    const rest = decompose(skel.restLocal(j));
    const q = local.get(j) ?? rest.rotation;
    // A world offset on the root has to be expressed in the root's parent space,
    // which is also the space glTF's translation channel is written in.
    const top = above.get(j);
    const t = top ? add(rest.translation, xformDir(invert(top), offset)) : scale(rest.translation, reach.get(j) ?? 1);
    return compose(t, q, rest.scale);
  };

  const rebuild = (): Map<number, M34> => {
    const built = new Map<number, M34>();
    const visit = (j: number, parentWorld: M34) => {
      const m = mul(parentWorld, localMatrix(j));
      built.set(j, m);
      for (const c of skel.childrenOf(j)) visit(c, m);
    };
    for (const r of roots) visit(r, above.get(r) as M34);
    return built;
  };

  const api: Pose = {
    roots,
    setLocal(j, q) {
      local.set(j, q);
      cache = null;
    },
    setReach(j, k) {
      reach.set(j, k);
      cache = null;
    },
    setOffset(v) {
      offset = v;
      cache = null;
    },
    world(j) {
      cache ??= rebuild();
      const m = cache.get(j);
      if (!m) throw new Error(`node ${skel.name(j)} is not a joint of the posed skeleton`);
      return m;
    },
    pos(j) {
      const m = api.world(j);
      return [m[9], m[10], m[11]];
    },
    rotation(j) {
      return decompose(api.world(j)).rotation;
    },
    localRotation(j) {
      return local.get(j) ?? decompose(skel.restLocal(j)).rotation;
    },
    localTranslation(j) {
      return decompose(localMatrix(j)).translation;
    },
    rotateWorld(j, delta) {
      const p = skel.parent.get(j);
      let pr: Quat;
      if (jointAt(skel, p)) pr = api.rotation(p);
      else {
        const top = above.get(j);
        if (!top) throw new Error(`joint ${skel.name(j)} has no joint parent and is not a root`);
        pr = decompose(top).rotation;
      }
      // local' = inv(Rparent) * delta * Rparent * local
      api.setLocal(j, qMul(qMul(qMul(qConj(pr), delta), pr), api.localRotation(j)));
    },
    posed() {
      return local;
    },
  };
  return api;
}

// --- limbs ------------------------------------------------------------------
//
// A quadruped leg is NOT a two-bone chain: the stifle bends forward and the hock
// back, the elbow back and the wrist forward. Several joints can therefore take
// the same change of length, and any solver that searches for a split picks a
// different one from frame to frame, which plays as a twitch. So the split is
// FIXED: one fold amount drives every interior hinge together by its share, the
// hip then aims the folded leg, and a target that moves a little moves every
// joint a little.
//
// Both a hinge's axis and its positive direction come from the rest pose (or the
// leg map's `hinges`), so a joint only bends the way it is meant to.

/**
 * Joint limits, in radians: how far past its rest bend a joint may fold, how far
 * it may straighten back out, and how far the whole leg may swing off its rest
 * direction at the hip. Fold has to be generous -- a swing foot lifting clear of
 * the ground folds the hock hard, and a tight limit silently truncates the step
 * arc rather than failing. `solveLimb` takes overrides for a pose, like a sit,
 * that swings a leg further off its rest direction than any gait does.
 */
const FOLD_LIMIT = 1.9;
const STRAIGHTEN = 0.85;
const HIP_LIMIT = 0.95;
/** The sharpest a joint bends in all, rest bend included; past it the bones cross and folding lengthens the leg again. */
const SHUT = 3.0;

const signedAngle = (a: Vec3, b: Vec3, axis: Vec3) => Math.atan2(dot(cross(a, b), axis), dot(a, b));
export const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/**
 * A joint bent less than this at rest cannot say which way it bends: the axis
 * of a two-degree crease is noise, and on a human rig the knee sits as often
 * behind the hip-ankle line as in front of it. A leg map may carry `hingeAxis`,
 * a world vector, which such joints take instead, positive fold about it being
 * the way the knee goes; the ankle, at ninety degrees, keeps its own. `hinges`,
 * `{ <joint>: axis }`, sets a joint's axis whatever its crease: a canine leg's
 * joints alternate (elbow back, wrist forward; stifle forward, hock back), and a
 * scan's crease often points the wrong way.
 */
const STRAIGHT = 0.35;

export interface Limb {
  id: string;
  chain: number[];
  hip: number;
  foot: number;
  /** Each joint's bend axis in its OWN frame, so it rides along when the spine bends or the hip swings; null holds the joint rigid. */
  hinge: (Vec3 | null)[];
  /** The rest pose in world space, for measuring a folded leg without posing it: each bone, and each joint's bend axis. */
  bones: Vec3[];
  axes: (Vec3 | null)[];
  /** How far each joint is already bent, which sets how far it may straighten back out. */
  restBend: number[];
  give: number[];
  parent: number | undefined;
  parentIsJoint: boolean;
  reach: number;
  restFoot: Vec3;
  toe: number | null;
  restContact: Vec3;
  toeArm: Vec3;
  footRest: Quat;
  restDirLocal: Vec3;
}

/**
 * Everything the IK needs about one leg, measured once from the rest pose.
 * `give[i]` is the joint's share of a fold, from the map's
 * `give: { <joint>: 0..1 }`: a deer lowers its chest at the elbow, hardly at the
 * carpus.
 */
export function limbSetup(skel: Skeleton, legMap: LegMap, byName: Map<string, number>): Limb {
  const chain = legMap.chain.map((n) => {
    const j = byName.get(n);
    if (j === undefined)
      throw new Error(`rig map names joint "${n}", which this rig does not have`);
    return j;
  });
  if (chain.length < 3)
    throw new Error(`leg ${legMap.id} has ${chain.length} joints, need at least 3`);

  const P = chain.map(skel.pos);
  const hinge: (Vec3 | null)[] = [null];
  const restBend = [0];
  const give = legMap.chain.map((n) => legMap.give?.[n] ?? 1);
  for (let i = 1; i < chain.length - 1; i++) {
    const a = sub(P[i]!, P[i - 1]!);
    const b = sub(P[i + 1]!, P[i]!);
    if (len(a) < 1e-6 || len(b) < 1e-6)
      throw new Error(`leg ${legMap.id} has a zero-length bone at ${skel.name(chain[i]!)}`);
    const da = norm(a);
    const db = norm(b);
    const axis = cross(da, db);
    const worldRot = decompose(skel.world(chain[i]!)).rotation;
    const named = legMap.hinges?.[legMap.chain[i]!];
    const given =
      named ??
      (legMap.hingeAxis && Math.asin(Math.min(1, len(axis))) < STRAIGHT ? legMap.hingeAxis : null);
    if (given) {
      const g = norm(given);
      hinge[i] = qRotate(qConj(worldRot), g);
      // A knee already creased the right way may straighten back by that much;
      // one creased the wrong way is treated as straight, so it can only fold.
      restBend[i] = Math.max(0, signedAngle(da, db, g));
      continue;
    }
    if (len(axis) < 1e-4) {
      // A dead-straight joint has no bend axis to preserve. Hinging it about an
      // arbitrary axis is worse than leaving it rigid, so it just holds.
      hinge[i] = null;
      restBend[i] = 0;
      continue;
    }
    hinge[i] = qRotate(qConj(worldRot), norm(axis));
    restBend[i] = Math.acos(clamp(dot(da, db), -1, 1));
  }

  const hip = chain[0]!;
  const foot = chain[chain.length - 1]!;
  // The rest hip->foot direction, held in the hip's PARENT frame so the hip's
  // own swing does not move the reference that swing is measured against. A leg
  // hanging straight off the skeleton root has no posable parent, so the
  // reference is simply fixed in world space.
  const parent = skel.parent.get(hip);
  const parentIsJoint = jointAt(skel, parent);
  const parentRot: Quat =
    parent === undefined ? [0, 0, 0, 1] : decompose(skel.world(parent)).rotation;
  let reach = 0;
  for (let i = 1; i < P.length; i++) reach += len(sub(P[i]!, P[i - 1]!));
  const restFoot = P[P.length - 1]!;
  // A human leg is solved to the ANKLE, with the toe a rigid child: solved to
  // the toe instead, the ankle is the joint with slack and CCD folds it through
  // the floor. The map's `toe` names that child, and it is where the leg meets
  // the ground -- what the toe-off pivots about and what the sink check reads.
  let toe: number | null = null;
  if (legMap.toe) {
    const t = byName.get(legMap.toe);
    if (t === undefined)
      throw new Error(
        `rig map leg ${legMap.id} names toe "${legMap.toe}", which this rig does not have`,
      );
    if (skel.parent.get(t) !== foot) {
      throw new Error(
        `rig map leg ${legMap.id}: toe "${legMap.toe}" is not a child of its foot "${legMap.foot}"`,
      );
    }
    toe = t;
  }
  const restContact = toe === null ? restFoot : skel.pos(toe);
  const axes = hinge.map((h, i) =>
    h ? qRotate(decompose(skel.world(chain[i]!)).rotation, h) : null,
  );
  return {
    id: legMap.id,
    chain,
    hip,
    foot,
    hinge,
    bones: P.slice(1).map((p, i) => sub(p, P[i]!)),
    axes,
    restBend,
    give,
    parent,
    parentIsJoint,
    reach,
    restFoot,
    toe,
    restContact,
    toeArm: sub(restFoot, restContact),
    footRest: decompose(skel.world(foot)).rotation,
    restDirLocal: qRotate(qConj(parentRot), norm(sub(restFoot, P[0]!))),
  };
}

/** Where `leg` touches the ground in this pose: its toe if the map named one, else its foot. */
export const contactOf = (pose: Pose, leg: Limb): Vec3 => pose.pos(leg.toe ?? leg.foot);

/**
 * The foot target that keeps the toe still while the foot pitches: a toe-off
 * rolls the foot over the toe, so the ankle it is solved to rises and moves
 * forward by the same turn. A leg with no toe pitches about its foot joint.
 */
export function pivotOnToe(leg: Limb, target: Vec3, pitch: number, axis: Vec3): Vec3 {
  if (leg.toe === null || !pitch) return target;
  return add(target, sub(qRotate(qAxisAngle(axis, pitch), leg.toeArm), leg.toeArm));
}

export interface SolveOptions extends LimbLimits {
  /** Tilts the paw about `pitchAxis` once the leg is placed: toe-off and heel strike. */
  pitch?: number;
  pitchAxis?: Vec3;
  /** Radians of extra fold at the last hinge (wrist, hock), the rest of the leg making up the length: a swinging paw hangs from a folded wrist. */
  flex?: number;
}

/** Where the foot sits from the hip in the rest frame with each hinge turned by `angles`. */
function foldedFoot(limb: Limb, angles: readonly number[]): Vec3 {
  let turn: Quat = [0, 0, 0, 1];
  let at = limb.bones[0]!;
  for (let i = 1; i < limb.bones.length; i++) {
    const axis = limb.axes[i];
    if (axis && angles[i]) turn = qMul(turn, qAxisAngle(axis, angles[i]!));
    at = add(at, qRotate(turn, limb.bones[i]!));
  }
  return at;
}

/**
 * Place `limb`'s foot on `target`: fold its hinges until the foot is as far from
 * the hip as the target is, then turn the hip to aim it. A target out of reach
 * stops at the nearest length and direction the joint limits allow. Returns each
 * hinge's turn.
 *
 * `fold`/`straighten`/`hipLimit` override the walking joint limits for a pose
 * that needs more range, and `give: false` folds every joint by the same share:
 * a lie-down must fold the carpus as far as the elbow, and a stiff carpus sends
 * the elbow up past the shoulder.
 */
export function solveLimb(
  pose: Pose,
  limb: Limb,
  target: Vec3,
  {
    pitch = 0,
    pitchAxis,
    flex = 0,
    fold = FOLD_LIMIT,
    straighten = STRAIGHTEN,
    hipLimit = HIP_LIMIT,
    give = true,
  }: SolveOptions = {},
): number[] {
  const { chain, hip, foot } = limb;
  const last = chain.length - 2;

  const hipAt = pose.pos(hip);
  const want = sub(target, hipAt);
  // The hip is a ball joint, limited to a cone about its rest direction so a far
  // target cannot pull the whole leg out of its socket.
  const ref =
    limb.parentIsJoint && limb.parent !== undefined
      ? qRotate(pose.rotation(limb.parent), limb.restDirLocal)
      : limb.restDirLocal;
  let goal = norm(want);
  let distance = len(want);
  const off = Math.acos(clamp(dot(ref, goal), -1, 1));
  if (off > hipLimit) {
    goal = qRotate(qAxisAngle(norm(cross(ref, goal)), hipLimit), ref);
    distance = Math.max(0, dot(want, goal));
  }

  // `s` above 0 folds each hinge by its share; from 0 to -1 it takes back the
  // rest bend, every hinge finishing together. A hinge eases into its fold limit,
  // since one that stopped dead would hand the rest of the fold to its neighbours
  // within a frame.
  const anglesAt = (s: number): number[] =>
    chain.map((_, i) => {
      if (!limb.hinge[i]) return 0;
      const least = -limb.restBend[i]! * straighten;
      const most = Math.min(fold, SHUT - limb.restBend[i]!);
      const share = give ? limb.give[i]! : 1;
      const turn = (s > 0 ? s * share : -s * least) + (i === last ? flex : 0);
      return turn > 0 ? most * Math.tanh(turn / most) : Math.max(least, turn);
    });
  const lengthAt = (s: number) => len(foldedFoot(limb, anglesAt(s)));

  // A hinge creased the wrong way at rest lengthens the leg before it shortens
  // it, so start from the fold where the leg is longest; past it, it only shortens.
  const shares = limb.give.filter((_, i) => limb.hinge[i]).map((g) => (give ? g : 1));
  if (!shares.length || Math.min(...shares) <= 0)
    throw new Error(`leg ${limb.id} needs a hinge, and a give above 0 on each`);
  const shut = (4 * fold) / Math.min(...shares);
  const STEP = 0.05;
  let longest = -1;
  for (let s = -1; s <= fold; s += STEP) if (lengthAt(s) > lengthAt(longest)) longest = s;
  let lo = Math.max(-1, longest - STEP);
  let hi = longest + STEP;
  for (let k = 0; k < 40; k++) {
    const a = lo + (hi - lo) / 3;
    const b = hi - (hi - lo) / 3;
    if (lengthAt(a) < lengthAt(b)) lo = a;
    else hi = b;
  }
  longest = (lo + hi) / 2;
  lo = longest;
  hi = longest;
  while (hi < shut && lengthAt(hi) > distance) hi = Math.min(shut, hi + STEP);
  lo = Math.max(longest, hi - STEP);
  for (let k = 0; k < 40; k++) {
    const mid = (lo + hi) / 2;
    if (lengthAt(mid) > distance) lo = mid;
    else hi = mid;
  }
  const applied = anglesAt(hi);

  for (let i = 1; i <= last; i++) {
    const axis = limb.hinge[i];
    if (axis && applied[i]) {
      pose.rotateWorld(chain[i]!, qAxisAngle(qRotate(pose.rotation(chain[i]!), axis), applied[i]!));
    }
  }
  pose.rotateWorld(hip, qBetween(sub(pose.pos(foot), hipAt), goal));

  // Level the paw: left alone it inherits every turn above it, and the toe
  // swings up or ploughs into the ground through the step. rotateWorld
  // pre-multiplies the world rotation, so the delta that lands on a rotation T
  // is T * inv(current).
  let level = limb.footRest;
  if (pitch) {
    if (!pitchAxis) throw new Error(`leg ${limb.id} was given a pitch with no pitchAxis`);
    level = qMul(qAxisAngle(pitchAxis, pitch), limb.footRest);
  }
  pose.rotateWorld(foot, qMul(level, qConj(pose.rotation(foot))));
  return applied;
}
