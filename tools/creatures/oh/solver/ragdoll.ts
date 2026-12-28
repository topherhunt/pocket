/**
 * A death simulated rather than keyed: every bone that carries mesh becomes a rigid body, the
 * bodies are jointed and limited like the body they make up, muscles hold the standing pose and
 * then give out, and the whole falls under gravity onto the ground until it settles. Baked offline
 * into the same per-joint tracks as any other clip, so the game plays it like one and it comes out
 * the same on every build.
 *
 * The solver is XPBD for rigid bodies (Müller et al. 2020, "Detailed Rigid Body Simulation with
 * Extended Position Based Dynamics"): many substeps, one constraint pass each. There is no
 * self-collision, so a limb can pass through the torso; watch the sheets for it.
 */

import { decompose, invert, item, mul, narrow, readAccessor, readFloats, readGlb } from "../glb.ts";
import type { Quat, Vec3 } from "../glb.ts";
import { type Solved, armsOf, namesOf, record, rootOf } from "./gait.ts";
import { poser } from "./limb.ts";
import type { ClipSpec, RigMap } from "./rig-map.ts";
import {
  type Skeleton,
  add,
  cross,
  dot,
  jointAt,
  len,
  loadSkeleton,
  norm,
  qConj,
  qMul,
  qNorm,
  qRotate,
  scale,
  sub,
  xform,
  xformDir,
} from "./skeleton.ts";

type M3 = number[]; // row-major 3x3

interface Body {
  joint: number;
  invM: number;
  /** Inverse inertia in the rest frame, which is every body's frame: all start unrotated. */
  invI0: M3;
  com0: Vec3;
  x: Vec3;
  q: Quat;
  v: Vec3;
  w: Vec3;
  px: Vec3;
  pq: Quat;
  /** Every vertex as an offset from com0, each a ground contact; `reach` is the farthest. */
  verts: Vec3[];
  reach: number;
}

interface Joint {
  parent: Body;
  child: Body;
  r1: Vec3;
  r2: Vec3;
  /** The bone's rest direction and a reference perpendicular to it, shared by both bodies at rest. */
  d: Vec3;
  e: Vec3;
  swing: number;
  twist: number;
  /** A hinge turns only about `h`, flexing within [lo, hi] radians of rest; `flex` is the sign that bends it. */
  hinge?: { h: Vec3; flex: number; lo: number; hi: number };
}

const CONE = {
  spine: [0.15, 0.12],
  head: [0.3, 0.35],
  shoulder: [1.6, 0.9],
  wing: [1.3, 0.8],
  hand: [0.9, 0.35],
  hip: [1.3, 0.4],
  ankle: [0.5, 0.25],
  other: [0.4, 0.3],
} as const;
/** `girdle` is a four-legged hip or shoulder: it swings fore and aft but hardly sideways, so a
 *  shove tips the body over its feet instead of splaying the legs. */
const HINGE = { knee: [0, 2.5], elbow: [0, 2.4], leg: [-0.6, 2.3], girdle: [-1.1, 1.1] } as const;

/** Bones carrying fewer vertices than this ride their parent rather than being bodies of their own. */
const MIN_VERTS = 20;
const FRICTION = 0.8;
const SUBSTEPS = 20;
const SIM_FPS = 60;

const m3v = (m: M3, v: Vec3): Vec3 => [
  m[0]! * v[0] + m[1]! * v[1] + m[2]! * v[2],
  m[3]! * v[0] + m[4]! * v[1] + m[5]! * v[2],
  m[6]! * v[0] + m[7]! * v[1] + m[8]! * v[2],
];
const smooth = (u: number) => {
  const c = Math.min(1, Math.max(0, u));
  return c * c * (3 - 2 * c);
};

/** Eigenvectors (columns of `vecs`, row-major) and eigenvalues of a symmetric 3x3, by Jacobi sweeps. */
function eigen(a: M3): { vals: Vec3; vecs: M3 } {
  const m = a.slice();
  const v = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  for (let sweep = 0; sweep < 30; sweep++) {
    for (const [p, q] of [
      [0, 1],
      [0, 2],
      [1, 2],
    ] as const) {
      const apq = m[p * 3 + q]!;
      if (Math.abs(apq) < 1e-15) continue;
      const theta = (m[q * 3 + q]! - m[p * 3 + p]!) / (2 * apq);
      const t = Math.sign(theta || 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
      const c = 1 / Math.sqrt(t * t + 1);
      const s = t * c;
      for (let k = 0; k < 3; k++) {
        const mkp = m[k * 3 + p]!;
        const mkq = m[k * 3 + q]!;
        m[k * 3 + p] = c * mkp - s * mkq;
        m[k * 3 + q] = s * mkp + c * mkq;
      }
      for (let k = 0; k < 3; k++) {
        const mpk = m[p * 3 + k]!;
        const mqk = m[q * 3 + k]!;
        m[p * 3 + k] = c * mpk - s * mqk;
        m[q * 3 + k] = s * mpk + c * mqk;
      }
      for (let k = 0; k < 3; k++) {
        const vkp = v[k * 3 + p]!;
        const vkq = v[k * 3 + q]!;
        v[k * 3 + p] = c * vkp - s * vkq;
        v[k * 3 + q] = s * vkp + c * vkq;
      }
    }
  }
  return { vals: [m[0]!, m[4]!, m[8]!], vecs: v };
}

/** Every skinned vertex in its rest world position, with the joint that weighs most on it. */
function skinnedVertices(file: string, skel: Skeleton): { p: Vec3; joint: number }[] {
  const { json, bin } = readGlb(file);
  const skin = item(json.skins, 0, "skin");
  const ibm = readFloats(json, bin, skin.inverseBindMatrices);
  const bind = skin.joints.map((j, k) =>
    mul(skel.world(j), narrow(Array.from(ibm.subarray(k * 16, k * 16 + 16)))),
  );
  const out: { p: Vec3; joint: number }[] = [];
  for (const node of json.nodes) {
    if (node.skin === undefined || node.mesh === undefined) continue;
    for (const prim of item(json.meshes, node.mesh, "mesh").primitives) {
      const pos = readFloats(json, bin, prim.attributes.POSITION);
      const jnt = readAccessor(json, bin, prim.attributes.JOINTS_0);
      const wgt = readFloats(json, bin, prim.attributes.WEIGHTS_0);
      for (let i = 0; i < pos.length / 3; i++) {
        let best = 0;
        for (let k = 1; k < 4; k++) if (wgt[i * 4 + k]! > wgt[i * 4 + best]!) best = k;
        const slot = jnt[i * 4 + best]!;
        const p: Vec3 = [pos[i * 3]!, pos[i * 3 + 1]!, pos[i * 3 + 2]!];
        out.push({
          p: xform(item(bind, slot, "bind matrix"), p),
          joint: item(skin.joints, slot, "skin joint"),
        });
      }
    }
  }
  if (!out.length) throw new Error(`${file} has no skinned vertices`);
  return out;
}

/** A body from its vertices: mass and inertia of the principal-axis box round them and its joint
 *  anchors, its vertices the ground contacts. */
function makeBody(joint: number, verts: Vec3[], anchors: Vec3[], minSize: number): Body {
  const pts = [...verts, ...anchors];
  const mu = scale(
    pts.reduce((s, p) => add(s, p), [0, 0, 0] as Vec3),
    1 / pts.length,
  );
  const cov = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  for (const p of pts) {
    const d = sub(p, mu);
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) cov[r * 3 + c]! += d[r]! * d[c]!;
  }
  const { vecs } = eigen(cov);
  const axis = (k: number): Vec3 => [vecs[k]!, vecs[3 + k]!, vecs[6 + k]!];
  let com = mu;
  const size: number[] = [];
  for (let k = 0; k < 3; k++) {
    const a = axis(k);
    const proj = pts.map((p) => dot(sub(p, mu), a));
    const lo = Math.min(...proj);
    const hi = Math.max(...proj);
    com = add(com, scale(a, (lo + hi) / 2));
    size.push(Math.max(hi - lo, minSize));
  }
  const mass = size[0]! * size[1]! * size[2]!;
  const inv = [0, 1, 2].map((k) => {
    const o = [0, 1, 2].filter((i) => i !== k);
    return 12 / (mass * (size[o[0]!]! ** 2 + size[o[1]!]! ** 2));
  });
  // invI0 = A diag(inv) A^T, A's columns the principal axes.
  const invI0: M3 = [];
  for (let r = 0; r < 3; r++)
    for (let c = 0; c < 3; c++)
      invI0.push([0, 1, 2].reduce((s, k) => s + vecs[r * 3 + k]! * inv[k]! * vecs[c * 3 + k]!, 0));
  const offs = verts.map((p) => sub(p, com));
  return {
    joint,
    invM: 1 / mass,
    invI0,
    com0: com,
    x: com,
    q: [0, 0, 0, 1],
    v: [0, 0, 0],
    w: [0, 0, 0],
    px: com,
    pq: [0, 0, 0, 1],
    verts: offs,
    reach: Math.max(...offs.map(len)),
  };
}

const invI = (b: Body, v: Vec3): Vec3 => qRotate(b.q, m3v(b.invI0, qRotate(qConj(b.q), v)));
const turnBy = (b: Body, rot: Vec3) => {
  const dq = qMul([rot[0], rot[1], rot[2], 0], b.q);
  b.q = qNorm([
    b.q[0] + 0.5 * dq[0],
    b.q[1] + 0.5 * dq[1],
    b.q[2] + 0.5 * dq[2],
    b.q[3] + 0.5 * dq[3],
  ]);
};
const at = (b: Body, r: Vec3): Vec3 => add(b.x, qRotate(b.q, r));

/** Turn `child` by `fraction` of rotation vector `c` relative to `parent`, split by their inertia. */
function angular(parent: Body | null, child: Body, c: Vec3, fraction = 1) {
  const theta = len(c);
  if (theta < 1e-9) return;
  const n = scale(c, 1 / theta);
  const w1 = parent ? dot(n, invI(parent, n)) : 0;
  const w2 = dot(n, invI(child, n));
  const p = scale(n, (fraction * theta) / (w1 + w2));
  turnBy(child, invI(child, p));
  if (parent) turnBy(parent, scale(invI(parent, p), -1));
}

/** Move `child`'s point `r2` by `c`, `parent`'s point `r1` the opposite way, split by mass and inertia. */
function positional(parent: Body | null, r1: Vec3, child: Body, r2: Vec3, c: Vec3) {
  const dist = len(c);
  if (dist < 1e-12) return;
  const n = scale(c, 1 / dist);
  const R2 = qRotate(child.q, r2);
  const R1 = parent ? qRotate(parent.q, r1) : ([0, 0, 0] as Vec3);
  const gen = (b: Body, R: Vec3) => b.invM + dot(cross(R, n), invI(b, cross(R, n)));
  const w = gen(child, R2) + (parent ? gen(parent, R1) : 0);
  const p = scale(n, dist / w);
  child.x = add(child.x, scale(p, child.invM));
  turnBy(child, invI(child, cross(R2, p)));
  if (parent) {
    parent.x = sub(parent.x, scale(p, parent.invM));
    turnBy(parent, scale(invI(parent, cross(R1, p)), -1));
  }
}

const signedAngle = (a: Vec3, b: Vec3, n: Vec3) => Math.atan2(dot(cross(a, b), n), dot(a, b));
const perp = (v: Vec3, n: Vec3) => sub(v, scale(n, dot(v, n)));

function limit(j: Joint) {
  const { parent: p, child: c } = j;
  if (j.hinge) {
    const { h, flex, lo, hi } = j.hinge;
    angular(p, c, cross(qRotate(c.q, h), qRotate(p.q, h)));
    const n = qRotate(p.q, h);
    const phi = signedAngle(qRotate(p.q, j.d), qRotate(c.q, j.d), n) * flex;
    const want = Math.min(hi, Math.max(lo, phi));
    if (want !== phi) angular(p, c, scale(n, (want - phi) * flex));
    return;
  }
  const a = qRotate(p.q, j.d);
  const b = qRotate(c.q, j.d);
  const phi = Math.acos(Math.min(1, Math.max(-1, dot(a, b))));
  if (phi > j.swing) angular(p, c, scale(norm(cross(a, b)), j.swing - phi));
  const n = norm(add(qRotate(p.q, j.d), qRotate(c.q, j.d)));
  const tw = signedAngle(perp(qRotate(p.q, j.e), n), perp(qRotate(c.q, j.e), n), n);
  const want = Math.min(j.twist, Math.max(-j.twist, tw));
  if (want !== tw) angular(p, c, scale(n, want - tw));
}

/** The rotation vector taking the child's orientation back onto the parent's: rest relative pose. */
function towardRest(j: Joint): Vec3 {
  let r = qMul(j.parent.q, qConj(j.child.q));
  if (r[3] < 0) r = [-r[0], -r[1], -r[2], -r[3]];
  const s = Math.hypot(r[0], r[1], r[2]);
  if (s < 1e-12) return [0, 0, 0];
  return scale([r[0], r[1], r[2]], (2 * Math.atan2(s, r[3])) / s);
}

export function ragdollClip(
  rigFile: string,
  map: RigMap,
  spec: ClipSpec,
  from: Solved | null,
): Solved & { sunk: number } {
  const rd = spec.ragdoll;
  if (!rd)
    throw new Error('a "ragdoll" clip needs a `ragdoll` block -- see RagdollSpec in rig-map.ts');
  const skel = loadSkeleton(rigFile);
  const { byName } = namesOf(skel);
  const { forward: fwd, lateral: lat } = map.frame;
  const up: Vec3 = [0, 1, 0];
  const joint = (name: string) => {
    const j = byName.get(name);
    if (j === undefined) throw new Error(`ragdoll: no joint "${name}" in the rig`);
    return j;
  };

  // The sim takes the starting pose as its rest: every body starts unrotated, and its limits and
  // muscles are measured from there.
  const start = poser(skel);
  if (from) {
    for (const [j, q] of from.tracks) start.setLocal(j, [q[0]!, q[1]!, q[2]!, q[3]!]);
    const t = from.rootTranslations;
    const shift = sub([t[0]!, t[1]!, t[2]!], decompose(skel.restLocal(from.root)).translation);
    const above = skel.parent.get(from.root);
    start.setOffset(above === undefined ? shift : xformDir(skel.world(above), shift));
  }
  const verts = skinnedVertices(rigFile, skel).map((v) => ({
    ...v,
    p: xform(mul(start.world(v.joint), invert(skel.world(v.joint))), v.p),
  }));
  const ground = Math.min(...verts.map((v) => v.p[1]));
  const height = Math.max(...verts.map((v) => v.p[1])) - ground;

  // What each joint is, for its limits, and which joints ride their parent instead of moving.
  const kind = new Map<number, keyof typeof CONE | "knee" | "elbow" | "girdle">();
  const weld = new Set<number>();
  // A leg joint the rig names in `hinges` folds about that canonical axis, as the IK has it.
  const named = new Map<number, Vec3>();
  for (const name of map.spine) kind.set(joint(name), "spine");
  for (const name of map.head) kind.set(joint(name), "head");
  for (const leg of map.legs) {
    if (leg.hinges) {
      const chain = leg.chain.map(joint);
      kind.set(chain[0]!, "girdle");
      kind.set(chain[chain.length - 1]!, "ankle");
      for (const [name, axis] of Object.entries(leg.hinges)) named.set(joint(name), norm(axis));
      if (leg.toe) weld.add(joint(leg.toe));
      continue;
    }
    const [hip, knee, ankle] = leg.chain;
    if (!hip || !knee || !ankle)
      throw new Error(`ragdoll: leg ${leg.id} needs hip, knee and ankle joints`);
    kind.set(joint(hip), "hip");
    kind.set(joint(knee), "knee");
    kind.set(joint(ankle), "ankle");
    for (const extra of leg.chain.slice(3)) weld.add(joint(extra));
    if (leg.toe) weld.add(joint(leg.toe));
  }
  const arms = armsOf(map, skel, byName, (names) => (names ?? []).map(joint));
  if (arms.plain.length) throw new Error("ragdoll: plain (unjointed) arms have no limits yet");
  for (const arm of arms.jointed) {
    for (const j of arm.clavicle) weld.add(j);
    kind.set(arm.shoulder, "shoulder");
    kind.set(arm.elbow, "elbow");
    for (const j of arm.chain.slice(arm.chain.indexOf(arm.elbow) + 1)) kind.set(j, "hand");
  }

  for (const wing of map.wings ?? []) {
    const [root, ...rest] = wing.chain.map(joint);
    kind.set(root!, "wing");
    for (const j of rest) kind.set(j, "other");
  }

  const count = new Map<number, number>();
  for (const v of verts) count.set(v.joint, (count.get(v.joint) ?? 0) + 1);
  const owner = new Map<number, number>();
  const ownerOf = (j: number): number => {
    const known = owner.get(j);
    if (known !== undefined) return known;
    const p = skel.parent.get(j);
    const isBody = !weld.has(j) && (count.get(j) ?? 0) >= MIN_VERTS;
    if (!isBody && !jointAt(skel, p))
      throw new Error(`ragdoll: the root joint ${skel.name(j)} carries no mesh to make a body of`);
    const o = isBody ? j : ownerOf(p as number);
    owner.set(j, o);
    return o;
  };
  const groups = new Map<number, Vec3[]>();
  for (const v of verts) {
    const o = ownerOf(v.joint);
    let g = groups.get(o);
    if (!g) {
      g = [];
      groups.set(o, g);
    }
    g.push(v.p);
  }
  for (const j of skel.joints) ownerOf(j);
  // A body's box spans its joints too, not just its vertices: a small hub like a chest, whose
  // neighbours hang off anchors well outside its mesh, otherwise gets too little inertia and spins
  // wildly under their pull.
  const anchors = new Map<number, Vec3[]>();
  for (const [j] of groups) {
    const p = skel.parent.get(j);
    for (const o of jointAt(skel, p) ? [j, ownerOf(p as number)] : [j])
      anchors.set(o, [...(anchors.get(o) ?? []), start.pos(j)]);
  }
  const bodies = new Map<number, Body>();
  for (const [j, pts] of groups) bodies.set(j, makeBody(j, pts, anchors.get(j)!, height * 0.02));
  const bodyOf = (j: number): Body => {
    const b = bodies.get(ownerOf(j));
    if (!b) throw new Error(`ragdoll: no body for joint ${skel.name(j)}`);
    return b;
  };

  const joints: Joint[] = [];
  for (const [j, child] of bodies) {
    const p = skel.parent.get(j);
    if (!jointAt(skel, p)) continue;
    const parent = bodyOf(p);
    const anchor = start.pos(j);
    const kids = skel.childrenOf(j);
    const d = norm(kids.length ? sub(start.pos(kids[0]!), anchor) : sub(child.com0, anchor));
    const e = norm(Math.abs(dot(d, up)) < 0.9 ? cross(d, up) : cross(d, fwd));
    const k = kind.get(j) ?? "other";
    const base = { parent, child, r1: sub(anchor, parent.com0), r2: sub(anchor, child.com0), d, e };
    const axis = named.get(j);
    if (axis) {
      // It may straighten back out by its rest crease, as the IK lets it, but no further.
      const into = norm(sub(anchor, start.pos(p)));
      const crease = Math.max(0, signedAngle(into, d, axis));
      joints.push({
        ...base,
        swing: 0,
        twist: 0,
        hinge: { h: axis, flex: 1, lo: -Math.min(crease, 0.6), hi: HINGE.leg[1] },
      });
    } else if (k === "girdle") {
      const [lo, hi] = HINGE.girdle;
      joints.push({ ...base, swing: 0, twist: 0, hinge: { h: lat, flex: 1, lo, hi } });
    } else if (k === "knee" || k === "elbow") {
      // Flexing moves a shin's far end backward and a forearm's forward.
      const h = lat;
      const tipMoves = dot(cross(h, d), fwd);
      const crease = signedAngle(norm(sub(anchor, start.pos(p))), d, h);
      // A bird's knee, bent the other way at rest, folds on the way it is bent.
      const flex =
        k === "knee" && Math.abs(crease) > 0.35
          ? Math.sign(crease)
          : (k === "knee" ? -tipMoves : tipMoves) > 0
            ? 1
            : -1;
      const [lo, hi] = HINGE[k];
      joints.push({ ...base, swing: 0, twist: 0, hinge: { h, flex, lo, hi } });
    } else {
      const [swing, twist] = CONE[k];
      joints.push({ ...base, swing, twist });
    }
  }

  // Joints in root-out order, so each pass settles the trunk before the limbs hanging off it.
  const depth = (b: Body) => skel.ancestors(b.joint).length;
  joints.sort((a, b) => depth(a.child) - depth(b.child));

  for (const push of rd.push) {
    const b = bodyOf(joint(push.bone));
    b.v = add(
      b.v,
      scale(
        add(add(scale(fwd, push.fore ?? 0), scale(up, push.up ?? 0)), scale(lat, push.lat ?? 0)),
        height,
      ),
    );
  }

  const g = (9.81 * height) / rd.realHeight;
  const h = 1 / (SIM_FPS * SUBSTEPS);
  const fps = rd.fps ?? 30;
  const duration = rd.duration;
  const { strength, hold, fade, limp } = rd.muscle;
  const all = [...bodies.values()];

  const skeletonPose = poser(skel);
  const root = rootOf(skeletonPose);
  const restRot = new Map(skel.joints.map((j) => [j, start.rotation(j)]));
  const top = skel.parent.get(root);
  const topRot: Quat = top === undefined ? [0, 0, 0, 1] : decompose(skel.world(top)).rotation;
  const order = [...skel.joints].sort(
    (a, b) => skel.ancestors(a).length - skel.ancestors(b).length,
  );

  const times: number[] = [];
  const tracks = new Map<number, number[]>();
  const rootTranslations: number[] = [];
  const frames: Solved["frames"] = [];
  let sunk = 0;
  let still = 0;

  const capture = (t: number) => {
    const pose = poser(skel);
    const world = (j: number) => qMul(bodyOf(j).q, restRot.get(j) as Quat);
    for (const j of order) {
      const p = skel.parent.get(j);
      pose.setLocal(j, qNorm(qMul(qConj(jointAt(skel, p) ? world(p) : topRot), world(j))));
    }
    const rb = bodyOf(root);
    pose.setOffset(sub(at(rb, sub(start.pos(root), rb.com0)), skel.pos(root)));
    record(tracks, pose);
    rootTranslations.push(...pose.localTranslation(root));
    times.push(t);
    frames.push({ u: t / duration, t, bob: 0, sway: 0, feet: [] });
    for (const b of all) for (const o of b.verts) sunk = Math.max(sunk, ground - at(b, o)[1]);
  };

  capture(0);
  const steps = Math.round(duration * SIM_FPS);
  const every = SIM_FPS / fps;
  if (!Number.isInteger(every)) throw new Error(`ragdoll fps ${fps} must divide ${SIM_FPS}`);
  for (let step = 1; step <= steps; step++) {
    for (let s = 0; s < SUBSTEPS; s++) {
      const t = ((step - 1) * SUBSTEPS + s) * h;
      const tone = strength + (limp - strength) * smooth((t - hold) / fade);
      for (const b of all) {
        b.px = b.x;
        b.pq = b.q;
        b.v = add(b.v, [0, -g * h, 0]);
        b.x = add(b.x, scale(b.v, h));
        turnBy(b, scale(b.w, h));
      }
      for (const j of joints) {
        positional(j.parent, j.r1, j.child, j.r2, sub(at(j.parent, j.r1), at(j.child, j.r2)));
        limit(j);
        if (tone > 0) angular(j.parent, j.child, towardRest(j), tone);
      }
      for (const b of all) {
        if (b.x[1] - b.reach > ground) continue;
        for (const o of b.verts) {
          const depth = ground - at(b, o)[1];
          if (depth <= 0) continue;
          positional(null, [0, 0, 0], b, o, [0, depth, 0]);
          // Static friction: undo the contact's sideways travel this substep, as far as the
          // normal push allows. Past that it slides, which is dynamic friction's job.
          const was = add(b.px, qRotate(b.pq, o));
          const slip = perp(sub(at(b, o), was), up);
          const sl = len(slip);
          if (sl > 1e-12)
            positional(null, [0, 0, 0], b, o, scale(slip, -Math.min(1, (FRICTION * depth) / sl)));
        }
      }
      for (const b of all) {
        b.v = scale(sub(b.x, b.px), 1 / h);
        let dq = qMul(b.q, qConj(b.pq));
        if (dq[3] < 0) dq = [-dq[0], -dq[1], -dq[2], -dq[3]];
        b.w = scale([dq[0], dq[1], dq[2]], 2 / h);
        b.v = scale(b.v, 1 - rd.damping * h);
        b.w = scale(b.w, 1 - rd.damping * h);
      }
      // Joint damping: bleed off spin of a body relative to its parent, split by inertia. This is
      // what makes a limb fall heavy and lie still instead of swinging on like a pendulum.
      const k = Math.min(1, rd.jointDamping * h);
      for (const j of joints) {
        const rel = sub(j.child.w, j.parent.w);
        const r = len(rel);
        if (r < 1e-9) continue;
        const n = scale(rel, 1 / r);
        const w1 = dot(n, invI(j.parent, n));
        const w2 = dot(n, invI(j.child, n));
        const p = scale(n, (k * r) / (w1 + w2));
        j.child.w = sub(j.child.w, invI(j.child, p));
        j.parent.w = add(j.parent.w, invI(j.parent, p));
      }
    }
    if (step % every === 0) capture(step / SIM_FPS);
    const t = step / SIM_FPS;
    const fastest = Math.max(...all.map((b) => len(b.v) + len(b.w) * height * 0.1));
    still = t > hold + fade && fastest < height * 0.01 ? still + 1 / SIM_FPS : 0;
    if (still >= 0.2 && step % every === 0) break;
  }

  // Every joint was set on every frame, so `checkTracks`' short-track case cannot arise here.
  return {
    skel,
    map,
    frames,
    times,
    tracks,
    root,
    rootTranslations,
    legs: [],
    stride: 0,
    stepHeight: 0,
    spec: { duration: times[times.length - 1]!, duty: 1 },
    sunk,
  };
}
