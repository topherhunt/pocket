// The rig map rig-kit writes into a model's work dir, and the clip specs it names.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Vec3 } from "../glb.ts";
import type { ArmHandle } from "./arm.ts";

export type Plan = "human" | "quadruped" | "bird" | "serpent" | "spider" | "insect" | "wyvern" | "flyer" | "fish" | "floater";

const WORK = fileURLToPath(new URL("../../work", import.meta.url));

export interface LegMap {
  id: string;
  foot: string;
  /** A human leg is solved to the ankle; `toe` is the rigid child that meets the ground. */
  toe?: string;
  chain: string[];
  attach: string | null;
  give?: Record<string, number>;
  hingeAxis?: Vec3;
  hinges?: Record<string, Vec3>;
  /** The leg whose pose-clip handles and `unweighted` membership this one takes. */
  follows?: string;
  restFoot: Vec3;
  station: { fore: number; lat: number };
}

/** A mirrored FK chain (a wing, a plain forelimb); `side` is +1 on the creature's left. */
export interface PairMap {
  id: string;
  side: number;
  chain: string[];
  /** A wing's standing carriage: turns in order about body-frame axes, taking it from its spread bind to the flank. */
  fold?: { bone: string; axis: Vec3; angle: number }[];
  /** The turn at its root that lays it level for flight, see wings.ts. */
  flat?: { axis: Vec3; angle: number };
}

/** An arm; one naming `shoulder`, `elbow` and `wrist` is posed joint by joint (arm.ts). */
export interface ArmMap extends PairMap {
  shoulder?: string;
  elbow?: string;
  wrist?: string;
  twin?: string[];
  neutral?: Partial<Record<ArmHandle, number>>;
}

/** A limb that is meant to press into the body in some clips, and why: body-check.ts does not fault it there. */
export interface Touch {
  limb: string;
  clips: string[];
  why: string;
}

/** A chain of joints hung from the joint that carries it and simulated, see dangle.ts; `tip` is where its last bone ends and `radius` how far its weight reaches. */
export interface Dangle {
  chain: string[];
  tip: Vec3;
  radius: number;
  /** Parts of the body it bounces off: the line between two joints, that thick. */
  clear: { from: string; to: string; radius: number }[];
}

/** One tongue of a fire, which waves in every clip, see restless.ts; `sway` is how far its last joint swings, in radians. */
export interface Flicker {
  chain: string[];
  tip: Vec3;
  sway: number;
}

/** A whirl that turns in every clip, see restless.ts; `turns` a second, positive clockwise looking down the chain. */
export interface Spin {
  chain: string[];
  tip: Vec3;
  turns: number;
}

/** A lower jaw modelled hanging open, which works in every clip, see restless.ts; `shut` radians close it. */
export interface Maw {
  joint: string;
  tip: Vec3;
  shut: number;
}

/** How a tongue lies, seen from the head: its root bone's `pitch` up and `yaw` left, each later bone turned `curl` up and `swing` left past the one before, in radians, and its length as a multiple of the one modelled. */
export interface TonguePose {
  pitch: number;
  curl: number;
  yaw: number;
  swing: number;
  long: number;
}

/** A tongue that hangs as `rest` and dangles in every clip, but where a clip's own `tongue` keys move it, see restless.ts. */
export interface Tongue {
  chain: string[];
  tip: Vec3;
  rest: { pitch: number; curl: number };
}

export interface RigMap {
  note: string;
  plan: Plan;
  frame: { forward: Vec3; lateral: Vec3; centre: Vec3; yawDegrees: number };
  ground: number;
  height: number;
  wheelbase: number;
  spine: string[];
  head: string[];
  /** Who sits on it: seat, then up the trunk to the head. Only pose clips move them, through `rider`. */
  rider?: string[];
  tail: string[];
  legs: LegMap[];
  arms?: ArmMap[];
  wings?: PairMap[];
  /** How a wing with no `fold` stands while its `open` is 0: these handles, faded out as it opens. */
  wingRest?: Partial<Record<"spread" | "sweep" | "tuck", number>>;
  faceYaw?: number;
  /** A mesh modelled mid-flight: how far its feet hang (metres), any that hang by another height, and how much to raise its tails (radians). */
  perch?: { height: number; feet?: Record<string, number>; tail?: number };
  extraHeads?: { chain: string[]; faceYaw?: number }[];
  extraTails?: string[][];
  ripple?: string[][];
  styles?: Record<string, string>;
  clips: string[];
  clipTweaks?: Record<string, ClipSpec>;
  extraClips?: Record<string, RawClip>;
  /** Clips that play the same action, which the game picks between at random. */
  variants?: Record<string, string[]>;
  touches?: Touch[];
  /** Joints whose skin a dead body does not lie on; see body-check's `trunkOf`. */
  loose?: string[];
  dangle?: Dangle[];
  flicker?: Flicker[];
  spin?: Spin;
  maw?: Maw;
  tongue?: Tongue;
  unclaimed: string[];
}

// --- clip specs: anim/clips/<plan>/<name>.json -------------------------------

/** IK joint limits in radians, see `solveLimb`; `give: false` folds every joint by the same share. */
export interface LimbLimits {
  fold?: number;
  straighten?: number;
  hipLimit?: number;
  give?: boolean;
}

export interface LegHandles {
  fore?: number;
  lat?: number;
  lift?: number;
  pitch?: number;
  under?: number;
  ground?: number;
  carried?: number;
}
export type Handles = Partial<Record<string, number>>;
export type WingHandle = "spread" | "sweep" | "tuck" | "open";
type WingHandles = Partial<Record<WingHandle, number>>;

/** The path a legless body runs along, see trail.ts. */
export interface TrailSpec {
  points: [fore: number, up: number, lat: number][];
  /** The path comes back to the standing pose. */
  home?: boolean;
}

/** One key of a pose clip; every group and handle may be omitted, and reads zero. See pose.ts. */
/** The chains whose last joint a pose clip can stretch, and the ways it stretches, see pose.ts. */
export type Swollen = "head" | "tail";
export type SwellHandle = "all" | "long" | "tall" | "wide";

export interface PoseKey {
  t: number;
  /** With the spec's `flow`: an impact, reached at full speed and left from rest. */
  hit?: boolean;
  pose?: {
    root?: Handles;
    spine?: Handles;
    head?: Handles;
    rider?: Handles;
    tail?: Handles;
    swell?: Partial<Record<Swollen, Partial<Record<SwellHandle, number>>>>;
    trail?: { run?: number; roll?: number };
    wings?: WingHandles & { left?: WingHandles; right?: WingHandles };
    arms?: { pitch?: number; spread?: number; fold?: number; left?: Handles; right?: Handles; both?: Handles };
    legs?: Partial<Record<string, LegHandles>>;
  };
}

/** The handles a gait spec turns; gait.ts's DEFAULTS documents each and fills any a spec omits. */
export interface GaitParams {
  duration: number;
  samples: number;
  stride: number;
  stepHeight: number;
  duty: number;
  crouch: number;
  toeOff: number;
  wristFlex: number;
  hockFlex: number;
  bodyBob: number;
  bobFreq: number;
  bobPhase: number;
  bodySway: number;
  spineYaw: number;
  spineRoll: number;
  spineFlex: number;
  spineFlexPhase: number;
  spineLag: number;
  undulate: number;
  undulatePhase: number;
  stepOut: number;
  tailLag: number;
  tailSway: number;
  tailLift: number;
  tailLiftFreq: number;
  headBob: number;
  headYaw: number;
  headYawPhase: number;
  pathAmp: number;
  pathWaves: number;
  pathTravel: number;
  pathSway: number;
  wingSpread: number;
  wingSweep: number;
  wingTuck: number;
  wingBeat: number;
  wingTwist: number;
  wingFreq: number;
  wingFlat: number;
  wingTips: number;
  wingReach: number;
  wingOpen: number;
  armPitch: number;
  armSpread: number;
  armSwing: number;
  armRaise: number;
  armTwist: number;
  armElbow: number;
  elbowSwing: number;
  wristSway: number;
  spinePitch: number;
  headPitch: number;
  tailPitch: number;
  tailYaw: number;
  limits: LimbLimits;
  airborne: boolean;
  legHold: Partial<Record<string, LegHandles>>;
  legDangle: number;
  dangleFreq: number;
  rippleSwing: number;
  rippleLift: number;
  rippleFreq: number;
  rippleWaves: number;
}

/**
 * A simulated death, see ragdoll.ts. `push` velocities are in body heights per second, and
 * `damping` (whole bodies) and `jointDamping` (spin against the parent) are per second;
 * `realHeight` (metres) sets gravity's pace, so a two-metre orc falls like one.
 * Muscles hold the starting pose at `strength` (the fraction of the error closed per substep)
 * until `hold` seconds, then give out over `fade` to `limp`, the tone a dead body keeps. The sim runs to `duration` or until settled.
 */
export interface RagdollSpec {
  /** The clip whose first frame the fall starts from, so it cuts from the idle; the bind pose if absent. */
  from?: string;
  realHeight: number;
  duration: number;
  damping: number;
  jointDamping: number;
  fps?: number;
  muscle: { strength: number; hold: number; fade: number; limp: number };
  push: { bone: string; fore?: number; up?: number; lat?: number }[];
}

/** A clip spec: a gait (no `kind`), a pose (`kind: "pose"` with `keys`) or a ragdoll (`ragdoll`). */
export interface ClipSpec extends Partial<GaitParams> {
  kind?: "pose" | "ragdoll";
  ragdoll?: RagdollSpec;
  note?: string;
  phases?: Record<string, number>;
  /** false: plays once and holds its last frame. */
  loops?: boolean;
  /** false: the sink check is off, for a clip that lowers a foot on purpose. */
  floor?: boolean;
  /** A knock-back: planted feet slide by design. */
  skids?: boolean;
  keys?: PoseKey[];
  /** Seconds at which its blows land or its shot leaves, where that is not its `hit: true` keys; see `hitsOf`. */
  hitAt?: number[];
  /** The motion runs through the keys instead of stopping at each one, see pose.ts. */
  flow?: boolean;
  unweighted?: string[];
  /** Its `rider` keys move a rider where the rig names one and are skipped on a riderless body. */
  riderOptional?: boolean;
  scale?: Handles;
  bodyPath?: boolean;
  /** Joints drawn off their place: [seconds, forward, up, left] in metres as the body stands in its bind, run through as one curve. */
  slides?: Record<string, [t: number, fore: number, up: number, lat: number][]>;
  /** Moves the rig's `tongue`; a handle a key leaves out is at rest there. */
  tongue?: (Partial<TonguePose> & { t: number })[];
  /** With `bodyPath`: a root pitched up lifts the head end and leaves the body behind it at its own height. */
  rears?: boolean;
  waves?: number;
  /** A pose clip: the body leaves its standing pose along this path, its head placed by the `trail` handles. */
  trail?: TrailSpec;
  /** A pose clip: radians each `ripple` leg curls in under the belly by the clip's end, see pose.ts. */
  rippleTuck?: number;
  /**
   * Laid onto each creature's own bulk, arms and held weapon, see fit.ts; `limp` is when the arms
   * lose their strength and the trunk settles on the ground (a third and fourth time are when it
   * gathers itself again, for a body that gets back up), and `returns` keeps a clip played once ending in the pose it started from.
   * `lies` is a sleep: hips and chest lie on the ground from the first frame to the last, and with "chin" the head too, and `shut` folds its wings against its flanks.
   * `eats` is a meal: the jaw comes down to the ground where the clip has it lowest.
   */
  fit?:
    | false
    | {
        limp?: [number, number] | [number, number, number, number];
        returns?: boolean;
        lies?: "belly" | "chin";
        shut?: boolean;
        eats?: boolean;
      };
}

/** A spec as written: also `{ "reverses": "<clip>" }` or `{ "as": "<clip>" }`, see build.ts. */
export interface RawClip extends ClipSpec {
  reverses?: string;
  as?: string;
}

// --- the file ----------------------------------------------------------------

export const workDir = (id: string): string => path.join(WORK, id);
export const mapFile = (id: string): string => path.join(workDir(id), "rig-map.json");

export function readRigMap(id: string): RigMap {
  const file = mapFile(id);
  if (!fs.existsSync(file))
    throw new Error(`no rig map for "${id}" -- run: node tools/creatures/rig-kit.mjs map ${id}`);
  return JSON.parse(fs.readFileSync(file, "utf8")) as RigMap;
}
