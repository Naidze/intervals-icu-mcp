// The 3D athlete: takes a pose (poses.ts) and builds the body around it as triangles, every frame, with no 3D
// library. Limbs are smooth tubes around the bones, muscles are patches that bulge out of them, clothes are thin
// shells. Runs in the browser (stage.js draws it) and in the tests; no DOM here.

import type { Move, Muscle, Pose, XY, XYZ } from "./poses.js";
import { GYM_R, MED_R } from "./balls.js";
import { ROLLER_R } from "./rolls.js";

type RGB = [number, number, number];
/** Colours, worked out from the page's theme (client.js). */
export type Colors = Record<
  | "skin"
  | "shirt"
  | "shorts"
  | "shoe"
  | "white"
  | "eye"
  | "hair"
  | "lip"
  | "main"
  | "help"
  | "body"
  | "muscle"
  | "prop"
  | "prop2"
  | "metal"
  | "wall"
  | "shadow",
  RGB
>;
export interface Mesh {
  p: number[];
  n: number[];
  c: number[];
  i: number[];
}
export interface Look {
  /** Plain muscles instead of the dressed athlete. */
  muscles?: boolean;
  woman?: boolean;
}

const R = Math.PI / 180;
// ---------- vectors ----------
const add = (a: XYZ, b: XYZ, k = 1): XYZ => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const dot = (a: XYZ, b: XYZ) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: XYZ, b: XYZ): XYZ => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const len = (a: XYZ) => Math.hypot(...a) || 1e-6;
const nrm = (a: XYZ): XYZ => {
  const l = len(a);
  return [a[0] / l, a[1] / l, a[2] / l];
};
const step = (a: number, b: number, t: number) => {
  const u = Math.max(0, Math.min(1, (t - a) / (b - a)));
  return u * u * (3 - 2 * u);
};

// ---------- the pose at a moment ----------
const THIGH = 42,
  SHIN = 40,
  TRUNK = 48,
  UPPER = 27,
  FORE = 25;
const mix = (a: number[], b: number[], k: number) => a.map((v, i) => v + (b[i] - v) * k);
/** The two poses around `ph` (0-1) of one round and how far between them, before easing. */
function phase(x: Move, ph: number): [Pose, Pose, number] {
  const n = x.fr.length,
    s = ph * n,
    i = Math.floor(s) % n,
    u = s - Math.floor(s);
  // A short rest at each end, except in quick hops and while walking.
  return [x.fr[i], x.fr[(i + 1) % n], (x.sec ?? 4) > 1 && !flows(x) ? Math.min(1, Math.max(0, (u - 0.1) / 0.8)) : u];
}
/** Walking goes on evenly. */
const flows = (x: Move) => x.walk && !x.step;
const soft = (u: number) => (1 - Math.cos(Math.min(1, Math.max(0, u)) * Math.PI)) / 2;
/** The same, eased. A stretch eases in, holds and eases out. */
function between(x: Move, ph: number): [Pose, Pose, number] {
  if (x.ease) return [x.fr[0], x.fr[1], soft(Math.min(ph / 0.2, (1 - ph) / 0.2))];
  const [A, B, u] = phase(x, ph);
  return [A, B, soft(u)];
}
/** How many small steps a foot takes from one pose to the next (`step: 2`). */
const SMALL = 3;
/** A foot in an even walk, `u` (0-1) of the way round from where its heel lands: [x, y] of the ankle and the foot's angle.
 * On the floor it goes back at a steady pace and rolls onto the toes; then it swings forward. */
function stride(u: number): [XY, number] {
  const FRONT = 140,
    BACK = 98,
    STAND = 0.58,
    on = u / STAND,
    s = (u - STAND) / (1 - STAND);
  if (on < 1) {
    const a = 5 + 15 * soft(on / 0.2) + 28 * soft((on - 0.55) / 0.9);
    return [[FRONT + (BACK - FRONT) * on, 164 - Math.max(0, a - 20) * 0.24], a];
  }
  // It leaves and lands at the pace of the floor.
  const m = ((BACK - FRONT) / STAND) * (1 - STAND),
    a0 = stride(STAND - 1e-6)[1],
    up = 164 - Math.max(0, a0 - 20) * 0.24;
  const x = BACK + (FRONT - BACK) * s * s * (3 - 2 * s) + m * (s * (1 - s) * (1 - s) - s * s * (1 - s));
  return [
    [x, up + (164 - up) * s - 11 * Math.sin(s * Math.PI)],
    a0 + 14 * Math.sin(Math.min(1, s / 0.6) * Math.PI) * (1 - s) + (5 - a0) * soft(s),
  ];
}
/** A foot that changes its place on the floor lifts, swings and lands instead of sliding: before the body sinks, after
 * it has come up. While walking (`walk`) only the foot that goes forward does; the other one stands, and the floor passes by. */
function stepped(x: Move, ph: number, near: boolean, foot: XYZ): XYZ {
  const [A, B, u] = phase(x, ph),
    at = (o: Pose): XYZ => (near ? o.A : o.A2) ?? [...(near ? o.f : o.f2), foot[2]];
  const a = at(A),
    b = at(B),
    d = Math.hypot(b[0] - a[0], b[2] - a[2]);
  if (d < 10 || (x.walk && b[0] < a[0])) return foot;
  let k: number, up: number;
  if (x.step === 2) {
    // small steps, one foot after the other
    const v = u * SMALL - (near ? 0 : 0.5),
      n = Math.max(0, Math.min(SMALL - 1, Math.floor(v))),
      w = Math.min(1, Math.max(0, (v - n) * 2));
    k = (n + soft(w)) / SMALL;
    up = 6 * Math.sin(w * Math.PI);
  } else {
    const down = B.h[1] - A.h[1],
      [from, to] = down > 3 ? [0, 0.6] : down < -3 ? [0.4, 1] : [0.05, 0.95],
      w = Math.min(1, Math.max(0, (u - from) / (to - from)));
    k = soft(w);
    up = (8 + d * 0.08) * Math.sin(w * Math.PI);
  }
  const v = mix(a, b, k) as XYZ;
  return [v[0], v[1] - up, v[2]];
}
/** The pose between moments that come when they come (`beat`), as in a jump: one flowing line through all of them,
 * never past them. */
function onBeat({ fr, beat }: Move, ph: number): Pose {
  const n = fr.length,
    time = (i: number) => beat![((i % n) + n) % n] + Math.floor(i / n),
    o: any = {};
  let i = n - 1;
  while (i > 0 && beat![i] > ph) i--;
  const wide = time(i + 1) - time(i),
    u = (ph - time(i)) / wide,
    from: any = fr[i];
  // How fast it goes at frame `j`: still where it turns or rests.
  const line = (at: (o: any) => number) => {
    const v = (j: number) => at(fr[((j % n) + n) % n]),
      slope = (j: number) => (v(j + 1) - v(j)) / (time(j + 1) - time(j));
    const speed = (j: number) => {
      const a = slope(j - 1),
        b = slope(j);
      return a * b > 0 ? (2 * a * b) / (a + b) : 0;
    };
    const w = u * u * (3 - 2 * u);
    return v(i) + (v(i + 1) - v(i)) * w + wide * (speed(i) * u * (1 - u) * (1 - u) - speed(i + 1) * u * u * (1 - u));
  };
  for (const q in from)
    o[q] = Array.isArray(from[q])
      ? from[q].map((_: number, d: number) => line((p) => p[q][d]))
      : line((p) => p[q] ?? 0);
  return o;
}
/** One smooth line through all the poses and back to the first. */
function flowing(fr: any[], ph: number): Pose {
  const n = fr.length,
    s = ph * n,
    i = Math.floor(s),
    u = s - i,
    o: any = {},
    [a, b, c, d] = [i - 1, i, i + 1, i + 2].map((q) => fr[((q % n) + n) % n]);
  const at = (p: number, q: number, r: number, t: number) =>
    q + (u * (r - p + u * (2 * p - 5 * q + 4 * r - t + u * (3 * (q - r) + t - p)))) / 2;
  for (const q in b)
    o[q] = Array.isArray(b[q])
      ? b[q].map((v: number, j: number) => at(a[q][j], v, c[q][j], d[q][j]))
      : at(a[q], b[q], c[q], d[q]);
  return o;
}
/** The pose at a moment of one round. */
export function poseAt(x: Move, ph: number): Pose {
  if (x.flow) return flowing(x.fr, ph);
  if (x.beat) return onBeat(x, ph);
  const [A, B, k]: any = between(x, ph),
    o: any = {};
  for (const q in A) o[q] = Array.isArray(A[q]) ? mix(A[q], B[q] || A[q], k) : A[q] + ((B[q] ?? A[q]) - A[q]) * k;
  return o;
}
// Two bones from a towards b: where the joint between them sits, and where the end really gets to.
const ik = (a: XY, b: XY, l1: number, l2: number, s: number): [XY, XY] => {
  let dx = b[0] - a[0],
    dy = b[1] - a[1],
    d = Math.hypot(dx, dy) || 0.01;
  const m = Math.max(Math.abs(l1 - l2) + 1, Math.min(d, l1 + l2 - 0.1));
  if (d !== m) {
    b = [a[0] + (dx * m) / d, a[1] + (dy * m) / d];
    dx = b[0] - a[0];
    dy = b[1] - a[1];
    d = m;
  }
  const p = (l1 * l1 - l2 * l2 + d * d) / (2 * d),
    h = Math.sqrt(Math.max(0, l1 * l1 - p * p));
  return [[a[0] + (dx * p) / d + (s * h * dy) / d, a[1] + (dy * p) / d - (s * h * dx) / d], b];
};
// The same in 3D: the joint bends towards `pole`.
const ik3 = (a: XYZ, b: XYZ, l1: number, l2: number, pole: XYZ): [XYZ, XYZ] => {
  const v = add(b, a, -1),
    d0 = len(v),
    d = Math.max(Math.abs(l1 - l2) + 1, Math.min(d0, l1 + l2 - 0.1)),
    u = nrm(v);
  const w = nrm(add(pole, u, -dot(pole, u))),
    p = (l1 * l1 - l2 * l2 + d * d) / (2 * d),
    h = Math.sqrt(Math.max(0, l1 * l1 - p * p));
  return [add(add(a, u, p), w, h), add(a, u, d)];
};
// A hand that swings round the shoulder keeps its reach: from direction a to b, by way of `via` when it's given.
const swing = (a: XYZ, b: XYZ, k: number, via?: XYZ): XYZ => {
  const l = len(a) + (len(b) - len(a)) * k;
  if (via)
    return swing(...((k < 0.5 ? [nrm(a), nrm(via), k * 2] : [nrm(via), nrm(b), k * 2 - 1]) as [XYZ, XYZ, number])).map(
      (v) => v * l,
    ) as XYZ;
  const u = nrm(a),
    w = nrm(b),
    g = Math.acos(Math.max(-1, Math.min(1, dot(u, w))));
  if (g < 0.01) return u.map((v) => v * l) as XYZ;
  return add(u.map((v) => (v * Math.sin((1 - k) * g)) / Math.sin(g)) as XYZ, w, Math.sin(k * g) / Math.sin(g)).map(
    (v) => v * l,
  ) as XYZ;
};
// Pose coordinates (y down) to the scene (y up, the floor at 0).
const V = (p: number[], z: number): XYZ => [p[0] - 120, 171.5 - p[1], z];

/** One side's joints: hip, knee, ankle, shoulder, elbow, wrist, and how the foot points. */
interface Side {
  hip: XYZ;
  knee: XYZ;
  ankle: XYZ;
  shoulder: XYZ;
  elbow: XYZ;
  wrist: XYZ;
  a: number;
}
export interface Joints {
  pose: Pose;
  neck: XYZ;
  hips: XYZ;
  /** Trunk turn in radians. */
  tw: number;
  near: Side;
  far: Side;
}
export function jointsAt(x: Move, ph: number, woman = false): Joints {
  const p = poseAt(x, ph),
    z0 = p.z || 0,
    h = p.h,
    tw = (p.tw || 0) * R;
  const neckOf = (o: Pose): XY => [o.h[0] + TRUNK * Math.sin(o.t * R), o.h[1] - TRUNK * Math.cos(o.t * R)],
    sh = neckOf(p);
  const neck = V(sh, z0),
    hips = V(h, z0),
    down = nrm(add(hips, neck, -1)),
    back = cross(down, [0, 0, 1]);
  // The shoulders turn with the trunk: the near one goes back when the chest opens to the near side.
  const shoulderOf = (n: XYZ, dn: XYZ, bk: XYZ, w: number, s: number) => {
    const z = (woman ? 13.4 : 15.6) * s;
    return add(add(add(n, [0, 0, 1], z * Math.cos(w)), bk, z * Math.sin(w)), dn, 3.4);
  };
  const side = (s: 1 | -1): Side => {
    const near = s > 0;
    let f = near ? p.f : p.f2;
    let A = near ? p.A : p.A2,
      pitch = near ? p.a : p.a2;
    if (flows(x)) [f, pitch] = stride((ph + (near ? 0 : 0.5)) % 1);
    if (x.step) {
      const v = stepped(x, ph, near, A ?? [...f, 0]);
      if (A) A = v;
      else f = [v[0], v[1]];
    }
    const K = near ? p.K : p.K2,
      W = near ? p.W : p.W2,
      Q = near ? p.Q : p.Q2;
    const hip = add(hips, [0, 0, 8 * s]);
    let knee: XYZ, ankle: XYZ, elbow: XYZ, wrist: XYZ;
    if (A) [knee, ankle] = ik3(hip, V(A, A[2]), THIGH, SHIN, K ? [K[0], -K[1], K[2]] : [1, 0, 0]);
    else {
      if (x.arcf) {
        // A straight leg swings round the hip; a foot that stands stays.
        const [a, b, k] = between(x, ph),
          g = near ? "f" : "f2";
        if (Math.hypot(a[g][0] - b[g][0], a[g][1] - b[g][1]) > 6) {
          const v = swing([a[g][0] - a.h[0], a[g][1] - a.h[1], 0], [b[g][0] - b.h[0], b[g][1] - b.h[1], 0], k);
          f = [h[0] + v[0], h[1] + v[1]];
        }
      }
      const [k2, f2] = ik(h, f, THIGH, SHIN, 1);
      knee = V(k2, z0 + (x.kz ?? 8) * s);
      ankle = V(f2, z0 + (x.fz ?? 8) * s);
    }
    const shoulder = shoulderOf(neck, down, back, tw, s);
    if (W) {
      let to = V(W, W[2]);
      if (x.hw && tw) {
        // The hand keeps its place next to the turned shoulders.
        const v = add(to, neck, -1),
          along = dot(v, down),
          f0 = dot(v, back),
          c = Math.cos(tw),
          q = Math.sin(tw);
        to = add(add(add(neck, down, along), back, f0 * c + v[2] * q), [0, 0, 1], v[2] * c - f0 * q);
      }
      if (x.arc) {
        const at0 = (o: Pose) => {
          const n = V(neckOf(o), o.z || 0),
            dn = nrm(add(V(o.h, o.z || 0), n, -1));
          return shoulderOf(n, dn, cross(dn, [0, 0, 1]), (o.tw || 0) * R, s);
        };
        const [A, B, k] = between(x, ph),
          at = (o: Pose) => add(V((near ? o.W : o.W2)!, (near ? o.W : o.W2)![2]), at0(o), -1);
        const w = (o: Pose) => (near ? o.W : o.W2)!;
        // A hand on the floor stays there.
        if (len(add(w(A), w(B), -1)) > 6)
          to = add(shoulder, swing(at(A), at(B), k, x.arc === 1 ? undefined : [x.arc[0], -x.arc[1], x.arc[2] * s]));
      }
      [elbow, wrist] = ik3(shoulder, to, UPPER, FORE, Q ? [Q[0], -Q[1], Q[2]] : [-1, -0.4, 0.3 * s]);
    } else {
      const r = near ? p.r : p.r2;
      let H =
        (near ? p.H : p.H2 || p.H) ||
        (p.hh ? [h[0] + p.hh[0], h[1] + p.hh[1]] : [sh[0] + (r as XY)[0], sh[1] + (r as XY)[1]]);
      if (x.arc) {
        // The same from the side.
        const [A, B, k] = between(x, ph),
          at = (o: Pose): XYZ => {
            const c = neckOf(o),
              g = (near ? o.H : o.H2 || o.H) || [
                c[0] + (near ? o.r : o.r2)[0 as never],
                c[1] + (near ? o.r : o.r2)[1 as never],
              ];
            return [g[0] - c[0], g[1] - c[1], 0];
          };
        const a = near ? A.H : A.H2 || A.H,
          b = near ? B.H : B.H2 || B.H;
        if (!a || !b || Math.hypot(a[0] - b[0], a[1] - b[1]) > 6) {
          const v = swing(at(A), at(B), k);
          H = [sh[0] + v[0], sh[1] + v[1]];
        }
      }
      const [e2, h2] = ik(sh, H as XY, UPPER, FORE, -1);
      elbow = V(e2, z0 + (x.ez ?? 17) * s);
      wrist = V(h2, z0 + (x.hz ?? 14) * s);
    }
    return { hip, knee, ankle, shoulder, elbow, wrist, a: pitch };
  };
  return { pose: p, neck, hips, tw, near: side(1), far: side(-1) };
}

// ---------- body shapes: rows of [position along the bone, back, front, side] ----------
type Row = [number, number, number, number];
type Bone = "torso" | "thigh" | "shin" | "up" | "fore" | "hand" | "head" | "neck" | "foot";
const MAN: Record<Bone, Row[]> = {
  torso: [
    [-0.1, 1, 1, 2],
    [-0.04, 5.4, 4.8, 10],
    [0.04, 7.8, 6.8, 14.4],
    [0.16, 9.6, 8.8, 15.4],
    [0.3, 9.8, 9.6, 14.6],
    [0.48, 8.4, 8.6, 12],
    [0.63, 7.6, 8, 10.8],
    [0.8, 8.2, 8.2, 12],
    [0.96, 8.8, 8.2, 13.2],
    [1.1, 7.4, 7, 11],
    [1.2, 1, 1, 3],
  ],
  thigh: [
    [-0.12, 2, 2, 2],
    [-0.02, 7.4, 7.4, 7.4],
    [0.12, 8.8, 8.6, 8.2],
    [0.32, 8.6, 9.2, 8],
    [0.6, 6.8, 7.6, 6.6],
    [0.84, 5.2, 6, 5.4],
    [1, 4.9, 5.7, 5.2],
    [1.1, 0.8, 0.8, 0.8],
  ],
  shin: [
    [-0.08, 1, 1, 1],
    [0.02, 4.8, 5.2, 5],
    [0.18, 6.4, 4.8, 5.6],
    [0.35, 6.6, 4.4, 5.4],
    [0.6, 4.6, 3.7, 4.2],
    [0.86, 3.1, 3, 3.2],
    [1, 3.2, 3.2, 3],
    [1.07, 0.6, 0.6, 0.6],
  ],
  up: [
    [-0.16, 1, 1, 1],
    [-0.04, 4.4, 4.4, 3.8],
    [0.14, 5, 4.9, 4.5],
    [0.4, 4.7, 4.6, 4.2],
    [0.75, 3.8, 3.9, 3.7],
    [1, 3.6, 3.5, 3.7],
    [1.1, 0.6, 0.6, 0.6],
  ],
  fore: [
    [-0.08, 0.8, 0.8, 0.8],
    [0.04, 3.6, 3.5, 3.7],
    [0.24, 4.2, 3.9, 4.2],
    [0.6, 3.2, 3, 3.5],
    [1, 2.2, 2.2, 2.8],
    [1.06, 0.6, 0.6, 0.6],
  ],
  hand: [
    [0, 1.6, 1.6, 2.2],
    [0.25, 2.4, 2.2, 3.7],
    [0.6, 2.4, 2.4, 3.9],
    [0.88, 1.7, 1.7, 3],
    [1, 0.3, 0.3, 0.3],
  ],
  head: [
    [-0.02, 0.5, 0.5, 0.5],
    [0.05, 6, 2.4, 3.4],
    [0.2, 8, 4.2, 5.4],
    [0.42, 8.2, 8.2, 6.9],
    [0.66, 8.2, 9.4, 7.4],
    [0.87, 6, 7, 5.6],
    [1, 0.3, 0.3, 0.3],
  ],
  neck: [
    [-0.1, 5.4, 4.4, 6.4],
    [0.2, 4.5, 4.2, 4.8],
    [1, 4.4, 4, 4.4],
  ],
  foot: [
    [-0.02, 0.4, 0.4, 0.4],
    [0.06, 2.8, 3.4, 2.9],
    [0.26, 3, 5, 3.3],
    [0.52, 2.9, 3.6, 3.9],
    [0.8, 2.6, 2.1, 4.2],
    [0.95, 1.8, 1.4, 3],
    [1.02, 0.2, 0.2, 0.3],
  ],
};
// The woman's body: the same bones, narrower shoulders and waist, wider hips, slimmer limbs.
const womanScale = (k: Bone, t: number): [number, number, number] =>
  ({
    torso: [0.92, 0.93, t < 0.3 ? 0.87 : t < 0.72 ? 0.84 : 1.04],
    thigh: t < 0.4 ? [1.02, 0.96, 1] : [0.94, 0.93, 0.93],
    shin: [0.93, 0.92, 0.92],
    up: [0.84, 0.84, 0.84],
    fore: [0.86, 0.86, 0.86],
    hand: [0.88, 0.88, 0.88],
    head: t < 0.35 ? [0.86, 0.95, 0.88] : [0.95, 0.96, 0.95],
    neck: [0.82, 0.82, 0.82],
    foot: [0.9, 0.92, 0.88],
  })[k] as [number, number, number];
const WOMAN = Object.fromEntries(
  (Object.keys(MAN) as Bone[]).map((k) => [
    k,
    MAN[k].map(([t, a, b, c]) => {
      const m = womanScale(k, t);
      return [t, a * m[0], b * m[1], c * m[2]];
    }),
  ]),
) as Record<Bone, Row[]>;
let SHAPE = MAN;

// A smooth curve through a row's values.
const samp = (rows: Row[], t: number, c: 1 | 2 | 3) => {
  const n = rows.length;
  if (t <= rows[0][0]) return rows[0][c];
  for (let i = 0; i < n - 1; i++) {
    const a = rows[i],
      b = rows[i + 1];
    if (t > b[0]) continue;
    const w = b[0] - a[0],
      u = (t - a[0]) / w,
      p = rows[i - 1] || a,
      q = rows[i + 2] || b,
      u2 = u * u,
      u3 = u2 * u;
    const m0 = ((b[c] - p[c]) / (b[0] - p[0] || 1)) * w,
      m1 = ((q[c] - a[c]) / (q[0] - a[0] || 1)) * w;
    return Math.max(
      0.1,
      (2 * u3 - 3 * u2 + 1) * a[c] + (u3 - 2 * u2 + u) * m0 + (-2 * u3 + 3 * u2) * b[c] + (u3 - u2) * m1,
    );
  }
  return rows[n - 1][c];
};

// Muscles: [bone, from, to, angle (0 back, 90 outside, 180 front, 270 inside), half width, bulge].
type Patch = [Bone, number, number, number, number, number];
const PATCHES: Partial<Record<Muscle, Patch[]>> = {
  quads: [
    ["thigh", 0.08, 0.9, 128, 40, 1.7],
    ["thigh", 0.02, 0.84, 178, 25, 1.7],
    ["thigh", 0.42, 0.96, 234, 34, 1.6],
  ],
  hams: [
    ["thigh", 0.1, 0.95, 38, 34, 1.7],
    ["thigh", 0.1, 0.95, 322, 34, 1.7],
  ],
  adductors: [["thigh", 0, 0.6, 274, 24, 1]],
  flexors: [["thigh", -0.08, 0.26, 186, 40, 1.9]],
  calves: [
    ["shin", 0.02, 0.5, 36, 35, 1.9],
    ["shin", 0.02, 0.56, 324, 36, 2],
    ["shin", 0.42, 0.86, 62, 26, 0.9],
    ["shin", 0.42, 0.86, 298, 26, 0.9],
  ],
  shins: [["shin", 0.06, 0.74, 146, 28, 0.9]],
  biceps: [["up", 0.24, 0.95, 180, 58, 1.6]],
  triceps: [
    ["up", 0.12, 0.62, 34, 42, 1.7],
    ["up", 0.12, 0.76, 318, 40, 1.7],
  ],
  forearms: [
    ["fore", 0.02, 0.66, 70, 46, 0.9],
    ["fore", 0.02, 0.6, 250, 52, 0.9],
  ],
  shoulders: [
    ["up", -0.12, 0.46, 90, 58, 1.9],
    ["up", -0.1, 0.4, 178, 40, 1.4],
    ["up", -0.1, 0.4, 6, 38, 1.4],
  ],
  lats: [["torso", 0.16, 0.74, 48, 34, 1.7]],
  traps: [
    ["torso", -0.02, 0.5, 14, 15, 1.3],
    ["torso", -0.05, 0.16, 40, 30, 1.5],
  ],
  lowerback: [["torso", 0.5, 0.98, 11, 10, 1.4]],
  chest: [["torso", 0.07, 0.37, 148, 31, 2.1]],
  obliques: [["torso", 0.44, 0.94, 112, 27, 1]],
  abs: [
    ["torso", 0.38, 0.51, 170.5, 9, 1.3],
    ["torso", 0.51, 0.64, 170.5, 9, 1.3],
    ["torso", 0.64, 0.77, 170.5, 9, 1.3],
    ["torso", 0.77, 1, 171, 8.5, 1.1],
  ],
};

// ---------- meshes ----------
type Fn<T> = (u: number, v: number) => T;
// A bent sheet of (nu × nv) squares; `axis` tells which side is out.
const grid = (G: Mesh, nu: number, nv: number, f: Fn<XYZ>, axis: (u: number) => XYZ, col: RGB, wrap = false) => {
  const s = G.p.length / 3,
    P: XYZ[] = [];
  for (let u = 0; u <= nu; u++) for (let v = 0; v <= nv; v++) P.push(f(u / nu, v / nv));
  const at = (u: number, v: number) =>
    P[Math.max(0, Math.min(nu, u)) * (nv + 1) + (wrap ? (v + nv) % nv : Math.max(0, Math.min(nv, v)))];
  for (let u = 0; u <= nu; u++)
    for (let v = 0; v <= nv; v++) {
      const p = at(u, v);
      let n = nrm(cross(add(at(u + 1, v), at(u - 1, v), -1), add(at(u, v + 1), at(u, v - 1), -1)));
      if (dot(n, add(p, axis(u / nu), -1)) < 0) n = [-n[0], -n[1], -n[2]];
      G.p.push(...p);
      G.n.push(...n);
      G.c.push(...col);
      if (u < nu && v < nv) {
        const q = s + u * (nv + 1) + v;
        G.i.push(q, q + 1, q + nv + 1, q + 1, q + nv + 2, q + nv + 1);
      }
    }
};
/** A bone's own axes: a start, d along it, s sideways, n back. tw turns the start end (the trunk's shoulders). */
interface Frame {
  a: XYZ;
  d: XYZ;
  s: XYZ;
  n: XYZ;
  L: number;
  tw?: number;
}
const frame = (a: XYZ, b: XYZ, tw = 0): Frame => {
  const L = len(add(b, a, -1)),
    d = nrm(add(b, a, -1));
  // Sideways is towards z, or up when the bone itself points that way (an arm held out to the side).
  const z: XYZ = Math.abs(d[2]) > 0.97 ? [0, 1, 0] : [0, 0, 1],
    s = nrm(add(z, d, -dot(d, z)));
  return { a, d, s, n: cross(d, s), L, tw };
};
const surf = (F: Frame, rows: Row[], t: number, th: number, side: number, out: number): XYZ => {
  const c = Math.cos(th),
    s = Math.sin(th),
    rb = samp(rows, t, c > 0 ? 1 : 2) + out,
    rs = samp(rows, t, 3) + out;
  let x = rb * c,
    y = rs * s * side;
  if (F.tw) {
    const k = F.tw * (1 - step(0.1, 0.95, t)),
      ck = Math.cos(k),
      sk = Math.sin(k);
    [x, y] = [x * ck + y * sk, y * ck - x * sk];
  }
  return add(add(add(F.a, F.d, F.L * t), F.n, x), F.s, y);
};
const axisOf = (F: Frame, t0: number, t1: number) => (u: number) => add(F.a, F.d, F.L * (t0 + (t1 - t0) * u));
const loft = (G: Mesh, F: Frame, k: Bone, col: RGB, nu = 12, nv = 18) => {
  const rw = SHAPE[k],
    t0 = rw[0][0],
    t1 = rw[rw.length - 1][0];
  grid(G, nu, nv, (u, v) => surf(F, rw, t0 + (t1 - t0) * u, v * 2 * Math.PI, 1, 0), axisOf(F, t0, t1), col, true);
};
const patch = (G: Mesh, F: Frame, side: number, m: Patch, col: RGB, out: (t: number) => number = () => 0, k0 = 1) => {
  const [k, t0, t1, th, w, b] = m,
    rw = SHAPE[k];
  grid(
    G,
    9,
    8,
    (u, v) => {
      const x = v * 2 - 1,
        t = t0 + (t1 - t0) * u,
        e = Math.pow(Math.sin(Math.PI * Math.min(0.985, Math.max(0.015, u))), 0.55);
      return surf(
        F,
        rw,
        t,
        (th + x * w * (0.35 + 0.65 * e)) * R,
        side,
        out(t) - 0.5 + (b * k0 + 0.5) * e * Math.pow(1 - x * x, 0.6),
      );
    },
    axisOf(F, t0, t1),
    col,
  );
};
const shell = (G: Mesh, F: Frame, k: Bone, t0: number, t1: number, out: number, col: RGB, nu = 10, nv = 20) =>
  grid(
    G,
    nu,
    nv,
    (u, v) => surf(F, SHAPE[k], t0 + (t1 - t0) * u, v * 2 * Math.PI, 1, out),
    axisOf(F, t0, t1),
    col,
    true,
  );
const ball = (G: Mesh, c: XYZ, ax: XYZ, r: XYZ, col: RGB) => {
  const F = frame(add(c, ax, -r[0]), add(c, ax, r[0]));
  grid(
    G,
    10,
    14,
    (u, v) => {
      const q = Math.PI * u,
        h = v * 2 * Math.PI;
      return add(
        add(add(c, ax, -Math.cos(q) * r[0]), F.n, Math.sin(q) * Math.cos(h) * r[1]),
        F.s,
        Math.sin(q) * Math.sin(h) * r[2],
      );
    },
    () => c,
    col,
    true,
  );
};
const cyl = (G: Mesh, a: XYZ, b: XYZ, r: number, col: RGB, nv = 28) => {
  const d = nrm(add(b, a, -1)),
    q: XYZ = Math.abs(d[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1],
    e = nrm(cross(d, q)),
    f = cross(d, e);
  const ring = (c: XYZ, v: number, k: number) =>
    add(add(c, e, Math.cos(v * 2 * Math.PI) * r * k), f, Math.sin(v * 2 * Math.PI) * r * k);
  const mid = add(a, b).map((v) => v / 2) as XYZ;
  grid(
    G,
    1,
    nv,
    (u, v) => ring(u ? b : a, v, 1),
    (u) => (u ? b : a),
    col,
    true,
  );
  for (const end of [a, b])
    grid(
      G,
      1,
      nv,
      (u, v) => ring(end, v, u || 1e-3),
      () => mid,
      col,
      true,
    );
};
const box = (G: Mesh, c: XYZ, h: XYZ, col: RGB) => {
  for (let ax = 0; ax < 3; ax++)
    for (const s of [-1, 1])
      grid(
        G,
        1,
        1,
        (u, v) => {
          const p: XYZ = [0, 0, 0];
          p[ax] = s * h[ax];
          p[(ax + 1) % 3] = (u * 2 - 1) * h[(ax + 1) % 3];
          p[(ax + 2) % 3] = (v * 2 - 1) * h[(ax + 2) % 3];
          return add(p, c);
        },
        () => c,
        col,
      );
};
// A band: thin rods through the points, closed when it goes round something.
const band = (G: Mesh, pts: XYZ[], col: RGB, closed = false) => {
  for (let i = 0; i < pts.length - (closed ? 0 : 1); i++) cyl(G, pts[i], pts[(i + 1) % pts.length], 1.1, col, 8);
};

/** The whole scene at one moment. yaw: where it's seen from (a wall between you and the athlete is left out). */
export function build(x: Move, ph: number, C: Colors, yaw = 0, { muscles = false, woman = false }: Look = {}): Mesh {
  SHAPE = woman ? WOMAN : MAN;
  const ath = !muscles,
    SK = ath ? C.skin : C.body,
    j = jointsAt(x, ph, woman),
    p = j.pose,
    G: Mesh = { p: [], n: [], c: [], i: [] };
  const tor = frame(j.neck, j.hips, j.tw);
  const col = (m: Muscle, near: boolean): RGB => {
    const on = !x.side || near || ["abs", "lowerback", "traps", "chest"].includes(m);
    return on && x.m.includes(m) ? C.main : on && x.s.includes(m) ? C.help : C.muscle;
  };
  const cloth = (k: Bone, t: number) =>
    !ath
      ? 0
      : k === "torso"
        ? 1.3
        : k === "thigh"
          ? 1.3 * (1 - step(0.5, 0.6, t))
          : k === "up" && !woman
            ? 1.3 * (1 - step(0.38, 0.47, t))
            : 0;
  const put = (k: Bone, F: Frame, side: 1 | -1) => {
    for (const m of Object.keys(PATCHES) as Muscle[])
      for (const q of PATCHES[m]!) {
        if (q[0] !== k) continue;
        const c = col(m, side > 0),
          on = c !== C.muscle;
        if (!ath || on) patch(G, F, side, q, c, (t) => cloth(k, t));
        else if (k !== "torso") patch(G, F, side, q, C.skin, undefined, 0.45);
      }
  };
  loft(G, tor, "torso", SK, 18, 28);
  for (const s of [1, -1] as const) put("torso", tor, s);

  // ---- neck and head (the head turns with the shoulders) ----
  const up: XYZ = [Math.sin(p.t * R), Math.cos(p.t * R), 0],
    hd = add(j.neck, up, 20),
    tl = p.t * 0.8 * R,
    hu: XYZ = [Math.sin(tl), Math.cos(tl), 0];
  loft(G, frame(j.neck, add(j.neck, up, 12)), "neck", SK, 5);
  const hf = frame(add(hd, hu, -10.5), add(hd, hu, 11.5));
  if (j.tw) {
    const c = Math.cos(j.tw * 0.8),
      s = Math.sin(j.tw * 0.8),
      n = hf.n;
    hf.n = add([n[0] * c, n[1] * c, n[2] * c], hf.s, s);
    hf.s = add([hf.s[0] * c, hf.s[1] * c, hf.s[2] * c], n, -s);
  }
  loft(G, hf, "head", SK, 14, 22);
  // nose
  grid(
    G,
    6,
    6,
    (u, v) =>
      surf(
        hf,
        SHAPE.head,
        0.26 + 0.24 * u,
        (v * 2 - 1) * 0.24,
        1,
        -0.4 + 2.1 * Math.sin(Math.PI * v) * Math.sin(Math.PI * u * 0.92) * (1.25 - u),
      ),
    (u) => add(hf.a, hf.d, hf.L * (0.26 + 0.24 * u)),
    SK,
  );
  if (ath) {
    ball(G, add(j.hips, tor.d, 3.2), tor.d, [7, 7, 10.5], C.shorts);
    shell(G, tor, "torso", woman ? 0.07 : -0.03, 0.97, 1.3, C.shirt, 16, 28);
    shell(G, tor, "torso", 0.9, 1.2, 1.2, C.shorts, 6, 28);
    if (woman)
      for (const s of [1, -1])
        patch(G, tor, s, ["torso", 0.13, 0.45, 150, 33, 3.6], x.m.includes("chest") ? C.main : C.shirt, () => 0.8);
    const line = (v: number) => 0.8 - (woman ? 0.6 : 0.52) * Math.pow((1 - Math.cos(v * 2 * Math.PI)) / 2, 0.75);
    grid(
      G,
      9,
      28,
      (u, v) =>
        u > 0.99
          ? add(hf.a, hf.d, hf.L * 1.035)
          : surf(
              hf,
              SHAPE.head,
              line(v) + (1.02 - line(v)) * u,
              v * 2 * Math.PI,
              1,
              0.25 + 1.25 * Math.sqrt(Math.min(1, u * 5)),
            ),
      (u) => add(hf.a, hf.d, hf.L * (0.5 + 0.5 * u)),
      C.hair,
      true,
    );
    const fw = hf.n,
      hs = woman ? 0.95 : 1;
    const H = (t: number, o: number, z: number) => add(add(add(hf.a, hf.d, hf.L * t), fw, o), hf.s, z);
    for (const s of [1, -1]) {
      ball(G, H(0.53, 7.6 * hs, 3 * s), hf.d, [0.95, 0.7, 1.35], C.white);
      ball(G, H(0.53, 8.15 * hs, 2.9 * s), hf.d, [0.75, 0.4, 0.75], C.eye);
      ball(G, H(0.625, 7.9 * hs, 3.1 * s), hf.s, [1.7, 0.42, 0.5], C.hair);
      ball(G, H(0.48, -0.6, 7.1 * hs * s), hf.d, [2.1, 1.3, 0.8], SK);
    }
    ball(G, H(0.23, 7.5 * hs, 0), hf.s, [1.9, 0.5, 0.45], C.lip);
    if (woman) {
      const b = H(0.78, -9.6, 0),
        g = nrm(add(add([0, -1, 0], fw, -0.55), hf.d, -0.25)),
        F = frame(b, add(b, g, 19));
      ball(G, b, fw, [2, 2.4, 2.4], C.shirt);
      grid(
        G,
        9,
        12,
        (u, v) => {
          const r = (1.4 + 2.6 * Math.sin(Math.PI * Math.min(1, u * 0.86 + 0.1))) * (u > 0.97 ? 0.1 : 1),
            h = v * 2 * Math.PI;
          return add(add(add(F.a, F.d, 19 * u), F.n, Math.cos(h) * r), F.s, Math.sin(h) * r);
        },
        (u) => add(F.a, F.d, 19 * u),
        C.hair,
        true,
      );
    }
  }

  // ---- legs and arms ----
  for (const s of [1, -1] as const) {
    const near = s > 0,
      o = near ? j.near : j.far;
    const th = frame(o.hip, o.knee),
      sn = frame(o.knee, o.ankle);
    loft(G, th, "thigh", SK);
    loft(G, sn, "shin", SK);
    put("thigh", th, s);
    put("shin", sn, s);
    if (ath) {
      shell(G, th, "thigh", -0.1, 0.56, 1.3, C.shorts, 9, 20);
      shell(G, sn, "shin", 0.8, 1.04, 0.45, C.white, 4, 16);
    }
    const gl = col("glutes", near);
    ball(
      G,
      add(add(add(j.hips, tor.n, 4.4), tor.d, 1.5), [0, 0, 1], 7.2 * s),
      nrm(add(tor.d, tor.n, -0.12)),
      ath ? [10.6, 8.5, 8.1] : [9.6, 7.4, 7.2],
      ath && gl === C.muscle ? C.shorts : gl,
    );
    const q = (o.a - 20) * R,
      dir: XYZ = [Math.cos(q), -Math.sin(q), 0],
      dn: XYZ = [-Math.sin(q), -Math.cos(q), 0],
      heel = add(add(o.ankle, dir, -6), dn, 3.7);
    loft(G, frame(heel, add(heel, dir, 22)), "foot", ath ? C.shoe : SK, 10, 14);
    const ua = frame(o.shoulder, o.elbow),
      fa = frame(o.elbow, o.wrist);
    loft(G, ua, "up", SK);
    loft(G, fa, "fore", SK);
    put("up", ua, s);
    if (ath)
      ball(G, add(o.shoulder, tor.d, -0.6), [0, 0, 1], woman ? [5.6, 4.9, 5] : [7.2, 6.6, 6.6], woman ? SK : C.shirt);
    if (ath && !woman) shell(G, ua, "up", -0.12, 0.43, 1.3, C.shirt, 7, 18);
    put("fore", fa, s);
    loft(G, frame(add(o.wrist, fa.d, -1), add(o.wrist, fa.d, 9)), "hand", SK, 7, 12);
  }

  // ---- lying on the side, a side plank: the whole body turned, then tipped ----
  const { roll = 0, tilt = 0 } = p;
  const [ay, lift] = x.axis || [171.5, 0],
    y0 = 171.5 - ay,
    cr = Math.cos(roll * R),
    sr = Math.sin(roll * R),
    ct = Math.cos(tilt * R),
    st = Math.sin(tilt * R);
  const spin = (v: XYZ, at: 0 | 1): XYZ => {
    const y = v[1] - at * y0,
      X = v[0] - at * j.hips[0],
      y1 = y * cr + v[2] * sr,
      z1 = v[2] * cr - y * sr;
    return [X * ct - y1 * st + at * j.hips[0], X * st + y1 * ct + at * lift, z1];
  };
  if (x.axis)
    for (let i = 0; i < G.p.length; i += 3) {
      const a = spin([G.p[i], G.p[i + 1], G.p[i + 2]], 1),
        b = spin([G.n[i], G.n[i + 1], G.n[i + 2]], 0);
      for (let k = 0; k < 3; k++) {
        G.p[i + k] = a[k];
        G.n[i + k] = b[k];
      }
    }
  const world = (v: XYZ) => (x.axis ? spin(v, 1) : v);

  // ---- what they hold or stand on ----
  const grip = (o: Side) => add(o.wrist, nrm(add(o.wrist, o.elbow, -1)), 4.5),
    g = grip(j.near),
    pr = x.prop;
  const bar = (X: number, Y: number) => {
    cyl(G, [X, Y, -58], [X, Y, 58], 1.3, C.metal, 12);
    for (const s of [1, -1]) {
      cyl(G, [X, Y, 44 * s], [X, Y, 48 * s], 17, C.prop, 36);
      cyl(G, [X, Y, 48 * s], [X, Y, 51 * s], 11, C.prop2, 30);
    }
  };
  if (pr === "bar-h" || pr === "bar-hip") bar(g[0], g[1]);
  if (pr === "bar-up") {
    // A pull-up bar on two posts, where the fists are.
    cyl(G, [-2, 187, -62], [-2, 187, 62], 1.6, C.metal, 14);
    for (const s of [1, -1]) cyl(G, [-2, 0, 62 * s], [-2, 188.6, 62 * s], 2, C.wall, 14);
  }
  if (pr === "bar-sh") {
    const b = add(add(j.neck, tor.n, 10.5), tor.d, 1);
    bar(b[0], b[1]);
  }
  if (pr === "db-h" || pr === "db-1")
    for (const o of pr === "db-1" ? [j.near] : [j.near, j.far]) {
      const c = grip(o);
      cyl(G, add(c, [-8, 0, 0]), add(c, [8, 0, 0]), 1.3, C.metal, 10);
      for (const q of [1, -1]) cyl(G, add(c, [6 * q, 0, 0]), add(c, [12 * q, 0, 0]), 5.4, C.prop);
    }
  if (pr === "db-ch") {
    const c: XYZ = [g[0] + 2, g[1], 0];
    cyl(G, add(c, [0, -9, 0]), add(c, [0, 9, 0]), 1.5, C.metal, 10);
    for (const q of [1, -1]) cyl(G, add(c, [0, 7 * q, 0]), add(c, [0, 14 * q, 0]), 7, C.prop);
  }
  // A bench across: its top at `top`, from x0 to x1.
  const bench = (x0: number, x1: number, top: number) => {
    const X = (x0 + x1) / 2 - 120,
      w = (x1 - x0) / 2;
    box(G, [X, top - 3.5, 0], [w, 3.5, 46], C.prop);
    for (const s of [1, -1]) box(G, [X, (top - 7) / 2, 36 * s], [w * 0.7, (top - 7) / 2, 2.4], C.wall);
  };
  if (pr === "bench") bench(38, 78, 37.5);
  if (pr === "bench-f" || pr === "db-1") bench(152, 192, 37.5);
  if (pr === "bar-hip") bench(28, 66, 42);
  if (pr === "box") box(G, [32, 13, 0], [24, 13, 24], C.prop);
  if (pr === "wall")
    Math.sin(yaw) > 0.12 ? box(G, [50.5, 1, 0], [2.5, 1, 46], C.wall) : box(G, [50.5, 82, 0], [2.5, 82, 46], C.wall);
  if (pr === "wall-b")
    Math.sin(yaw) < -0.12 ? box(G, [-33.5, 1, 0], [2.5, 1, 46], C.wall) : box(G, [-33.5, 82, 0], [2.5, 82, 46], C.wall);
  if (pr === "band-f") {
    const toe = (o: Side) => {
      const q = (o.a - 20) * R;
      return add(o.ankle, [Math.cos(q) * 9 - Math.sin(q) * -2, -Math.sin(q) * 9 - 3, 0]);
    };
    const a = toe(j.near),
      b = toe(j.far);
    band(G, [add(a, [0, 5, 3]), add(b, [0, 5, -3]), add(b, [0, -2, -3]), add(a, [0, -2, 3])], C.prop, true);
  }
  if (pr === "band-k") {
    // Round both thighs, just above the knees.
    const at = (o: Side) => world(add(o.knee, nrm(add(o.hip, o.knee, -1)), 6)),
      a = at(j.near),
      b = at(j.far);
    const out = nrm(add(a, b, -1)),
      along = nrm(add(world(j.near.hip), world(j.near.knee), -1)),
      w = nrm(cross(out, along)),
      pts: XYZ[] = [];
    for (const [c, s] of [
      [a, 1],
      [b, -1],
    ] as const)
      for (let k = -3; k <= 3; k++)
        pts.push(add(add(c, out, Math.cos((k / 3) * 1.57) * 8 * s), w, Math.sin((k / 3) * 1.57) * 8 * s));
    band(G, pts, C.prop, true);
  }
  // Benches, bars and machines. A plank from a to b (pose coordinates), `t` thick, `w` to each side.
  const P2 = (x: number, y: number, z = 0): XYZ => [x - 120, 171.5 - y, z];
  const slab = (a: XYZ, b: XYZ, t: number, w: number, c: RGB) => {
    const d = nrm(add(b, a, -1)),
      n: XYZ = [-d[1], d[0], 0],
      at = (u: number, v: number, q: number) => add(add(add(a, add(b, a, -1), u), n, v * t), [0, 0, 1], q * w),
      mid = at(0.5, 0, 0);
    for (const s of [1, -1]) {
      grid(
        G,
        1,
        1,
        (u, v) => at(u, s, v * 2 - 1),
        () => mid,
        c,
      );
      grid(
        G,
        1,
        1,
        (u, v) => at(u, v * 2 - 1, s),
        () => mid,
        c,
      );
      grid(
        G,
        1,
        1,
        (u, v) => at(s > 0 ? 1 : 0, u * 2 - 1, v * 2 - 1),
        () => mid,
        c,
      );
    }
  };
  const rod = (a: XYZ, b: XYZ, r = 2, c = C.wall) => cyl(G, a, b, r, c, 12);
  const legs = (xs: number[], top: number, w: number) =>
    xs.forEach((x) => [1, -1].forEach((s) => rod(P2(x, top, w * s), P2(x, 171.5, w * s), 1.8)));
  const both = add(grip(j.near), grip(j.far)).map((v) => v / 2) as XYZ;
  // The padded roller of a leg machine: behind (1) or in front of (-1) the ankles, turning round a hub at the knee that `to` joins to the seat.
  const roller = (q: 1 | -1, to: (z: number) => XYZ) => {
    const o = j.near,
      d = nrm(add(o.ankle, o.knee, -1)),
      c = add(add(o.ankle, d, -4), [d[1] * q, -d[0] * q, 0], 7.5);
    cyl(G, [c[0], c[1], -19], [c[0], c[1], 19], 4.4, C.prop, 18);
    for (const s of [1, -1]) {
      rod([o.knee[0], o.knee[1], 21 * s], [c[0], c[1], 21 * s], 1.6, C.metal);
      cyl(G, [o.knee[0], o.knee[1], 19 * s], [o.knee[0], o.knee[1], 23.5 * s], 4.4, C.wall, 18);
      rod([o.knee[0], o.knee[1], 21 * s], to(14 * s), 2);
    }
  };
  if (pr === "db-z")
    for (const o of [j.near, j.far]) {
      const c = grip(o);
      cyl(G, add(c, [0, 0, -8]), add(c, [0, 0, 8]), 1.3, C.metal, 10);
      for (const q of [1, -1]) cyl(G, add(c, [0, 0, 5 * q]), add(c, [0, 0, 11 * q]), 5.4, C.prop);
    }
  if (pr === "kb") {
    const d = nrm(add(j.near.wrist, j.near.elbow, -1)),
      dir = nrm([d[0], d[1], 0]);
    const up: XYZ = [-dir[1], dir[0], 0],
      top = add(both, dir, 1),
      low = add(both, dir, 8);
    band(G, [add(top, [0, 0, 6]), add(top, [0, 0, -6]), add(low, [0, 0, -6.5]), add(low, [0, 0, 6.5])], C.metal, true);
    ball(G, add(both, dir, 15), up, [8.5, 8.5, 8.5], C.prop);
  }
  if (pr === "bar-fr") {
    const b = add(add(j.neck, tor.n, -11.5), tor.d, 1);
    bar(b[0], b[1]);
  }
  if (pr === "bench-p") {
    bar(g[0], g[1]);
    slab(P2(52, 132.5), P2(140, 132.5), 3.5, 15, C.prop);
    legs([62, 130], 136, 12);
  }
  if (pr === "bench-c") bench(2, 36, 38);
  if (pr === "dip")
    for (const s of [1, -1]) {
      rod(P2(72, 85.5, 24 * s), P2(160, 85.5, 24 * s), 1.9, C.metal);
      for (const x of [78, 154]) rod(P2(x, 85.5, 24 * s), P2(x, 171.5, 24 * s));
    }
  if (pr === "wheel") {
    cyl(G, add(both, [0, 0, -17]), add(both, [0, 0, 17]), 1.6, C.metal, 12);
    cyl(G, add(both, [0, 0, -3.5]), add(both, [0, 0, 3.5]), 13, C.prop, 32);
  }
  if (pr === "band-p" || pr === "band-s") {
    const a = pr === "band-p" ? P2(212, 34) : P2(118, 58, -88);
    rod([a[0], 0, a[2]], [a[0], 178, a[2]], 2.6);
    for (const o of [j.near, j.far]) band(G, [grip(o), a], C.prop);
  }
  if (pr === "pull-m") {
    slab(P2(90, 136), P2(130, 136), 3.5, 15, C.prop);
    legs([96, 124], 139, 11);
    rod(P2(172, 171.5), P2(172, -34), 3.4);
    rod(P2(172, -34), P2(118, -34), 2.6);
    band(G, [both, P2(118, -33)], C.metal);
    cyl(G, [both[0], both[1], -46], [both[0], both[1], 46], 1.5, C.metal, 12);
  }
  if (pr === "row-m") {
    slab(P2(66, 142.5), P2(116, 142.5), 3.5, 15, C.prop);
    legs([74, 108], 146, 11);
    slab(P2(152, 142), P2(168, 106), 2, 22, C.wall);
    rod(P2(184, 171.5), P2(184, 70), 3.4);
    band(G, [both, P2(184, 106)], C.metal);
    for (const s of [1, -1]) rod(add(both, [0, 0, 7 * s]), add(both, [9, 0, 0]), 1.2, C.metal);
  }
  if (pr === "press-m") {
    // The seat leans back, the plate slides up its rails with the feet.
    const o = j.near.ankle,
      d = nrm(add(P2(145, 82), P2(84, 132), -1)),
      c = add([o[0], o[1], 0], d, 9.5),
      n: XYZ = [-d[1], d[0], 0];
    slab(P2(36, 98), P2(82, 145), 3.5, 17, C.prop);
    slab(P2(76, 146), P2(104, 146), 3.5, 17, C.prop);
    slab(add(c, n, -14), add(c, n, 24), 2.4, 27, C.prop2);
    for (const s of [1, -1]) {
      rod(P2(118, 104, 31 * s), P2(188, 47, 31 * s), 2, C.metal);
      rod(P2(188, 47, 31 * s), P2(188, 171.5, 31 * s));
      rod(P2(118, 104, 31 * s), P2(118, 171.5, 31 * s));
    }
  }
  if (pr === "curl-m") {
    slab(P2(78, 132.5), P2(182, 132.5), 3.5, 17, C.prop);
    legs([90, 170], 136, 13);
    roller(1, (z) => P2(90, 140, z));
  }
  if (pr === "ext-m") {
    slab(P2(80, 132.5), P2(132, 132.5), 3.5, 18, C.prop);
    slab(P2(82, 132), P2(72, 76), 3.5, 17, C.prop);
    legs([88, 124], 136, 14);
    roller(-1, (z) => P2(124, 141, z));
  }
  if (pr === "pad") {
    cyl(G, P2(52, 151, -22), P2(52, 151, 22), 4.6, C.prop, 18);
    for (const s of [1, -1]) rod(P2(52, 151, 22 * s), P2(52, 171.5, 22 * s));
  }
  if (p.o && (pr === "roller" || pr === "roller-x")) {
    const [x0, z] = [p.o[0] - 120, p.o[1]],
      l = pr === "roller" ? 22 : x.hold ? 46 : 16;
    pr === "roller"
      ? cyl(G, [x0, ROLLER_R, z - l], [x0, ROLLER_R, z + l], ROLLER_R, C.prop, 32)
      : cyl(G, [x0 - l, ROLLER_R, z], [x0 + l, ROLLER_R, z], ROLLER_R, C.prop, 32);
  }
  const by = p.b ? P2(...p.b) : p.o && pr === "gball" ? ([p.o[0] - 120, GYM_R, p.o[1]] as XYZ) : null,
    br = pr === "mball" ? MED_R : GYM_R;
  if (by && (pr === "mball" || pr?.startsWith("gball"))) ball(G, by, [0, 1, 0], [br, br, br], C.prop);
  if (pr === "gball-wall")
    Math.sin(yaw) < -0.12 ? box(G, [-33.5, 1, 0], [2.5, 1, 46], C.wall) : box(G, [-33.5, 82, 0], [2.5, 82, 46], C.wall);
  if (pr === "band-h") band(G, [grip(j.near), grip(j.far)], C.prop);
  return G;
}

/** Everything the body reaches at these moments (a whole round when none are given), to frame it: centre, length, height and depth. */
export function bounds(x: Move, at?: number[]): { at: XYZ; w: number; h: number; d: number } {
  const lo: XYZ = [1e9, 0, 1e9],
    hi: XYZ = [-1e9, 0, -1e9],
    C = {} as Colors;
  for (const k of [
    "skin",
    "shirt",
    "shorts",
    "shoe",
    "white",
    "eye",
    "hair",
    "lip",
    "main",
    "help",
    "body",
    "muscle",
    "prop",
    "prop2",
    "metal",
    "wall",
    "shadow",
  ] as const)
    C[k] = [0, 0, 0];
  const bare: Move = {
    ...x,
    prop:
      x.prop === "gball-wall" ? "gball" : x.prop?.startsWith("wall") || x.prop?.startsWith("bar") ? undefined : x.prop,
  };
  for (const ph of at || x.beat || (x.fr.length > 2 ? x.fr.map((_, i) => i / x.fr.length) : [0, 0.5])) {
    const { p } = build(bare, ph, C);
    for (let i = 0; i < p.length; i++) {
      lo[i % 3] = Math.min(lo[i % 3], p[i]);
      hi[i % 3] = Math.max(hi[i % 3], p[i]);
    }
  }
  if (x.prop === "bar-up") hi[1] += 26; // the bar
  if (x.prop === "db-h" && hi[1] > 190) hi[1] += 14; // straight arms overhead reach higher
  return {
    at: [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2],
    w: hi[0] - lo[0],
    h: hi[1] - lo[1],
    d: hi[2] - lo[2],
  };
}
