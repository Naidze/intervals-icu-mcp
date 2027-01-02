// Foam rolling: the poses of poses.ts for everything done on a roller. When the body slides by some distance over a
// roller, the roller itself goes half as far, so the spot it presses moves along the muscle. `o` in a pose is where
// the roller's middle is (x, and z to you); the realistic athlete is laid exactly on it by real/roller.js.
import type { Move, Pose, XY, XYZ } from "./poses.js";

/** Half its thickness: a normal 15 cm roller. */
export const ROLLER_R = 7.5;
const RAD = Math.PI / 180,
  THIGH = 42,
  SHIN = 40,
  TRUNK = 48,
  UPPER = 27,
  FORE = 25;
type Make = (h: XY, t: number, f: XY, f2: XY, r: XY | 0, o?: Partial<Pose>) => Pose;
type Crossed = (h: XY, t: number) => Partial<Pose>;

/** Two moments: the body `d` forward of the middle and `d` back. */
const slide = (d: number, f: (q: number) => Pose): Pose[] => [f(d), f(-d)];
const knee = (h: XY, f: XY): XY => {
  const x = f[0] - h[0],
    y = f[1] - h[1],
    d = Math.hypot(x, y),
    p = (THIGH ** 2 - SHIN ** 2 + d * d) / (2 * d),
    q = Math.sqrt(Math.max(0, THIGH ** 2 - p * p));
  return [h[0] + (x * p + q * y) / d, h[1] + (y * p - q * x) / d];
};
/** Face down on the forearms: how far the trunk leans for the shoulders to sit an upper arm away from the elbows on the floor. */
const lean = (h: XY, elbow: number) => {
  let best = 90,
    off = 1e9;
  for (let t = 60; t <= 96; t += 0.25) {
    const e = Math.abs(
      Math.hypot(h[0] + TRUNK * Math.sin(t * RAD) - elbow, h[1] - TRUNK * Math.cos(t * RAD) - 165) - UPPER,
    );
    if (e < off - 1e-9) ((off = e), (best = t));
  }
  return best;
};
const ELBOW = 145;
/** Which way an elbow points for it to stay at E: seen from the middle between shoulder and wrist. */
const towards = (E: XYZ, sh: XYZ, W: XYZ) => E.map((v, i) => v - (sh[i] + W[i]) / 2) as XYZ;
/** Both forearms on the floor, the elbows always at the same place. z: the trunk to one side. */
const forearms = (h: XY, t: number, z = 0): Partial<Pose> => {
  const at = (s: number): [XYZ, XYZ] => {
    const W: XYZ = [ELBOW + FORE, 168, 12 * s],
      sh: XYZ = [h[0] + TRUNK * Math.sin(t * RAD), h[1] - TRUNK * Math.cos(t * RAD), z + 15 * s];
    return [W, towards([ELBOW, 165, 17 * s], sh, W)];
  };
  const [[W, Q], [W2, Q2]] = [at(1), at(-1)];
  return { W, W2, Q, Q2 };
};
const prone = (h: XY, z = 0): [XY, number, Partial<Pose>] => {
  const t = lean(h, ELBOW);
  return [h, t, forearms(h, t, z)];
};
/**
 * Lying on the near side, the front of the body away from z: from a place in the room (x as in a pose, height above the
 * floor, z) to where it is before the body is turned. `axis` as in Move.
 */
const onSide =
  (hx: number, [ay, up]: XY, tilt: number) =>
  (x: number, high: number, z: number): XYZ => {
    const X = x - hx,
      Y = high - up,
      c = Math.cos(tilt * RAD),
      s = Math.sin(tilt * RAD);
    return [hx + X * c + Y * s, ay - z, X * s - Y * c];
  };

export const rolls = (P: Make, crossed: Crossed): Record<string, Move> => {
  // Leaning back on the hands, legs over the roller.
  const seated = (hy: number, foot: number, at: number, d: number) =>
    slide(d, (q) =>
      P([100 + q, hy], -58, [181 + q, foot], [181 + q, foot], 0, {
        H: [64, 166],
        a: -72,
        a2: -72,
        o: [100 + at + q / 2, 0],
      }),
    );
  const back = { hz: 21, ez: 23, fz: 7, kz: 7 },
    fore = { fz: 8, kz: 8 };
  const LATS: XY = [140, 16],
    SIDE: XY = [140, 32];
  return {
    rollcalf: {
      m: ["calves"],
      s: [],
      ...back,
      roll: 1,
      sec: 6,
      prop: "roller",
      view: [0.55, 0.2],
      fr: seated(152, 151, 61, 17),
    },
    rollham: {
      m: ["hams"],
      s: ["glutes"],
      ...back,
      roll: 1,
      sec: 6,
      prop: "roller",
      view: [0.55, 0.2],
      fr: seated(148, 156, 23, 16),
    },
    rollglute: {
      m: ["glutes"],
      s: [],
      side: 1,
      roll: 1,
      sec: 6,
      prop: "roller",
      view: [0.75, 0.22],
      fr: slide(7, (q) => {
        const h: XY = [108 + q, 146],
          f2: XY = [160, 164],
          k = knee(h, f2),
          u = [(k[0] - h[0]) / THIGH, (k[1] - h[1]) / THIGH];
        return P(h, -58, f2, f2, 0, {
          a: -20,
          a2: 20,
          A: [k[0] - 8 * u[0] + 9 * u[1], k[1] - 8 * u[1] - 9 * u[0], -3],
          K: [0.2, -0.4, 1],
          A2: [160, 164, -10],
          K2: [0, -1, 0],
          W: [67, 166, 23],
          W2: [67, 166, -23],
          Q: [-1, 0, 0.5],
          Q2: [-1, 0, -0.5],
          o: [106 + q / 2, 0],
        });
      }),
    },
    rollquad: {
      m: ["quads"],
      s: ["flexors"],
      ...fore,
      roll: 1,
      sec: 6,
      prop: "roller",
      view: [0.6, 0.2],
      fr: slide(12, (q) => {
        const [h, t, arms] = prone([105 + q, 148]),
          f: XY = [23.5 + q, 152];
        return P(h, t, f, f, 0, { ...arms, a: 200, a2: 200, o: [82 + q / 2, 0] });
      }),
    },
    rollhip: {
      m: ["flexors"],
      s: ["quads"],
      side: 1,
      ...fore,
      roll: 1,
      sec: 5,
      prop: "roller",
      view: [0.6, 0.35],
      fr: slide(7, (q) => {
        const [h, t, arms] = prone([105 + q, 147]);
        return P(h, t, h, h, 0, {
          ...arms,
          a: 200,
          a2: 190,
          A: [24 + q, 158, 9],
          K: [0, 1, 0],
          A2: [58, 164, -44],
          K2: [1, 0.2, -0.6],
          o: [99 + q / 2, 0],
        });
      }),
    },
    rolladd: {
      m: ["adductors"],
      s: [],
      side: 1,
      roll: 1,
      sec: 5,
      prop: "roller-x",
      view: [0.95, 0.4],
      fr: slide(7, (q) => {
        const [h, t, arms] = prone([105, 150], q);
        return P(h, t, h, h, 0, {
          ...arms,
          z: q,
          a: 150,
          a2: 200,
          A: [78, 158, 56 + q],
          K: [1, 0, 0.5],
          A2: [25, 163, -9],
          K2: [0, 1, 0],
          o: [106, 31 + q / 2],
        });
      }),
    },
    rollit: {
      m: ["quads"],
      s: ["glutes"],
      side: 1,
      roll: 1,
      sec: 6,
      prop: "roller",
      view: [2.75, 0.22],
      axis: SIDE,
      fr: slide(13, (q) => {
        const hx = 104 + q,
          tilt = 15,
          w = onSide(hx, SIDE, tilt),
          W = w(148, 4, -24),
          at = (z: number) => w(hx - 80, 15 + z, -1);
        return P([hx, 140], 90, [0, 0], [0, 0], 0, {
          roll: -90,
          tilt,
          a: 110,
          a2: 110,
          A: at(0),
          A2: at(12),
          K: [0, 1, 0],
          K2: [0, 1, 0],
          W,
          Q: towards(w(148, 4, 1), [hx + 45, 140, 15.6], W),
          W2: [hx + 7, 138, -22],
          Q2: [0, 0.8, -1],
          o: [82 + q / 2, 0],
        });
      }),
    },
    rollshin: {
      m: ["shins"],
      s: [],
      hz: 16,
      ez: 17,
      fz: 8,
      kz: 8,
      roll: 1,
      sec: 6,
      prop: "roller",
      view: [0.6, 0.2],
      fr: slide(10, (q) =>
        P([102 + q * 0.6, 110], 98, [62 + q, 149], [62 + q, 149], 0, {
          H: [150, 166],
          a: 180,
          a2: 180,
          o: [82 + q / 2, 0],
        }),
      ),
    },
    rollback: {
      m: ["traps"],
      s: ["lats"],
      fz: 10,
      kz: 10,
      roll: 1,
      sec: 6,
      prop: "roller",
      view: [0.5, 0.2],
      fr: slide(13, (q) => {
        const h: XY = [112 + q, 147];
        return P(h, -91, [158, 164], [158, 164], 0, { ...crossed(h, -91), o: [82 + q / 2, 0] });
      }),
    },
    rolllats: {
      m: ["lats"],
      s: ["shoulders"],
      side: 1,
      roll: 1,
      sec: 6,
      prop: "roller",
      view: [2.7, 0.25],
      axis: LATS,
      fr: slide(6, (q) => {
        const hx = 94 + q,
          tilt = 21,
          w = onSide(hx, LATS, tilt);
        return P([hx, 140], 90, [0, 0], [0, 0], 0, {
          roll: -90,
          tilt,
          a: 190,
          a2: 190,
          A: w(hx - 48, 8, -4),
          A2: w(hx - 44, 20, -10),
          K: [0.2, 1, 0],
          K2: [0.2, 1, 0],
          W: w(hx + 91, 3, -8),
          Q: [0.2, 0.5, 1],
          W2: [hx + 7, 138, -22],
          Q2: [0, 0.8, -1],
          o: [132 + q / 2, 0],
        });
      }),
    },
    rollext: {
      m: ["traps"],
      s: ["chest"],
      fz: 10,
      kz: 10,
      sec: 6,
      prop: "roller",
      view: [0.35, 0.14],
      fr: [-62, -76].map((t) => {
        const h: XY = [118, 160],
          s = Math.sin(t * RAD),
          c = Math.cos(t * RAD),
          at = (z: number): XYZ => [h[0] + 63 * s + 6 * -c, h[1] - 63 * c + 6 * -s, z];
        return P(h, t, [158, 164], [158, 164], 0, {
          W: at(7),
          W2: at(-7),
          Q: [-0.2, -0.5, 1],
          Q2: [-0.2, -0.5, -1],
          o: [77, 0],
        });
      }),
    },
    rollopen: {
      m: ["chest"],
      s: ["shoulders"],
      fz: 13,
      kz: 12,
      hold: 1,
      ease: 1,
      arc: 1,
      prop: "roller-x",
      view: [0.75, 0.42],
      fr: [
        P([122, 147], -90, [162, 164], [162, 164], 0, {
          W: [74, 97, 14],
          W2: [74, 97, -14],
          Q: [0, 0.4, 1],
          Q2: [0, 0.4, -1],
          o: [84, 0],
        }),
        P([122, 147], -90, [162, 164], [162, 164], 0, {
          W: [64, 164, 64],
          W2: [64, 164, -64],
          Q: [0, 1, 0.2],
          Q2: [0, 1, -0.2],
          o: [84, 0],
        }),
      ],
    },
  };
};
