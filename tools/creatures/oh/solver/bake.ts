/**
 * Write per-joint rotation tracks into a copy of a rig as `animations[0]`.
 *
 * The bench plays `gltf.animations[0]` and nothing else, so one clip per file is
 * the contract, matching the `anim-<name>.glb` files Tripo's retargeter writes.
 *
 * Limbs get rotation channels only, and the body's rise and fall goes on the
 * root joint as translation. That split is about retargeting, not legality: a
 * rotation transfers to a skeleton of different proportions unchanged, while a
 * translation is in the source creature's units and would put a stag's stride
 * on a fox. The root is the one joint whose translation has to survive, because
 * nothing else can lift the whole animal. A joint the clip stretches gets a scale channel too.
 */

import { type Animation, type Gltf, item, readGlb, writeGlb } from "../glb.ts";

const FLOAT = 5126;

/** Park bytes at the end of the BIN chunk, 4-byte aligned, as a new bufferView. */
function appender(json: Gltf, bin: Buffer) {
  const parts: Buffer[] = [bin];
  let at = bin.length;
  const views = json.bufferViews;
  return {
    view(bytes: Buffer): number {
      const pad = (4 - (at % 4)) % 4;
      if (pad) {
        parts.push(Buffer.alloc(pad));
        at += pad;
      }
      views.push({ buffer: 0, byteOffset: at, byteLength: bytes.length });
      parts.push(bytes);
      at += bytes.length;
      return views.length - 1;
    },
    finish(): Buffer {
      const out = Buffer.concat(parts);
      item(json.buffers, 0, "buffer").byteLength = out.length;
      return out;
    },
  };
}

const f32 = (values: readonly number[]) => Buffer.from(new Float32Array(values).buffer);

export interface BakeInput {
  /** The rig GLB the clip drives. */
  source: string;
  out: string;
  name: string;
  /** Sample times in seconds, ascending. */
  times: number[];
  /** Node index -> flat [x,y,z,w, ...], one quaternion per time. */
  tracks: Map<number, number[]>;
  /** The node that carries translation, for body rise and fall. */
  root: number;
  /** Flat [x,y,z, ...], one per time. */
  rootTranslations: number[];
  /** Node index -> flat [x,y,z, ...], one per time, for the joints a clip stretches. */
  scales?: Map<number, number[]> | undefined;
  /** Joints held off from their parents by this many times their bound distance. */
  reaches?: Map<number, number> | undefined;
  /** Node index -> flat [x,y,z, ...], one per time, for the joints drawn off their place. */
  slides?: Map<number, number[]> | undefined;
}

export function bakeClip(input: BakeInput) {
  const { source, out, name, times, tracks, root, rootTranslations, scales, reaches, slides } = input;
  const { json, bin } = readGlb(source);
  if (!times.length) throw new Error("a clip needs at least one sample time");
  for (const [node, q] of tracks) {
    if (q.length !== times.length * 4) {
      throw new Error(
        `track for node ${node} has ${q.length / 4} quaternions for ${times.length} times`,
      );
    }
  }

  const app = appender(json, bin);
  const accessors = json.accessors;

  // glTF requires min/max on an animation input accessor; three.js reads the
  // sampler's duration from it, and a missing max makes the clip zero-length.
  const timeView = app.view(f32(times));
  accessors.push({
    bufferView: timeView,
    componentType: FLOAT,
    count: times.length,
    type: "SCALAR",
    min: [times[0]!],
    max: [times[times.length - 1]!],
  });
  const timeAccessor = accessors.length - 1;

  const samplers: Animation["samplers"] = [];
  const channels: Animation["channels"] = [];
  const addChannel = (
    node: number,
    path: "rotation" | "translation" | "scale",
    values: number[],
    items: 3 | 4,
  ) => {
    accessors.push({
      bufferView: app.view(f32(values)),
      componentType: FLOAT,
      count: times.length,
      type: items === 4 ? "VEC4" : "VEC3",
    });
    samplers.push({ input: timeAccessor, output: accessors.length - 1, interpolation: "LINEAR" });
    channels.push({ sampler: samplers.length - 1, target: { node, path } });
  };

  for (const [node, q] of tracks) addChannel(node, "rotation", q, 4);
  if (rootTranslations.length !== times.length * 3) {
    throw new Error(
      `root translation has ${rootTranslations.length / 3} samples for ${times.length} times`,
    );
  }
  addChannel(root, "translation", rootTranslations, 3);
  for (const [node, s] of scales ?? []) {
    if (s.length !== times.length * 3)
      throw new Error(`node ${node} has ${s.length / 3} scales for ${times.length} times`);
    addChannel(node, "scale", s, 3);
  }

  for (const [node, k] of reaches ?? []) {
    const at = item(json.nodes, node, "node").translation;
    if (!at) throw new Error(`node ${node} has no translation to draw out`);
    addChannel(node, "translation", times.flatMap(() => at.map((v) => v * k)), 3);
  }

  for (const [node, v] of slides ?? []) {
    if (node === root || reaches?.has(node)) throw new Error(`node ${node} is already moved, so it cannot slide`);
    if (v.length !== times.length * 3)
      throw new Error(`node ${node} has ${v.length / 3} slides for ${times.length} times`);
    addChannel(node, "translation", v, 3);
  }

  json.animations = [{ name, samplers, channels }];
  writeGlb(out, json, app.finish());
  return {
    out,
    name,
    channels: channels.length,
    duration: times[times.length - 1]!,
    samples: times.length,
  };
}

/** Read back what a baked clip contains, for gates and probes. */
export function readClip(file: string) {
  const { json } = readGlb(file);
  const anim = json.animations?.[0];
  if (!anim) throw new Error(`${file} carries no animation`);
  const input = item(json.accessors, item(anim.samplers, 0, "sampler").input, "accessor");
  return {
    name: anim.name,
    channels: anim.channels.length,
    targets: anim.channels.map(
      (c) => item(json.nodes, c.target.node, "node").name ?? `node${c.target.node}`,
    ),
    paths: anim.channels.map((c) => c.target.path),
    duration: item(input.max, 0, "accessor max"),
  };
}
