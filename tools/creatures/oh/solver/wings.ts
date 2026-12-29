/**
 * How a wing lies to hold its body up: spread straight out to the side with its membrane level, so the
 * beat pushes air down. A mesh is bound with its wings however they were modelled -- a sail facing
 * forward, a V overhead, folded along the flank -- so each wing's own skin says which way it faces.
 */

import type { Vec3 } from "../glb.ts";
import { below, readSkin, skinned, vertexAreas } from "./body-check.ts";
import { namesOf, pairsOf } from "./gait.ts";
import type { RigMap } from "./rig-map.ts";
import { add, cross, dot, loadSkeleton, norm, qAxisAngle, qBetween, qMul, qRotate, scale, sub } from "./skeleton.ts";

export interface Lie {
  /** From the root out along the wing. */
  span: Vec3;
  /** Out of the face that is uppermost in flight. */
  back: Vec3;
}

/** The direction `verts` spread least in: the smallest axis of their covariance, by power iteration on its complement. */
function thinnest(pts: readonly Vec3[], area: readonly number[], mid: Vec3): Vec3 {
  const m = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  pts.forEach((p, i) => {
    const d = sub(p, mid);
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) m[r * 3 + c]! += area[i]! * d[r]! * d[c]!;
  });
  const trace = m[0]! + m[4]! + m[8]!;
  let v: Vec3 = norm([0.31, 0.77, 0.55]);
  for (let k = 0; k < 400; k++)
    v = norm([0, 1, 2].map((r) => trace * v[r]! - m[r * 3]! * v[0] - m[r * 3 + 1]! * v[1] - m[r * 3 + 2]! * v[2]) as Vec3);
  return v;
}

/** How each wing lies in the bind pose, by wing id. */
export function liesOf(rigFile: string, map: RigMap): Map<string, Lie> {
  const skel = loadSkeleton(rigFile);
  const skin = readSkin(rigFile);
  const bind = skinned(skin, (j) => skel.world(j));
  const areas = vertexAreas(skin);
  const { forward, lateral } = map.frame;
  const up: Vec3 = [0, 1, 0];
  return new Map(
    pairsOf(map.wings, "wings", namesOf(skel).named).map((w): [string, Lie] => {
      const mine = below(skel, w.chain[0]!);
      const verts = skin.owner.flatMap((j, v) => (mine.has(j) ? [v] : []));
      if (verts.length < 3) throw new Error(`wing ${w.id} has no skin`);
      const pts = verts.map((v): Vec3 => [bind[v * 3]!, bind[v * 3 + 1]!, bind[v * 3 + 2]!]);
      const area = verts.map((v) => areas[v]!);
      const total = area.reduce((s, a) => s + a, 0);
      const mid = scale(pts.reduce((s, p, i) => add(s, scale(p, area[i]!)), [0, 0, 0] as Vec3), 1 / total);
      const thin = thinnest(pts, area, mid);
      // Raised, the back is uppermost; a sail shows it to the tail, a wing folded on the flank shows it outward.
      const shown = add(add(up, scale(lateral, 0.7 * w.side)), scale(forward, -0.5));
      const back = dot(thin, shown) < 0 ? scale(thin, -1) : thin;
      const out = sub(mid, skel.pos(w.chain[0]!));
      return [w.id, { span: norm(sub(out, scale(back, dot(out, back)))), back }];
    }),
  );
}

/** The turn about each wing's root that lays it level and straight out to the side, by wing id. */
export function flatTurns(rigFile: string, map: RigMap): Record<string, { axis: Vec3; angle: number }> {
  const up: Vec3 = [0, 1, 0];
  const sides = new Map((map.wings ?? []).map((w) => [w.id, w.side]));
  return Object.fromEntries(
    [...liesOf(rigFile, map)].map(([id, { span, back }]) => {
      const level = qBetween(back, up);
      const now = qRotate(level, span);
      const out = scale(map.frame.lateral, sides.get(id)!);
      const [x, y, z, w] = qMul(qAxisAngle(up, Math.atan2(dot(cross(now, out), up), dot(now, out))), level);
      const s = Math.hypot(x, y, z);
      return [id, { axis: s > 1e-6 ? [x / s, y / s, z / s] : up, angle: 2 * Math.atan2(s, w) }];
    }),
  );
}
