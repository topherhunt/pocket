/**
 * The joint hierarchy of a rigged GLB, plus the vector and quaternion maths the
 * animation tools need.
 *
 * Everything here is read-only and rest-pose: `world(j)` is where joint `j` sits
 * before any animation. The gait solver works in this frame and hands back local
 * rotations, which is what a glTF animation channel stores.
 */

import {
  type Gltf,
  type GltfNode,
  type M34,
  type Quat,
  type Vec3,
  decompose,
  item,
  localOf,
  mul,
  readGlb,
} from "../glb.ts";

// --- vectors ----------------------------------------------------------------

export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const scale = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const len = (a: Vec3): number => Math.hypot(a[0], a[1], a[2]);
export const norm = (a: Vec3): Vec3 => {
  const l = len(a);
  if (l < 1e-12) throw new Error("cannot normalise a zero-length vector");
  return [a[0] / l, a[1] / l, a[2] / l];
};
/** Transform a point by a 3x4 (translation included). */
export const xform = (m: M34, p: Vec3): Vec3 => [
  m[0] * p[0] + m[3] * p[1] + m[6] * p[2] + m[9],
  m[1] * p[0] + m[4] * p[1] + m[7] * p[2] + m[10],
  m[2] * p[0] + m[5] * p[1] + m[8] * p[2] + m[11],
];
/** Transform a direction by a 3x4 (translation ignored). */
export const xformDir = (m: M34, v: Vec3): Vec3 => [
  m[0] * v[0] + m[3] * v[1] + m[6] * v[2],
  m[1] * v[0] + m[4] * v[1] + m[7] * v[2],
  m[2] * v[0] + m[5] * v[1] + m[8] * v[2],
];

// --- quaternions ------------------------------------------------------------
//
// glTF order throughout: [x, y, z, w].

export const qMul = (a: Quat, b: Quat): Quat => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
export const qConj = (q: Quat): Quat => [-q[0], -q[1], -q[2], q[3]];
export const qNorm = (q: Quat): Quat => {
  const l = Math.hypot(q[0], q[1], q[2], q[3]);
  return [q[0] / l, q[1] / l, q[2] / l, q[3] / l];
};
export const qAxisAngle = (axis: Vec3, angle: number): Quat => {
  const a = norm(axis);
  const s = Math.sin(angle / 2);
  return [a[0] * s, a[1] * s, a[2] * s, Math.cos(angle / 2)];
};
export const qRotate = (q: Quat, v: Vec3): Vec3 => {
  const [x, y, z, w] = q;
  const t = [
    2 * (y * v[2] - z * v[1]),
    2 * (z * v[0] - x * v[2]),
    2 * (x * v[1] - y * v[0]),
  ] as const;
  return [
    v[0] + w * t[0] + y * t[2] - z * t[1],
    v[1] + w * t[1] + z * t[0] - x * t[2],
    v[2] + w * t[2] + x * t[1] - y * t[0],
  ];
};
/** The shortest rotation taking direction `from` onto direction `to`. */
export function qBetween(from: Vec3, to: Vec3): Quat {
  const a = norm(from);
  const b = norm(to);
  const d = dot(a, b);
  if (d > 1 - 1e-9) return [0, 0, 0, 1];
  // Antiparallel: the axis is free, so pick any perpendicular one rather than
  // let the cross product collapse to zero and produce a NaN quaternion.
  if (d < -1 + 1e-9) {
    const axis = Math.abs(a[0]) < 0.9 ? cross(a, [1, 0, 0]) : cross(a, [0, 1, 0]);
    return qAxisAngle(axis, Math.PI);
  }
  const c = cross(a, b);
  return qNorm([c[0], c[1], c[2], 1 + d]);
}

// --- the skeleton ------------------------------------------------------------

export interface Skeleton {
  json: Gltf;
  nodes: GltfNode[];
  /** Skin order, which is also the order inverse bind matrices are stored in. */
  joints: number[];
  parent: Map<number, number>;
  isJoint: Set<number>;
  name(i: number): string;
  world(i: number): M34;
  pos(i: number): Vec3;
  /** Joint children only -- a mesh node parented into the rig is not a bone. */
  childrenOf(i: number): number[];
  restLocal(i: number): M34;
  /** The joint's own rest rotation, which animation channels replace. */
  restRotation(i: number): Quat;
  /** Chain from `j` up to (and excluding) the root, nearest parent first. */
  ancestors(j: number): number[];
  /** Leaf joints: joints with no joint children. */
  leaves(): number[];
}

/** Whether node `i` is a joint; `undefined` (no parent) is not. */
export const jointAt = (skel: Skeleton, i: number | undefined): i is number =>
  i !== undefined && skel.isJoint.has(i);

/**
 * Read a rigged GLB into a joint hierarchy. `world` and `restLocal` are the bind
 * pose: nothing here reads or honours an animation the file may already carry.
 */
export function loadSkeleton(file: string): Skeleton {
  const { json } = readGlb(file);
  const skin = json.skins?.[0];
  if (!skin) throw new Error(`${file} has no skin -- it is a mesh, not a rig`);

  const nodes = json.nodes;
  const node = (i: number) => item(nodes, i, "node");
  const parent = new Map<number, number>();
  nodes.forEach((n, i) => {
    for (const c of n.children ?? []) parent.set(c, i);
  });

  const joints = skin.joints.slice();
  const isJoint = new Set(joints);

  const worldCache = new Map<number, M34>();
  const world = (i: number): M34 => {
    const cached = worldCache.get(i);
    if (cached) return cached;
    const p = parent.get(i);
    const m = p === undefined ? localOf(node(i)) : mul(world(p), localOf(node(i)));
    worldCache.set(i, m);
    return m;
  };

  const childrenOf = (i: number) => (node(i).children ?? []).filter((c) => isJoint.has(c));

  return {
    json,
    nodes,
    joints,
    parent,
    isJoint,
    name: (i) => node(i).name ?? `node${i}`,
    world,
    pos: (i) => {
      const m = world(i);
      return [m[9], m[10], m[11]];
    },
    childrenOf,
    restLocal: (i) => localOf(node(i)),
    restRotation: (i) => decompose(localOf(node(i))).rotation,
    ancestors: (j) => {
      const out: number[] = [];
      for (let k = parent.get(j); k !== undefined; k = parent.get(k)) out.push(k);
      return out;
    },
    leaves: () => joints.filter((j) => childrenOf(j).length === 0),
  };
}
