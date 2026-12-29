/**
 * Build one animation clip for a rigged model: a JSON spec from ./clips/<plan>
 * becomes `anim-<name>.glb` in the model's work dir (packages/tools/runs/mesh/work/<id>/).
 * A gait spec places feet and solves IK (gait.ts); a pose spec interpolates
 * hand-authored keyframes (pose.ts); a ragdoll spec simulates a fall (ragdoll.ts).
 * rig-kit.ts drives this.
 */

import fs from "node:fs";
import path from "node:path";
import { bakeClip } from "./bake.ts";
import { type BodyReport, checkBody } from "./body-check.ts";
import { swingChains } from "./dangle.ts";
import { fitClip, returns } from "./fit.ts";
import { type Diagnosis, diagnose, solveClip } from "./gait.ts";
import { baseName, tunedSpec } from "./library.ts";
import { IDLE_MOTION, motionOf } from "./motion.ts";
import { poseClip } from "./pose.ts";
import { ragdollClip } from "./ragdoll.ts";
import { stir } from "./restless.ts";
import { type ClipSpec, type RigMap, readRigMap, workDir } from "./rig-map.ts";

/** The rig a clip is built against, same preference order as the Blender export. */
export function rigFile(id: string): string {
  const dir = workDir(id);
  const found = ["rig-fixed.glb", "rig.glb"]
    .map((f) => path.join(dir, f))
    .find((f) => fs.existsSync(f));
  if (!found) throw new Error(`no rig for "${id}" -- rig it first`);
  return found;
}

export function buildClip(id: string, name: string, map: RigMap = readRigMap(id)) {
  const spec = tunedSpec(name, map);
  const source = rigFile(id);
  // A gait spec places feet and solves IK; a pose spec interpolates hand-authored
  // keyframes. Sitting has no footfall cycle, so it cannot come from a gait.
  // A ragdoll measures its whole mesh against the floor, since it has no planted feet to.
  const solve = (s: ClipSpec) =>
    s.kind !== "pose"
      ? solveClip(source, map, s)
      : s.fit
        ? fitClip(source, map, s)
        : poseClip(source, map, s);
  const from = spec.ragdoll?.from;
  const ragdoll =
    spec.kind === "ragdoll"
      ? ragdollClip(source, map, spec, from ? solve(tunedSpec(from, map)) : null)
      : null;
  // Battles repeat only these two; every other clip is cut to from the idle, and played once.
  const repeats = /^(idle|move)\b/.test(baseName(name));
  const ending = repeats ? "loop" : returns(spec) ? "return" : "stay";
  const solved = stir(swingChains(ragdoll ?? solve(spec), map, ending), map, ending, spec);
  const out = path.join(workDir(id), `anim-${baseName(name)}.glb`);
  const baked = bakeClip({
    source,
    out,
    name: baseName(name),
    times: solved.times,
    tracks: solved.tracks,
    root: solved.root,
    rootTranslations: solved.rootTranslations,
    scales: solved.scales,
    reaches: solved.reaches,
    slides: solved.slides,
  });
  const stats = diagnose(solved);
  if (ragdoll) stats.penetration = ragdoll.sunk;
  const motion = baseName(name) === "idle" ? motionOf(source, solved) : null;
  return { ...baked, stats, body: checkBody(source, solved, map), motion, spec, map };
}

/** The limbs a clip drives through the body, less those the rig's `touches` allows there. */
export const bodyFaults = (name: string, body: BodyReport, map: RigMap): string[] =>
  body.cuts
    .filter((c) => !map.touches?.some((t) => t.limb === c.limb && t.clips.includes(name)))
    .map(
      (c) =>
        `CUTS ${c.limb} ${(c.depth * 1000).toFixed(0)}mm into ${c.into} at ${c.t.toFixed(2)}s (${Math.round(c.share * 100)}% of it)`,
    );

/** A body gone limp whose trunk ends this far over the ground, as a fraction of height, is lying on air. */
const LIE = 0.02;

export const restFaults = (spec: ClipSpec, body: BodyReport, map: RigMap): string[] =>
  typeof spec.fit === "object" && spec.fit.limp && body.lies > LIE * map.height
    ? [`LIES ${(body.lies * 1000).toFixed(0)}mm UP`]
    : [];

/** An idle that changes too little of the picture to read as alive in battle. */
export const stillFaults = (motion: number | null): string[] =>
  motion !== null && motion < IDLE_MOTION
    ? [`STILL ${(motion * 100).toFixed(1)}% of the picture moves, under ${IDLE_MOTION * 100}%`]
    : [];

/** The foot faults check-anim fails a rigged creature's clip on; `rig-kit clips` prints the same list. */
export function footFaults(spec: ClipSpec, stats: Diagnosis): string[] {
  const mm = (v: number) => `${(v * 1000).toFixed(1)}mm`;
  const bad: string[] = [];
  // A pose may scoot a foot on purpose (a sit draws the hind paws forward); a gait may not.
  // A `skids` pose (a knock-back) slides its planted feet by design.
  if (!spec.skids && stats.stanceSlide > (spec.kind === "pose" ? 0.015 : 0.003)) {
    bad.push(`SLIDE ${mm(stats.stanceSlide)}`);
  }
  if (stats.ikStance > 0.003) bad.push(`IK ${mm(stats.ikStance)}`);
  if (spec.floor !== false && stats.penetration > 0.002) bad.push(`SINK ${mm(stats.penetration)}`);
  if (stats.stanceFloat > 0.006) bad.push(`FLOAT ${mm(stats.stanceFloat)}`);
  if (spec.loops !== false && stats.loopGap > 1e-3)
    bad.push(`NO-LOOP ${((stats.loopGap * 180) / Math.PI).toFixed(2)}deg`);
  return bad;
}
