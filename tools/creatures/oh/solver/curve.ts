/** The curves a pose handle follows between its keys. */

export interface Knot {
  t: number;
  v: number;
  /** An impact: reached still speeding up, as a fall is, and left from rest. */
  hit?: boolean;
}

/** Rest to rest. */
const smooth = (u: number) => u * u * (3 - 2 * u);

/** The knot that starts the segment holding time `t`, which must lie strictly inside the knots. */
function segment(knots: readonly Knot[], t: number): number {
  let i = 0;
  while (knots[i + 1]!.t < t) i++;
  return i;
}

const ends = (knots: readonly Knot[], t: number): number | null => {
  const first = knots[0]!;
  const last = knots[knots.length - 1]!;
  if (t <= first.t) return first.v;
  return t >= last.t ? last.v : null;
};

/** Comes to rest at every knot. */
export function easeAt(knots: readonly Knot[], t: number): number {
  const end = ends(knots, t);
  if (end !== null) return end;
  const i = segment(knots, t);
  const a = knots[i]!;
  const b = knots[i + 1]!;
  return a.v + (b.v - a.v) * smooth((t - a.t) / (b.t - a.t));
}

/** The speed through knot `i`: zero at the ends and at a turn, else the weighted harmonic mean of the speeds either side, which never overshoots a knot (Fritsch-Butland). */
function speedAt(knots: readonly Knot[], i: number): number {
  const was = knots[i - 1];
  const key = knots[i]!;
  const next = knots[i + 1];
  if (!was || !next) return 0;
  const h0 = key.t - was.t;
  const h1 = next.t - key.t;
  const d0 = (key.v - was.v) / h0;
  const d1 = (next.v - key.v) / h1;
  if (d0 * d1 <= 0) return 0;
  return (3 * (h0 + h1)) / ((2 * h1 + h0) / d0 + (h1 + 2 * h0) / d1);
}

/** Runs through the knots on one curve, resting only at the ends, at a turn and after a hit. */
export function flowAt(knots: readonly Knot[], t: number): number {
  const end = ends(knots, t);
  if (end !== null) return end;
  const i = segment(knots, t);
  const a = knots[i]!;
  const b = knots[i + 1]!;
  if (a.v === b.v) return a.v;
  const h = b.t - a.t;
  const slope = (b.v - a.v) / h;
  const leave = a.hit ? 0 : speedAt(knots, i);
  // Constant acceleration from `leave` covers the segment when it arrives at twice the mean speed less `leave`.
  const arrive = b.hit ? Math.max(0, 2 - leave / slope) * slope : speedAt(knots, i + 1);
  const u = (t - a.t) / h;
  return a.v + (b.v - a.v) * smooth(u) + h * u * (1 - u) * (leave * (1 - u) - arrive * u);
}
