/**
 * Parts that are never still, whatever the clip: the tongues of a fire, which wave, a whirl of
 * smoke, which turns, a great maw, which gapes and gnashes, and a long tongue, which dangles.
 * A rig's `flicker`, `spin`, `maw` and `tongue` name the joints, and once a clip is solved
 * their motion is laid over whatever it gave them. A flame is first drawn out of the bend it was modelled
 * in, to stand straight up off the body: a wave over a hooked tongue only ever looks like a hook. All are functions of time alone and close over a
 * clip that ends in the pose it began in, so every clip can cut to the idle without a jump.
 *
 * A clip's own `slides` and `tongue` keys are laid over it here too, since they move joints nothing else does.
 */

import { type Quat, type Vec3, decompose } from "../glb.ts";
import { type Knot, flowAt } from "./curve.ts";
import type { Ending } from "./dangle.ts";
import { type Solved, namesOf } from "./gait.ts";
import { hitsOf } from "./library.ts";
import type { ClipSpec, RigMap, TonguePose } from "./rig-map.ts";
import { cross, norm, qAxisAngle, qBetween, qConj, qMul, qNorm, qRotate, sub } from "./skeleton.ts";

/** Keys a second the clip is filled out to, since a solved idle has too few to carry a flicker. */
const KEYS = 30;
/** Waves a second running up a flame, give or take a fifth from one flame to the next. */
const RATE = 2.6;
/** The quicker, smaller wave over it. */
const QUICK = { rate: 1.7, share: 0.35 };
/** How far each joint runs behind the one below it, in cycles, which is what makes the tongue snake. */
const LAG = 0.2;
/** The share of a death after which the fire dies down and the whirl runs out. */
const SPENT = 0.6;

/** Slow gapes of a maw a second, awake and asleep. */
const GAPE = { awake: 0.4, asleep: 0.25 };
/** How far past its modelled gape a maw opens before a bite, as a share of `shut`. */
const WIDE = -0.3;

/** A hanging tongue: swings a second to and fro, and how far each bone swings sideways and forward, in radians. */
const DANGLE = { rate: 0.55, side: 0.16, fore: 0.1 };

const TAU = 2 * Math.PI;
const IDENTITY: Quat = [0, 0, 0, 1];
const UP: Vec3 = [0, 1, 0];
const FORE: Vec3 = [1, 0, 0];
const SIDE: Vec3 = [0, 0, 1];
const frac = (v: number) => v - Math.floor(v);
const ease = (a: number, b: number, t: number) => {
  const u = Math.min(1, Math.max(0, (t - a) / (b - a)));
  return u * u * (3 - 2 * u);
};

/** The turn `q`, its axis seen from inside a joint. */
const qAbout = (q: Quat, inside: (v: Vec3) => Vec3): Quat => [...inside([q[0], q[1], q[2]]), q[3]];

/** The same motion with keys added evenly between the solved ones. */
function filled(solved: Solved): Solved {
  const { times, tracks, rootTranslations, scales } = solved;
  const n = times.length - 1;
  const by = Math.max(1, Math.round((times[n]! / n) * KEYS));
  if (by === 1) return solved;
  const spread = (v: readonly number[], size: number, fit: (a: number[]) => number[]) => {
    const out: number[] = [];
    for (let i = 0; i < n; i++) {
      const a = v.slice(i * size, (i + 1) * size);
      const b = v.slice((i + 1) * size, (i + 2) * size);
      const s = size === 4 && a.reduce((d, x, k) => d + x * b[k]!, 0) < 0 ? -1 : 1;
      for (let u = 0; u < by; u++)
        out.push(...fit(a.map((x, k) => x + ((s * b[k]! - x) * u) / by)));
    }
    return [...out, ...v.slice(n * size)];
  };
  return {
    ...solved,
    times: spread(times, 1, (a) => a),
    rootTranslations: spread(rootTranslations, 3, (a) => a),
    ...(scales
      ? { scales: new Map([...scales].map(([j, s]) => [j, spread(s, 3, (a) => a)])) }
      : {}),
    tracks: new Map(
      [...tracks].map(([j, q]) => [j, spread(q, 4, (a) => qNorm(a as unknown as Quat))]),
    ),
  };
}

/**
 * How far shut a maw is `t` seconds into a clip, 0 as modelled and 1 closed: a slow gape whose shut end
 * gnashes three times, thrown wide ahead of each blow and snapped shut on it.
 */
function closure(t: number, cycle: number, spec: ClipSpec): number {
  if (spec.fit?.lies) return 0.88 + 0.08 * Math.cos(TAU * cycle);
  const p = frac(cycle);
  const gnash = p > 0.3 && p < 0.75 ? 0.3 * Math.sin((3 * Math.PI * (p - 0.3)) / 0.45) ** 2 : 0;
  let c = 0.52 - 0.42 * Math.cos(TAU * p) - gnash;
  for (const hit of hitsOf(spec)) {
    const held = ease(hit - 0.5, hit - 0.2, t) * (1 - ease(hit + 0.15, hit + 0.45, t));
    c += (WIDE + (1 - WIDE) * ease(hit - 0.07, hit + 0.03, t) - c) * held;
  }
  return c;
}

/** Lays the rig's flickering flames, spinning whirl and working maw over a solved clip. */
export function stir(solved: Solved, map: RigMap, ending: Ending, spec: ClipSpec): Solved {
  if (spec.tongue && !map.tongue) throw new Error("a clip moves a tongue this rig does not have");
  if (!map.flicker?.length && !map.spin && !map.maw && !map.tongue && !spec.slides) return solved;
  const out = filled(solved);
  const { skel, times } = out;
  const { named } = namesOf(skel);
  const span = times.at(-1)!;
  /** `rate` a second, or the nearest whole number of cycles in a clip that must close. */
  const cycles = (rate: number) =>
    ending === "stay" ? rate * span : Math.max(1, Math.round(rate * span));

  const bones = (chain: readonly string[], tip: Vec3) => {
    const joints = named(chain);
    const ends = [...joints.map((j) => skel.pos(j)), tip];
    return joints.map((j, k) => ({
      j,
      along: norm(sub(ends[k + 1]!, ends[k]!)),
      /** A direction at rest, seen from inside the joint. */
      inside: (v: Vec3) => qRotate(qConj(decompose(skel.world(j)).rotation), v),
    }));
  };
  const turn = (j: number, f: (q: Quat, i: number) => Quat) => {
    const own = out.tracks.get(j);
    const rest = skel.restRotation(j);
    out.tracks.set(
      j,
      times.flatMap((_, i) => {
        const q = own ? (own.slice(i * 4, i * 4 + 4) as unknown as Quat) : rest;
        return qNorm(f(q, i));
      }),
    );
  };

  map.flicker?.forEach(({ chain, tip, sway }, n) => {
    // Steps of the golden ratio, so no two flames keep time or lean together.
    const rate = RATE * (0.8 + 0.4 * frac(n * 0.618));
    const start = (k: number) => frac(n * 0.618 + k * 0.382 + 0.1);
    const wave = (u: number, k: number, r: number, at: number) =>
      Math.sin(TAU * (cycles(r) * u - k * LAG + start(at)));
    const strength = (u: number) => {
      if (ending !== "stay" || u < SPENT) return 1;
      return Math.cos(((u - SPENT) / (1 - SPENT)) * (Math.PI / 2)) ** 2;
    };
    const list = bones(chain, tip);
    list.forEach(({ j, along, inside }, k) => {
      const upright = qBetween(along, UP);
      // What the joint turns to stand upright, less the turn it inherits.
      const inherited = k ? qConj(qBetween(list[k - 1]!.along, UP)) : IDENTITY;
      const straight = qAbout(qMul(inherited, upright), inside);
      const axes = ([FORE, SIDE] as const).map((v) => inside(qRotate(qConj(upright), v)));
      const most = (sway * (k + 1)) / list.length;
      turn(j, (q, i) => {
        const u = times[i]! / span;
        const a = [0, 1].map((x) => {
          const slow = wave(u, k, rate * (x ? 0.8 : 1), x);
          const quick = wave(u, k, rate * QUICK.rate, x + 2);
          return most * strength(u) * ((1 - QUICK.share) * slow + QUICK.share * quick);
        });
        return qMul(
          qMul(q, straight),
          qMul(qAxisAngle(axes[0]!, a[0]!), qAxisAngle(axes[1]!, a[1]!)),
        );
      });
    });
  });

  if (map.spin) {
    const { chain, tip, turns } = map.spin;
    const whole = cycles(Math.abs(turns)) * Math.sign(turns);
    if (Math.abs(whole) / (times.length - 1) > 0.25)
      throw new Error(
        `spin turns ${whole} times in ${times.length} keys, too few to show which way`,
      );
    const angle = (u: number) => {
      if (ending !== "stay" || u < SPENT) return TAU * whole * u;
      const v = (u - SPENT) / (1 - SPENT);
      return TAU * whole * (SPENT + (1 - SPENT) * (v - (v * v) / 2));
    };
    const list = bones(chain, tip);
    // Each joint turns about its own bone, less the turn it inherits, so the joints stay where the clip put them.
    const about = list.map(({ along, inside }) => inside(along));
    list.forEach(({ j }, k) =>
      turn(j, (q, i) => {
        const a = angle(times[i]! / span);
        const own = qMul(q, qAxisAngle(about[k]!, a));
        return k ? qMul(qAxisAngle(about[k - 1]!, -a), own) : own;
      }),
    );
  }

  if (map.maw) {
    const { joint, tip, shut } = map.maw;
    const [{ j, along, inside }] = bones([joint], tip) as [ReturnType<typeof bones>[number]];
    const hinge = inside(norm(cross(along, UP)));
    const whole = cycles(spec.fit?.lies ? GAPE.asleep : GAPE.awake);
    turn(j, (q, i) => {
      const u = times[i]! / span;
      const slack = ending === "stay" ? ease(SPENT, 0.9, u) : 0;
      const c = closure(times[i]!, whole * u, spec);
      return qMul(q, qAxisAngle(hinge, shut * (c + (0.2 - c) * slack)));
    });
  }

  const slides = new Map<number, number[]>();
  const slide = (j: number, f: (rest: Vec3, t: number) => Vec3) => {
    const local = skel.restLocal(j);
    const rest: Vec3 = [local[9], local[10], local[11]];
    slides.set(j, times.flatMap((t) => f(rest, t)));
  };
  const curves = (keys: readonly (readonly number[])[], k: number): Knot[] => keys.map((key) => ({ t: key[0]!, v: key[k]! }));

  if (map.tongue) {
    const { chain, tip, rest } = map.tongue;
    const still: TonguePose = { yaw: 0, swing: 0, long: 1, ...rest };
    const at = (h: keyof TonguePose, t: number) =>
      spec.tongue ? flowAt(spec.tongue.map((key) => ({ t: key.t, v: key[h] ?? still[h] })), t) : still[h];
    const whole = cycles(DANGLE.rate);
    const list = bones(chain, tip);
    /** The turn that lays bone `k` where the tongue is at key `i`, seen from the head. */
    const laid = (k: number, i: number) => {
      const t = times[i]!;
      const phase = TAU * ((whole * t) / span - 0.12 * k);
      const loose = k + 1;
      const yaw = at("yaw", t) + k * at("swing", t) + loose * DANGLE.side * Math.sin(phase);
      const pitch = at("pitch", t) + k * at("curl", t) + loose * DANGLE.fore * Math.sin(2 * phase);
      return qMul(qMul(qAxisAngle(UP, yaw), qAxisAngle(SIDE, pitch)), qBetween(list[k]!.along, FORE));
    };
    list.forEach(({ j, inside }, k) => {
      turn(j, (q, i) => {
        const own = laid(k, i);
        return qMul(q, qAbout(k ? qMul(qConj(laid(k - 1, i)), own) : own, inside));
      });
      if (k && spec.tongue) slide(j, (v, t) => v.map((x) => x * at("long", t)) as Vec3);
    });
  }

  for (const [name, keys] of Object.entries(spec.slides ?? {})) {
    const [j] = named([name]) as [number];
    const parent = skel.parent.get(j)!;
    const within = qConj(decompose(skel.world(parent)).rotation);
    const [fore, up, lat] = [1, 2, 3].map((k) => curves(keys, k)) as [Knot[], Knot[], Knot[]];
    slide(j, (v, t) => {
      const d = qRotate(within, [flowAt(fore, t), flowAt(up, t), -flowAt(lat, t)]);
      return [v[0] + d[0], v[1] + d[1], v[2] + d[2]];
    });
  }
  return slides.size ? { ...out, slides } : out;
}
