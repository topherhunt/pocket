/**
 * Whether a clip drives a limb through the body, and how deep the skin dips under the ground.
 *
 * The foot checks in gait.ts measure joints; this one skins the whole mesh and asks it. A limb is an
 * arm from the elbow down (held weapon included) or a leg from its first hinge down. In each sampled
 * frame its vertices are tested against every face that belongs to no part of that limb, by winding
 * number, which stays near 1 inside a body and near 0 outside even though the limb's own root leaves a
 * hole in the surface. A vertex already inside in the bind pose is the mesh's own doing and is skipped.
 */

import {
  type M34,
  type Vec3,
  compose,
  item,
  mul,
  narrow,
  readAccessor,
  readFloats,
  readGlb,
} from "../glb.ts";
import { type Solved, namesOf } from "./gait.ts";
import type { RigMap } from "./rig-map.ts";
import { type Skeleton, cross, jointAt, len, sub, xform } from "./skeleton.ts";

/** Frames looked at per clip. */
const SAMPLES = 16;
/** How deep a limb may press into the body, as a fraction of body height, before it counts as cutting through. */
const DEPTH = 0.02;
/** The share of the limb's vertices that must be inside, so one stray corner is not a fault. */
const SHARE = 0.06;
/** The share of its trunk's surface a body lying dead may sink under the ground: a horn or a strap under it holds nothing up. */
export const REST_SHARE = 0.05;

export interface BodyCut {
  limb: string;
  /** The joint whose skin it is deepest in. */
  into: string;
  depth: number;
  /** Fraction of the limb's vertices inside the body in the worst frame. */
  share: number;
  t: number;
}

export interface BodyReport {
  cuts: BodyCut[];
  /** The deepest any skin goes under y=0, and when. */
  under: { depth: number; t: number };
  /** The lowest skin in the last frame: negative is sunk, positive is hovering. */
  restsAt: number;
  /** Where the trunk would rest in the last frame (`restHeight`): positive is lying on air. */
  lies: number;
}

/** Every vertex but those skinned to these joints or any joint below them. */
function skinBut(skel: Skeleton, skin: Skin, names: readonly string[]): number[] {
  const byName = new Map(skel.joints.map((j): [string, number] => [skel.name(j), j]));
  const off = new Set(names.flatMap((n) => [...below(skel, found(byName.get(n), `joint ${n}`))]));
  return skin.owner.flatMap((j, v) => (off.has(j) ? [] : [v]));
}

/** What a fallen body lies on: all but its legs, arms, wings, flames and `loose` joints, which may pass under the ground. */
export const trunkOf = (skel: Skeleton, map: RigMap, skin: Skin) =>
  skinBut(skel, skin, [
    ...map.legs.map((l) => l.chain[0]!),
    ...(map.arms ?? []).map((a) => a.chain[1] ?? a.chain[0]!),
    ...(map.wings ?? []).map((w) => w.chain[0]!),
    ...(map.loose ?? []),
    ...(map.flicker ?? []).map((f) => f.chain[0]!),
    ...(map.tongue ? [map.tongue.chain[0]!] : []),
  ]);

/** Each vertex's share of the surface: a third of the area of every face it is in. */
export function vertexAreas(skin: Skin): Float64Array {
  const out = new Float64Array(skin.owner.length);
  const p = (v: number): Vec3 => [skin.rest[v * 3]!, skin.rest[v * 3 + 1]!, skin.rest[v * 3 + 2]!];
  for (let f = 0; f < skin.faces.length; f += 3) {
    const [a, b, c] = [skin.faces[f]!, skin.faces[f + 1]!, skin.faces[f + 2]!];
    const [u, w] = [sub(p(b), p(a)), sub(p(c), p(a))];
    const area = len(cross(u, w)) / 6;
    out[a]! += area;
    out[b]! += area;
    out[c]! += area;
  }
  return out;
}

/** The height under which the lowest REST_SHARE of these vertices' surface lies: where a body laid on them rests. */
export function restHeight(
  ys: (v: number) => number,
  verts: readonly number[],
  area: Float64Array,
): number {
  const order = verts.map((v) => ({ y: ys(v), a: area[v]! })).sort((m, n) => m.y - n.y);
  const total = order.reduce((s, o) => s + o.a, 0);
  let sum = 0;
  for (const o of order) {
    sum += o.a;
    if (sum >= REST_SHARE * total) return o.y;
  }
  throw new Error("restHeight: no vertices");
}

function found<T>(v: T | undefined, what: string): T {
  if (v === undefined) throw new Error(`the rig has no ${what}`);
  return v;
}

export interface Skin {
  rest: Float32Array;
  joints: ArrayLike<number>;
  weights: Float32Array;
  faces: ArrayLike<number>;
  /** Node index of each vertex's heaviest joint. */
  owner: number[];
  ibm: M34[];
  slots: number[];
}

export function readSkin(file: string): Skin {
  const { json, bin } = readGlb(file);
  const skin = item(json.skins, 0, "skin");
  const prim = item(item(json.meshes, 0, "mesh").primitives, 0, "primitive");
  const rest = readFloats(json, bin, prim.attributes.POSITION);
  const joints = readAccessor(json, bin, prim.attributes.JOINTS_0);
  const weights = readFloats(json, bin, prim.attributes.WEIGHTS_0);
  const raw = readFloats(json, bin, skin.inverseBindMatrices);
  const owner = Array.from({ length: rest.length / 3 }, (_, i) => {
    let best = 0;
    for (let k = 1; k < 4; k++) if (weights[i * 4 + k]! > weights[i * 4 + best]!) best = k;
    return item(skin.joints, joints[i * 4 + best], "skin joint");
  });
  return {
    rest,
    joints,
    weights,
    faces: readAccessor(json, bin, prim.indices),
    owner,
    ibm: skin.joints.map((_, k) => narrow(Array.from(raw.subarray(k * 16, k * 16 + 16)))),
    slots: skin.joints,
  };
}

/** Every joint's world matrix in frame `i` of a solved clip. */
export function worldsAt(solved: Solved, i: number): Map<number, M34> {
  const { skel, tracks, root, rootTranslations, scales, reaches, slides } = solved;
  const out = new Map<number, M34>();
  const visit = (j: number, parent: M34 | null) => {
    const q = tracks.get(j);
    const local = skel.restLocal(j);
    const size = scales?.get(j)?.slice(i * 3, i * 3 + 3) as Vec3 | undefined;
    if (size && !q) throw new Error(`joint ${skel.name(j)} is stretched but never posed`);
    const turned = q
      ? compose(
          [local[9], local[10], local[11]],
          [q[i * 4]!, q[i * 4 + 1]!, q[i * 4 + 2]!, q[i * 4 + 3]!],
          size ?? [1, 1, 1],
        )
      : ([...local] as M34);
    const reach = reaches?.get(j);
    if (reach !== undefined) for (const k of [9, 10, 11] as const) turned[k] *= reach;
    const slid = slides?.get(j);
    if (slid) for (const k of [0, 1, 2] as const) turned[(9 + k) as 9 | 10 | 11] = slid[i * 3 + k]!;
    if (j === root) {
      turned[9] = rootTranslations[i * 3]!;
      turned[10] = rootTranslations[i * 3 + 1]!;
      turned[11] = rootTranslations[i * 3 + 2]!;
    }
    const m = parent ? mul(parent, turned) : turned;
    out.set(j, m);
    for (const c of skel.childrenOf(j)) visit(c, m);
  };
  for (const j of skel.joints) {
    const p = skel.parent.get(j);
    if (!jointAt(skel, p)) visit(j, p === undefined ? null : skel.world(p));
  }
  return out;
}

export function skinned(skin: Skin, worlds: (joint: number) => M34): Float32Array {
  const bones = skin.slots.map((j, k) => mul(worlds(j), skin.ibm[k]!));
  const out = new Float32Array(skin.rest.length);
  for (let i = 0; i < out.length; i += 3) {
    const p: Vec3 = [skin.rest[i]!, skin.rest[i + 1]!, skin.rest[i + 2]!];
    for (let k = 0; k < 4; k++) {
      const n = (i / 3) * 4 + k;
      const w = skin.weights[n]!;
      if (!w) continue;
      const q = xform(item(bones, skin.joints[n], "bone"), p);
      for (let c = 0; c < 3; c++) out[i + c]! += w * q[c]!;
    }
  }
  return out;
}

/** The winding number of `faces` (vertex triples) about a point: the sum of their solid angles over 4 pi. */
function winding(at: Float32Array, faces: number[], x: number, y: number, z: number): number {
  let sum = 0;
  for (let f = 0; f < faces.length; f += 3) {
    const a = faces[f]! * 3;
    const b = faces[f + 1]! * 3;
    const c = faces[f + 2]! * 3;
    const ax = at[a]! - x;
    const ay = at[a + 1]! - y;
    const az = at[a + 2]! - z;
    const bx = at[b]! - x;
    const by = at[b + 1]! - y;
    const bz = at[b + 2]! - z;
    const cx = at[c]! - x;
    const cy = at[c + 1]! - y;
    const cz = at[c + 2]! - z;
    const la = Math.sqrt(ax * ax + ay * ay + az * az);
    const lb = Math.sqrt(bx * bx + by * by + bz * bz);
    const lc = Math.sqrt(cx * cx + cy * cy + cz * cz);
    const det = ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx);
    const den =
      la * lb * lc +
      (ax * bx + ay * by + az * bz) * lc +
      (bx * cx + by * cy + bz * cz) * la +
      (cx * ax + cy * ay + cz * az) * lb;
    sum += Math.atan2(det, den);
  }
  return sum / (2 * Math.PI);
}

/** Distance from a point to a triangle's nearest point (Ericson, Real-Time Collision Detection 5.1.5). */
function toTriangle(p: Vec3, a: Vec3, b: Vec3, c: Vec3): number {
  const s = (u: Vec3, v: Vec3): Vec3 => [u[0] - v[0], u[1] - v[1], u[2] - v[2]];
  const d = (u: Vec3, v: Vec3) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
  const ab = s(b, a);
  const ac = s(c, a);
  const near = (v: number, w: number) =>
    Math.hypot(...([0, 1, 2].map((k) => p[k]! - a[k]! - v * ab[k]! - w * ac[k]!) as Vec3));
  const ap = s(p, a);
  const d1 = d(ab, ap);
  const d2 = d(ac, ap);
  if (d1 <= 0 && d2 <= 0) return near(0, 0);
  const bp = s(p, b);
  const d3 = d(ab, bp);
  const d4 = d(ac, bp);
  if (d3 >= 0 && d4 <= d3) return near(1, 0);
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) return near(d1 / (d1 - d3), 0);
  const cp = s(p, c);
  const d5 = d(ab, cp);
  const d6 = d(ac, cp);
  if (d6 >= 0 && d5 <= d6) return near(0, 1);
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) return near(0, d2 / (d2 - d6));
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
    const w = (d4 - d3) / (d4 - d3 + (d5 - d6));
    return near(1 - w, w);
  }
  const k = 1 / (va + vb + vc);
  return near(vb * k, vc * k);
}

export const below = (skel: Skeleton, from: number): Set<number> => {
  const out = new Set([from]);
  for (const j of out) for (const c of skel.childrenOf(j)) out.add(c);
  return out;
};

/** The joints of every swinging weight, which finds its own way round the body and is no part of a limb. */
export function swinging(skel: Skeleton, map: RigMap): Set<number> {
  const { named } = namesOf(skel);
  return new Set((map.dangle ?? []).flatMap((d) => [...below(skel, named(d.chain)[0]!)]));
}

/** The limbs to test: the joints whose skin is the limb, and those whose skin is too near it to test against. */
function limbsOf(skel: Skeleton, map: RigMap) {
  const byName = new Map(skel.joints.map((j): [string, number] => [skel.name(j), j]));
  const joint = (n: string) => found(byName.get(n), `joint ${n}`);
  const loose = swinging(skel, map);
  const limb = (id: string, chain: string[], from: string) => ({
    id,
    skin: new Set([...below(skel, joint(from))].filter((j) => !loose.has(j))),
    own: below(skel, joint(chain[0]!)),
  });
  return [
    ...(map.arms ?? []).map((a) => limb(a.id, a.chain, a.elbow ?? a.chain[1]!)),
    ...map.legs.map((l) => limb(l.id, l.chain, l.chain[1]!)),
  ];
}

export function checkBody(file: string, solved: Solved, map: RigMap): BodyReport {
  const { skel, times } = solved;
  const skin = readSkin(file);
  const count = skin.owner.length;
  const loose = swinging(skel, map);
  const limbs = limbsOf(skel, map).map((l) => {
    const faces: number[] = [];
    for (let f = 0; f < skin.faces.length; f += 3) {
      const tri = [skin.faces[f]!, skin.faces[f + 1]!, skin.faces[f + 2]!];
      if (!tri.some((v) => l.own.has(skin.owner[v]!) || loose.has(skin.owner[v]!)))
        faces.push(...tri);
    }
    // A UV seam repeats a vertex, which would count twice.
    const seen = new Set<string>();
    const all = [];
    for (let i = 0; i < count; i++) {
      const key = `${skin.rest[i * 3]},${skin.rest[i * 3 + 1]},${skin.rest[i * 3 + 2]}`;
      if (!l.skin.has(skin.owner[i]!) || seen.has(key)) continue;
      seen.add(key);
      all.push(i);
    }
    return { ...l, faces, verts: all };
  });
  const bind = skinned(skin, (j) => skel.world(j));
  for (const l of limbs)
    l.verts = l.verts.filter(
      (i) => winding(bind, l.faces, bind[i * 3]!, bind[i * 3 + 1]!, bind[i * 3 + 2]!) < 0.4,
    );

  const worst = new Map<string, BodyCut>();
  const under = { depth: 0, t: 0 };
  let restsAt = 0;
  let lies = 0;
  const trunk = trunkOf(skel, map, skin);
  const area = vertexAreas(skin);
  const last = times.length - 1;
  for (let s = 0; s <= SAMPLES; s++) {
    const i = Math.round((s / SAMPLES) * last);
    const worlds = worldsAt(solved, i);
    const at = skinned(skin, (j) => found(worlds.get(j), `posed joint ${skel.name(j)}`));
    let low = Number.POSITIVE_INFINITY;
    for (let k = 1; k < at.length; k += 3) low = Math.min(low, at[k]!);
    if (-low > under.depth) Object.assign(under, { depth: -low, t: times[i]! });
    restsAt = low;
    if (s === SAMPLES) lies = restHeight((v) => at[v * 3 + 1]!, trunk, area);
    const p3 = (v: number): Vec3 => [at[v * 3]!, at[v * 3 + 1]!, at[v * 3 + 2]!];
    for (const l of limbs) {
      const lo = [0, 1, 2].map(() => Number.POSITIVE_INFINITY);
      const hi = [0, 1, 2].map(() => Number.NEGATIVE_INFINITY);
      for (const v of l.faces)
        for (let k = 0; k < 3; k++) {
          lo[k] = Math.min(lo[k]!, at[v * 3 + k]!);
          hi[k] = Math.max(hi[k]!, at[v * 3 + k]!);
        }
      let inside = 0;
      let deepest = { depth: 0, into: "" };
      for (const v of l.verts) {
        const p = p3(v);
        if (p.some((x, k) => x < lo[k]! || x > hi[k]!)) continue;
        if (winding(at, l.faces, ...p) < 0.5) continue;
        inside++;
        let near = { d: Number.POSITIVE_INFINITY, v: 0 };
        for (let f = 0; f < l.faces.length; f += 3) {
          const d = toTriangle(p, p3(l.faces[f]!), p3(l.faces[f + 1]!), p3(l.faces[f + 2]!));
          if (d < near.d) near = { d, v: l.faces[f]! };
        }
        if (near.d > deepest.depth)
          deepest = { depth: near.d, into: skel.name(skin.owner[near.v]!) };
      }
      const share = inside / l.verts.length;
      if (deepest.depth < DEPTH * map.height || share < SHARE) continue;
      if (deepest.depth > (worst.get(l.id)?.depth ?? 0))
        worst.set(l.id, { limb: l.id, ...deepest, share, t: times[i]! });
    }
  }
  return { cuts: [...worst.values()], under, restsAt, lies };
}
