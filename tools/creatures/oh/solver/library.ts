/** The clip library (./clips/<plan>/*.json), and which spec each of a creature's clips is built from. */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { ClipSpec, Plan, RawClip, RigMap } from "./rig-map.ts";

/** The part of a rig that chooses its clips: a rig file and a built rig map both have it. */
export type Library = Partial<Pick<RigMap, "plan" | "styles" | "clips" | "extraClips">>;

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const CLIPS = path.join(HERE, "../clips");

export const plans = (): string[] =>
  fs
    .readdirSync(CLIPS, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => e.name);

function planDir(plan: string): string {
  const dir = path.join(CLIPS, plan);
  if (!fs.existsSync(dir))
    throw new Error(`no clip specs for body plan "${plan}" -- have ${plans().join(", ")}`);
  return dir;
}

export const clipNames = (plan: string): string[] =>
  fs
    .readdirSync(planDir(plan))
    .filter((f) => f.endsWith(".json"))
    .map((f) => f.replace(/\.json$/, ""));

function readRaw(name: string, plan: string): RawClip {
  const file = path.join(planDir(plan), `${name}.json`);
  if (!fs.existsSync(file))
    throw new Error(`no ${plan} clip spec "${name}" -- have ${clipNames(plan).join(", ")}`);
  return JSON.parse(fs.readFileSync(file, "utf8")) as RawClip;
}

/**
 * `{ "reverses": "<clip>" }` is that pose clip played backwards, keeping only its own `note`.
 * `{ "as": "<clip>" }` is that clip under another name: the combat contract's `move` is a gait
 * the plan already has.
 */
function reversed(source: ClipSpec, own: RawClip): ClipSpec {
  if (source.kind !== "pose" || !source.keys)
    throw new Error(`only a pose clip can be reversed, not ${own.reverses}`);
  const end = source.duration ?? source.keys[source.keys.length - 1]!.t;
  return {
    ...source,
    note: own.note,
    keys: source.keys.map((k) => ({ ...k, t: Math.round((end - k.t) * 1e6) / 1e6 })).reverse(),
  } as ClipSpec;
}

/** The body plan whose clip library this creature is animated from. */
export const planOf = (map: Library): Plan => {
  if (!map.plan)
    throw new Error(`the rig file has no plan -- set "plan" to one of ${plans().join(", ")}`);
  return map.plan;
};

/**
 * The clips this creature gets: the map's own `clips` list when it has one --
 * entries are `<name>` from its plan's library, `<plan>/<name>` borrowed from
 * another plan's, or a key of `extraClips` -- else the whole plan library.
 */
export const clipList = (map: Library): string[] =>
  map.clips?.length ? map.clips : clipNames(planOf(map));

/** The file-safe name a clip is built and played under: `wyvern/fly` builds `anim-fly.glb`. */
export const baseName = (name: string): string => name.split("/").at(-1)!;

/**
 * The library file a clip name means. `styles: { attack: "ram" }` builds the clip `attack` from the
 * library spec `attack-ram`, so a body plan carries several attacks and the game still plays one name.
 */
function libraryFile(name: string, map: Library): [file: string, plan: string] {
  const base = baseName(name);
  const style = map.styles?.[base];
  if (style)
    return style.includes("/")
      ? [`${base}-${baseName(style)}`, style.split("/")[0]!]
      : [`${base}-${style}`, planOf(map)];
  return name.includes("/") ? [base, name.split("/")[0]!] : [name, planOf(map)];
}

/**
 * A clip spec, with this creature's own tuning laid over it.
 *
 * The library is shared, and a spec's numbers are relative so they mostly carry
 * across bodies -- but only mostly. `stride` scales by wheelbase, and the snow
 * hare's is 1.9x the fox's on shorter legs, so the trot that suits a fox reaches
 * past what a hare can straighten into. Retuning the shared spec would drag
 * every other creature along with it, so the fix belongs to the animal: the rig
 * map may carry `clipTweaks: { <clip>: { <key>: value } }`, laid over the top
 * level of the spec. Shallow on purpose -- a tweak that had to reach inside a
 * pose's keyframes is a spec of its own, and goes in the map's `extraClips`.
 */
export function tunedSpec(name: string, map: RigMap): ClipSpec {
  const base = baseName(name);
  // A reversed clip reverses the creature's own tuned source, so an `extraClips` copy of the in is played back out too.
  const raw = map.extraClips?.[name] ?? readRaw(...libraryFile(name, map));
  const spec: ClipSpec = raw.reverses
    ? reversed(tunedSpec(raw.reverses, map), raw)
    : raw.as
      ? ({ ...tunedSpec(raw.as, map), note: raw.note } as ClipSpec)
      : raw;
  const tweak = map.clipTweaks?.[base] ?? {};
  // Hit times belong to the keys they were read from, so a tweak with keys of its own brings its own.
  const { hitAt, ...rest } = spec;
  return { ...(tweak.keys ? rest : spec), ...tweak };
}

/** When a clip's blows land or its shot leaves: its spec's `hitAt`, else its `hit: true` keys. */
export const hitsOf = (spec: ClipSpec): number[] =>
  spec.hitAt ?? (spec.keys ?? []).filter((k) => k.hit).map((k) => k.t);

/** The library spec a clip's motion comes from, as `<plan>/<file>`, or null when the creature has its own. */
export function clipSource(name: string, map: Library): string | null {
  const own = map.extraClips?.[name];
  const borrowed = own?.as ?? own?.reverses;
  if (own && !borrowed) return null;
  if (borrowed) return clipSource(borrowed, map);
  const [file, plan] = libraryFile(name, map);
  const raw = readRaw(file, plan);
  const from = raw.as ?? raw.reverses;
  return from ? clipSource(from, map) : `${plan}/${file}`;
}
