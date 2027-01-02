// How each exercise moves: a few key poses the 3D athlete (body.ts) goes through, the muscles it works and what it
// holds or stands on. All drawn by us, so there are no images to license. Sent to the browser in figure.js
// (scripts/build-figure.mjs); names and instructions stay on the server (exercises.ts).
//
// A pose is seen from the side, facing right: x to the right, y down, the floor at 171.5, a standing ankle at 164.
// Knees and elbows are worked out (they never stretch). Near = the side facing you (the figure's right side when
// it faces right), and the working side of one-sided exercises.

import { balls } from "./balls.js";
import { inches } from "./inch.js";
import { rolls } from "./rolls.js";

export type XY = [number, number];
export type XYZ = [number, number, number];
export interface Pose {
  /** Hips. */
  h: XY;
  /** Trunk: 0 upright, 90 face down with the head right, -90 on the back with the head left. */
  t: number;
  /** Ankles: near, far. */
  f: XY;
  f2: XY;
  /** Hands from the shoulder: near, far (0 when H or W place them). */
  r: XY | 0;
  r2: XY | 0;
  /** Hands at a fixed place: near, far (H for both when H2 is missing). */
  H?: XY;
  H2?: XY;
  /** Hands from the hips (holding a bar on them). */
  hh?: XY;
  /** Feet: 20 flat, more = heel up, less = toes up. */
  a: number;
  a2: number;
  /** Ankles in 3D (z to you, on the near side) with the way the knee points, for moves out to the side. */
  A?: XYZ;
  A2?: XYZ;
  K?: XYZ;
  K2?: XYZ;
  /** Hands in 3D with the way the elbow points. */
  W?: XYZ;
  W2?: XYZ;
  Q?: XYZ;
  Q2?: XYZ;
  /** The trunk moved sideways; turned (degrees, the near shoulder back). */
  z?: number;
  tw?: number;
  /** Where the middle of the foam roller is: x, and z to you. */
  o?: XY;
  /** The middle of a ball that isn't on the floor, and how much the hands hold it (0-1). */
  b?: XYZ;
  g?: number;
  /** The whole body turned on its long axis (90 = on its far side) and then tipped up at the head end. */
  roll?: number;
  tilt?: number;
}
export type Muscle =
  | "quads"
  | "hams"
  | "glutes"
  | "adductors"
  | "flexors"
  | "calves"
  | "shins"
  | "biceps"
  | "triceps"
  | "forearms"
  | "shoulders"
  | "lats"
  | "traps"
  | "lowerback"
  | "chest"
  | "obliques"
  | "abs";
export type Prop =
  | "bar-h"
  | "bar-up"
  | "bar-sh"
  | "bar-hip"
  | "db-h"
  | "db-ch"
  | "bench"
  | "bench-f"
  | "box"
  | "wall"
  | "wall-b"
  | "band-f"
  | "band-k"
  | "band-h"
  | "db-1"
  | "db-z"
  | "kb"
  | "bar-fr"
  | "bench-p"
  | "bench-c"
  | "dip"
  | "wheel"
  | "band-p"
  | "band-s"
  | "pull-m"
  | "row-m"
  | "press-m"
  | "curl-m"
  | "ext-m"
  | "pad"
  | "roller"
  | "roller-x"
  | "gball"
  | "gball-wall"
  | "mball";
export interface Move {
  fr: Pose[];
  /** Main and helping muscles. */
  m: Muscle[];
  s: Muscle[];
  /** Half the distance between the hands, elbows, ankles and knees. */
  hz?: number;
  ez?: number;
  fz?: number;
  kz?: number;
  prop?: Prop;
  /** One side at a time: only the near side's muscles light up. */
  side?: 1;
  /** Held still (a stretch: eases in, holds, eases out). */
  hold?: 1;
  ease?: 1;
  /** Moves the whole time, but is counted in seconds: foam rolling. */
  roll?: 1;
  /** Goes through its poses without stopping at each. */
  flow?: 1;
  /** Seconds for one round (4 by default, 10 for a stretch). */
  sec?: number;
  /** Which moment to show in a still picture (0-1). */
  at?: number;
  /** The view it opens with: how far round (0 side, 1.57 front) and how high. */
  view?: [number, number];
  /** Lying or side-on: height of the turning axis in the pose, and above the floor. */
  axis?: [number, number];
  /** Free hands swing round the shoulder instead of going straight (through it): 1, or the way they pass, z outwards. */
  arc?: 1 | XYZ;
  /** The same for a straight leg round the hip. */
  arcf?: 1;
  /** Hands turn with the shoulders. */
  hw?: 1;
  /** Feet that change their place on the floor take a step; 2: several small ones, one foot after the other. */
  step?: 1 | 2;
  /** When each pose comes (0-1), for moves that don't rest at every one: jumps. */
  beat?: number[];
  /** Going forward: the body stays in the picture and the floor passes by. */
  walk?: 1;
}

const F: XY = [118, 164];
const P = (h: XY, t: number, f: XY, f2: XY, r: XY | 0, o: Partial<Pose> = {}): Pose => ({
  h,
  t,
  f,
  f2,
  r,
  r2: r,
  a: 20,
  a2: 20,
  ...o,
});
const two = (p: Pose, o: Partial<Pose>, o2: Partial<Pose>) => [p, { ...p, ...o }, p, { ...p, ...o2 }];

const deadbug = P([128, 160], -90, [168, 119], [168, 119], 0, { H: [80, 110], H2: [82, 110], a: -60, a2: -60 });
const fours = P([100, 122], 80, [62, 166], [62, 166], 0, { H: [149, 165], H2: [149, 165], a: 170, a2: 170 });
const pushTop = P([114, 132], 72, [36, 157], [36, 157], 0, { H: [150, 168], H2: [150, 168], a: 75, a2: 75 });
const bridgeUp = P([108, 138], -117, [148, 164], [148, 164], 0, { H: [116, 166] });
const lying = P([100, 140], 90, [44, 156], [44, 156], 0, {
  roll: 90,
  tilt: 0,
  W: [124, 170, -12],
  W2: [186, 150, -14],
  Q: [0.4, 0.2, 1],
  Q2: [0, 1, 0],
  a: 190,
  a2: 190,
});
// Hanging from a bar at [118, -12] with the hands z apart, then the chin over it.
const hang = ([z, Q]: [number, XYZ]) => {
  const hands = {
    W: [118, -12, z] as XYZ,
    W2: [118, -12, -z] as XYZ,
    Q,
    Q2: [Q[0], Q[1], -Q[2]] as XYZ,
    a: 62,
    a2: 62,
  };
  return [P([117, 86], 0, [94, 150], [94, 150], 0, hands), P([112, 45], -7, [90, 110], [90, 110], 0, hands)];
};
// Arms crossed on the chest, whatever way the trunk leans.
const crossed = (h: XY, t: number): Partial<Pose> => {
  const c = Math.cos((t * Math.PI) / 180),
    s = Math.sin((t * Math.PI) / 180),
    n = [h[0] + 48 * s, h[1] - 48 * c],
    at = (z: number): XYZ => [n[0] - 13 * s + 13 * c, n[1] + 13 * c + 13 * s, z];
  return {
    W: at(-5),
    W2: at(5),
    Q: [c + s, s - c, 1].map((v, i) => (i < 2 ? -v * 0.6 + (i ? c : -s) : v)) as XYZ,
    Q2: [c + s, s - c, -1].map((v, i) => (i < 2 ? -v * 0.6 + (i ? c : -s) : v)) as XYZ,
  };
};
const sit = (t: number) => P([112, 160], t, [148, 164], [148, 164], 0, crossed([112, 160], t));
const kneel = { a: 200, a2: 200 };
const curlPad = (f: XY, a: number) => P([112, 118], 90, f, f, 0, { H: [176, 148], a, a2: a });
// Moments of a jump: seconds, hips, trunk, feet and their angle, hands from the neck. Load, push off, fly in an arc, land on
// the toes and give way.
export type Beat = [number, Pose];
const beats = (sec: number, list: Beat[]) => ({ sec, beat: list.map(([t]) => t / sec), fr: list.map(([, p]) => p) });
const feet = (h: XY, t: number, f: XY, a: number, r: XY): Pose => P(h, t, f, f, r, { a, a2: a });
// Up on a box: the back foot rises behind it first, then comes over the top. Down the same way.
const onBox = (h: XY, t: number, f2: XY, a2: number) => P(h, t, [144, 138], f2, [2, 50], { a2 });
const up4: [XY, number, XY, number][] = [
  [[112, 90], 14, [104, 164], 20],
  [[122, 80], 15, [96, 148], 62],
  [[134, 67], 9, [106, 125], 50],
  [[143, 58], 2, [150, 122], 20],
];
const stepUp: Beat[] = [
  [0, 0],
  [0.25, 0],
  [0.85, 1],
  [1.25, 2],
  [1.75, 3],
  [2.25, 3],
  [2.75, 2],
  [3.15, 1],
  [3.75, 0],
].map(([t, i]) => [t, onBox(...up4[i])]);
const jumpUp = (x: number, t: number, high: number): Beat[] => {
  // `high`: how far the hips fly; the time follows from it.
  const air = 2 * Math.sqrt((2 * high) / 981),
    y = 72,
    at = (u: number, a: number, r: XY): Beat => {
      const up = high * (1 - (2 * u - 1) ** 2);
      return [t + air * u, feet([x + 2, y - up], 2, [x, 153 - up * 0.96], a, r)];
    };
  return [
    at(0, 62, [34, 30]),
    at(0.25, 76, [46, 6]),
    at(0.5, 72, [44, -12]),
    at(0.75, 64, [46, 6]),
    at(1, 56, [40, 28]),
  ];
};
const hands: XY = [150, 167];
const onHands = (h: XY, t: number, f: XY, a: number, H: XY = hands): Pose => P(h, t, f, f, 0, { H, a, a2: a });
const burpee: Beat[] = [
  [0, onHands([106, 84], 2, [104, 164], 20, [112, 86])],
  [0.3, onHands([106, 84], 2, [104, 164], 20, [112, 86])],
  [0.62, onHands([88, 104], 58, [104, 164], 24, [142, 118])],
  [0.9, onHands([92, 101], 111, [103, 160], 38)],
  [1.05, onHands([94, 101], 110, [102, 158], 48)],
  [1.22, onHands([102, 113], 92, [68, 145], 78)],
  [1.4, onHands([107, 131], 72, [29, 157], 75)],
  [1.6, onHands([107, 131], 72, [29, 157], 75)],
  [2.15, onHands([112, 150], 86, [29, 157], 75)],
  [2.3, onHands([112, 150], 86, [29, 157], 75)],
  [2.85, onHands([107, 131], 72, [29, 157], 75)],
  [3, onHands([107, 131], 72, [29, 157], 75)],
  [3.18, onHands([101, 111], 94, [70, 145], 78)],
  [3.36, onHands([94, 101], 110, [102, 158], 48)],
  [3.44, onHands([92, 101], 109, [103, 160], 38)],
  [3.72, onHands([92, 106], 44, [104, 164], 22, [122, 124])],
  [3.9, onHands([101, 88], 18, [104, 162], 30, [150, 76])],
  [4, onHands([106, 72], 3, [104, 153], 62, [140, -8])],
  [4.11, onHands([106, 54], 1, [104, 136], 76, [122, -42])],
  [4.22, onHands([106, 48], 0, [104, 130], 72, [114, -51])],
  [4.33, onHands([106, 54], 1, [104, 136], 64, [122, -42])],
  [4.44, onHands([106, 72], 4, [104, 153], 56, [142, 2])],
  [4.58, onHands([97, 97], 21, [104, 164], 22, [140, 92])],
  [4.7, onHands([95, 101], 24, [104, 164], 20, [130, 106])],
  [5.15, onHands([106, 85], 3, [104, 164], 20, [112, 86])],
];

export const MOVES: Record<string, Move> = {
  // ---- legs ----
  backsquat: {
    m: ["quads", "glutes"],
    s: ["adductors", "lowerback", "hams"],
    hz: 25,
    ez: 25,
    fz: 14,
    kz: 17,
    prop: "bar-sh",
    fr: [P([120, 84], 3, F, F, [-2, 6]), P([93, 128], 34, F, F, [-2, 6])],
  },
  goblet: {
    m: ["quads", "glutes"],
    s: ["adductors", "abs", "lowerback"],
    hz: 3.6,
    ez: 13,
    fz: 14,
    kz: 17,
    prop: "db-ch",
    fr: [P([120, 84], 3, F, F, [15, 17]), P([93, 129], 28, F, F, [15, 17])],
  },
  airsquat: {
    arc: 1,
    m: ["quads", "glutes"],
    s: ["adductors", "hams"],
    hz: 11,
    ez: 15,
    fz: 14,
    kz: 17,
    fr: [P([120, 84], 3, F, F, [12, 46]), P([93, 129], 28, F, F, [46, 2])],
  },
  splitsquat: {
    m: ["quads", "glutes"],
    s: ["hams", "adductors"],
    hz: 20,
    ez: 21,
    fz: 7,
    kz: 8,
    side: 1,
    prop: "bench",
    fr: [
      P([129, 93], 6, [153, 164], [81, 128.5], [2, 50], { a2: 172 }),
      P([120, 126], 14, [153, 164], [81, 128.5], [2, 50], { a2: 172 }),
    ],
  },
  dbsplit: {
    m: ["quads", "glutes"],
    s: ["hams", "adductors", "forearms"],
    hz: 21,
    ez: 21,
    fz: 7,
    kz: 8,
    side: 1,
    prop: "db-h",
    fr: [
      P([104, 90], 3, [136, 164], [68, 156], [2, 50], { a2: 62 }),
      P([101, 124], 8, [136, 164], [68, 156], [2, 50], { a2: 62 }),
    ],
  },
  lunge: {
    step: 1,
    m: ["quads", "glutes"],
    s: ["hams", "calves", "adductors"],
    hz: 20,
    ez: 21,
    fz: 7,
    kz: 8,
    side: 1,
    fr: [
      P([133, 84], 2, [136, 164], [131, 164], [2, 50]),
      P([104, 124], 10, [136, 164], [70, 158], [2, 50], { a2: 60 }),
    ],
  },
  sidelunge: {
    step: 1,
    m: ["quads", "glutes", "adductors"],
    s: ["hams"],
    side: 1,
    view: [1.15, 0.14],
    hz: 4,
    ez: 15,
    fr: [
      P([120, 84], 3, F, F, [16, 20], { z: -30, A: [118, 164, -20], A2: [118, 164, -40], K: [1, 0, 0], K2: [1, 0, 0] }),
      P([96, 126], 34, F, F, [22, 16], {
        z: 30,
        A: [118, 164, 46],
        A2: [118, 164, -40],
        K: [1, 0, 0.25],
        K2: [1, 0, 0.2],
      }),
    ],
  },
  stepup: {
    m: ["quads", "glutes"],
    s: ["hams", "calves"],
    hz: 19,
    ez: 20,
    fz: 7,
    kz: 8,
    side: 1,
    prop: "box",
    at: 0.5,
    ...beats(4, stepUp),
  },
  stepdown: {
    m: ["quads", "glutes"],
    s: ["hams", "calves"],
    hz: 19,
    ez: 20,
    fz: 7,
    kz: 8,
    side: 1,
    prop: "box",
    fr: [
      P([160, 58], 2, [162, 138], [182, 138], [2, 50]),
      P([146, 86], 22, [162, 138], [191, 157], [16, 46], { a2: 8 }),
    ],
  },
  boxsquat1: {
    arc: 1,
    m: ["quads", "glutes"],
    s: ["hams", "adductors", "abs"],
    hz: 9,
    ez: 14,
    fz: 7,
    kz: 8,
    side: 1,
    prop: "bench",
    fr: [P([116, 84], 4, F, [140, 156], [14, 46], { a2: 10 }), P([78, 125], 30, F, [148, 146], [46, 4], { a2: 0 })],
  },
  deadlift: {
    m: ["glutes", "hams", "lowerback"],
    s: ["quads", "lats", "traps", "forearms"],
    hz: 18,
    ez: 19,
    fz: 8,
    kz: 11,
    prop: "bar-h",
    fr: [P([120, 84], 2, F, F, [6, 50]), P([90, 121], 56, F, F, [-4, 51])],
  },
  rdl: {
    m: ["hams", "glutes"],
    s: ["lowerback", "forearms", "lats"],
    hz: 18,
    ez: 19,
    fz: 8,
    kz: 9,
    prop: "bar-h",
    fr: [P([120, 84], 2, F, F, [6, 50]), P([98, 91], 76, F, F, [-19, 46])],
  },
  dbrdl: {
    m: ["hams", "glutes"],
    s: ["lowerback", "forearms", "lats"],
    hz: 17,
    ez: 18,
    fz: 8,
    kz: 9,
    prop: "db-h",
    fr: [P([120, 84], 2, F, F, [8, 50]), P([98, 91], 76, F, F, [-15, 48])],
  },
  slrdl: {
    arcf: 1,
    m: ["hams", "glutes"],
    s: ["lowerback", "calves", "abs"],
    hz: 13,
    ez: 15,
    fz: 5,
    kz: 7,
    side: 1,
    fr: [P([118, 84], 2, F, [112, 162], [2, 50]), P([110, 88], 82, F, [32, 84], [-2, 50], { a2: 95 })],
  },
  thrust: {
    m: ["glutes"],
    s: ["hams", "quads"],
    hz: 22,
    ez: 26,
    fz: 12,
    kz: 13,
    prop: "bar-hip",
    fr: [
      P([100, 150], -52, [150, 164], [150, 164], 0, { hh: [2, -7] }),
      P([109, 121], -90, [150, 164], [150, 164], 0, { hh: [2, -7] }),
    ],
  },
  gluteb: {
    m: ["glutes", "hams"],
    s: ["lowerback", "abs"],
    hz: 24,
    ez: 23,
    fz: 9,
    kz: 9,
    fr: [P([112, 160], -90, [148, 164], [148, 164], 0, { H: [116, 166] }), bridgeUp],
  },
  bridge: {
    m: ["glutes", "hams"],
    s: ["lowerback", "abs"],
    hz: 24,
    ez: 23,
    fz: 8,
    kz: 8,
    side: 1,
    fr: [
      P([112, 160], -90, [148, 164], [178, 120], 0, { H: [116, 166] }),
      P([108, 138], -117, [148, 164], [180, 105], 0, { H: [116, 166] }),
    ],
  },
  gmarch: {
    m: ["glutes", "flexors"],
    s: ["hams", "abs"],
    hz: 24,
    ez: 23,
    fz: 9,
    kz: 9,
    at: 0.25,
    fr: two(bridgeUp, { f: [146, 124], a: 0 }, { f2: [146, 124], a2: 0 }),
  },
  hamwalk: {
    step: 2,
    m: ["hams"],
    s: ["glutes", "lowerback"],
    hz: 24,
    ez: 23,
    fz: 9,
    kz: 9,
    sec: 9,
    fr: [
      { ...bridgeUp, a: 0, a2: 0 },
      P([106, 149], -104, [181, 164], [181, 164], 0, { H: [116, 166], a: -25, a2: -25 }),
    ],
  },
  wallsit: {
    m: ["quads"],
    s: ["glutes", "calves"],
    hz: 13,
    ez: 17,
    fz: 10,
    kz: 11,
    hold: 1,
    prop: "wall-b",
    fr: [P([100, 124], 0, [141, 164], [141, 164], [30, 34]), P([100, 122], 0, [141, 164], [141, 164], [30, 34])],
  },
  jumpsq: {
    m: ["quads", "glutes", "calves"],
    s: ["hams"],
    hz: 19,
    ez: 21,
    fz: 11,
    kz: 13,
    at: 0.5,
    ...beats(2.5, [
      [0, feet([120, 84], 3, [118, 164], 20, [2, 50])],
      [0.62, feet([98, 112], 33, [118, 164], 20, [-28, 38])],
      [0.76, feet([98, 113], 33, [118, 164], 20, [-29, 37])],
      [0.92, feet([111, 91], 15, [118, 163], 26, [2, 50])],
      ...jumpUp(118, 1.02, 24),
      [1.58, feet([106, 99], 22, [118, 164], 22, [22, 42])],
      [1.7, feet([103, 105], 26, [118, 164], 20, [8, 48])],
      [2.2, feet([120, 84], 4, [118, 164], 20, [3, 50])],
    ]),
  },
  latwalk: {
    step: 1,
    sec: 6,
    at: 0.25,
    m: ["glutes"],
    s: ["quads", "adductors"],
    hz: 4,
    ez: 15,
    prop: "band-k",
    view: [1.05, 0.14],
    fr: [
      // One step to the side, the other foot follows, and back the same way.
      ...(
        [
          [-7, 5, -19],
          [7, 35, -19],
          [23, 35, 11],
          [7, 35, -19],
        ] as XYZ[]
      ).map(([z, a, b], i) =>
        P([106, i % 2 ? 98 : 96], 18, F, F, [20, 18], {
          z,
          A: [116, 164, a],
          A2: [116, 164, b],
          K: [1, 0, 0.25],
          K2: [1, 0, -0.25],
        }),
      ),
    ],
  },
  clam: {
    m: ["glutes"],
    s: ["obliques"],
    side: 1,
    prop: "band-k",
    view: [0.25, 0.32],
    axis: [140, 16],
    fr: [
      { ...lying, A: [46, 158, 2], A2: [46, 158, -10], K: [0, 1, 0], K2: [0, 1, 0] },
      { ...lying, A: [46, 158, 2], A2: [46, 158, -10], K: [0, 0.62, 1], K2: [0, 1, 0] },
    ],
  },
  sideleg: {
    m: ["glutes"],
    s: ["obliques", "quads"],
    side: 1,
    view: [0.25, 0.28],
    axis: [140, 16],
    fr: [
      { ...lying, a: 110, a2: 190, A: [18, 142, 4], A2: [24, 156, -10], K: [0, 1, 0], K2: [0, 1, 0] },
      { ...lying, a: 110, a2: 190, A: [30, 140, 48], A2: [24, 156, -10], K: [0, 1, 0], K2: [0, 1, 0] },
    ],
  },
  march: {
    m: ["flexors"],
    s: ["quads", "abs"],
    hz: 19,
    ez: 20,
    fz: 8,
    kz: 8,
    side: 1,
    prop: "band-f",
    fr: [P([118, 84], 0, [124, 162], F, [4, 46]), P([118, 84], 0, [142, 118], F, [4, 46], { a: -5 })],
  },
  // ---- calves, shins and feet ----
  calf: {
    m: ["calves"],
    s: ["quads"],
    hz: 14,
    ez: 17,
    fz: 6,
    kz: 7,
    side: 1,
    prop: "wall",
    view: [-0.5, 0.14],
    fr: [
      P([118, 84], 0, F, [96, 142], 0, { H: [163, 62], a2: 60 }),
      P([122, 74], 0, [122, 155], [100, 132], 0, { H: [163, 56], a: 58, a2: 60 }),
    ],
  },
  frontsquat: {
    m: ["quads", "glutes"],
    s: ["adductors", "abs", "traps"],
    fz: 14,
    kz: 17,
    prop: "bar-fr",
    view: [0.6, 0.12],
    fr: [
      P([120, 84], 2, F, F, 0, { W: [133, 33, 21], W2: [133, 33, -21], Q: [1, 0.35, 0.1], Q2: [1, 0.35, -0.1] }),
      P([95, 130], 22, F, F, 0, { W: [125, 84, 21], W2: [125, 84, -21], Q: [1, 0.1, 0.1], Q2: [1, 0.1, -0.1] }),
    ],
  },
  sumo: {
    m: ["glutes", "adductors", "quads"],
    s: ["hams", "lowerback", "forearms"],
    hz: 10,
    ez: 13,
    prop: "bar-h",
    view: [0.8, 0.12],
    fr: [
      P([118, 89], 2, F, F, [6, 50], { A: [118, 164, 34], A2: [118, 164, -34], K: [0.7, 0, 0.7], K2: [0.7, 0, -0.7] }),
      P([95, 123], 48, F, F, [-6, 51], {
        A: [118, 164, 34],
        A2: [118, 164, -34],
        K: [0.7, 0, 0.7],
        K2: [0.7, 0, -0.7],
      }),
    ],
  },
  walklunge: {
    step: 1,
    walk: 1,
    m: ["quads", "glutes"],
    s: ["hams", "calves", "adductors"],
    hz: 20,
    ez: 21,
    fz: 7,
    kz: 8,
    sec: 5,
    at: 0.25,
    fr: two(
      P([120, 84], 2, F, F, [2, 50]),
      { h: [118, 124], t: 6, f: [150, 164], f2: [84, 158], a2: 60 },
      { h: [118, 124], t: 6, f2: [150, 164], f: [84, 158], a: 60 },
    ),
  },
  kbswing: {
    arc: 1,
    m: ["glutes", "hams"],
    s: ["lowerback", "abs", "shoulders"],
    hz: 3.6,
    ez: 9,
    fz: 17,
    kz: 21,
    sec: 2,
    prop: "kb",
    view: [0.4, 0.12],
    fr: [P([92, 100], 64, F, F, [-24, 44]), P([120, 84], -2, F, F, [49, 12])],
  },
  boxjump: {
    m: ["quads", "glutes", "calves"],
    s: ["hams"],
    hz: 19,
    ez: 21,
    fz: 9,
    kz: 12,
    prop: "box",
    at: 1.05 / 4.6,
    ...beats(4.6, [
      [0, feet([104, 84], 3, [102, 164], 20, [2, 50])],
      [0.5, feet([82, 112], 35, [102, 164], 20, [-30, 36])],
      [0.62, feet([82, 113], 35, [102, 164], 20, [-31, 35])],
      [0.77, feet([97, 90], 18, [102, 162], 28, [4, 50])],
      [0.86, feet([107, 72], 9, [104, 153], 62, [36, 30])],
      [0.98, feet([118, 53], 11, [113, 127], 62, [46, 6])],
      [1.1, feet([128, 47], 17, [130, 110], 36, [46, 0])],
      [1.22, feet([137, 54], 24, [146, 117], 24, [45, 10])],
      [1.33, feet([141, 68], 30, [152, 137], 24, [42, 22])],
      [1.47, feet([135, 84], 37, [152, 138], 20, [36, 32])],
      [1.6, feet([134, 87], 38, [152, 138], 20, [34, 34])],
      [2.1, feet([154, 58], 3, [152, 138], 20, [2, 50])],
      [2.5, feet([154, 58], 3, [152, 138], 20, [2, 50])],
      // Down again one foot after the other.
      [2.85, P([143, 64], 12, [128, 128], [152, 138], [4, 50], { a: 45, a2: 20 })],
      [3.25, P([124, 86], 14, [101, 159], [152, 138], [6, 48], { a: 40, a2: 22 })],
      [3.45, P([114, 88], 11, [102, 164], [147, 132], [6, 48], { a: 20, a2: 40 })],
      [3.8, P([105, 86], 6, [102, 164], [114, 130], [4, 50], { a: 20, a2: 45 })],
      [4.15, P([104, 84], 3, [102, 164], [102, 163], [2, 50], { a: 20, a2: 24 })],
    ]),
  },
  legpress: {
    m: ["quads", "glutes"],
    s: ["hams", "adductors"],
    hz: 20,
    ez: 21,
    fz: 11,
    kz: 13,
    prop: "press-m",
    view: [0.45, 0.14],
    fr: [
      P([84, 132], -50, [145, 82], [145, 82], 0, { H: [80, 138], a: -110, a2: -110 }),
      P([84, 132], -50, [118, 104], [118, 104], 0, { H: [80, 138], a: -110, a2: -110 }),
    ],
  },
  legcurl: {
    arcf: 1,
    m: ["hams"],
    s: ["calves"],
    hz: 17,
    ez: 18,
    fz: 8,
    kz: 8,
    prop: "curl-m",
    view: [0.5, 0.2],
    fr: [curlPad([30, 119], 125), curlPad([77, 82], 200)],
  },
  legext: {
    m: ["quads"],
    s: ["shins"],
    hz: 18,
    ez: 20,
    fz: 8,
    kz: 8,
    prop: "ext-m",
    view: [0.5, 0.14],
    fr: [
      P([96, 118], -10, [131, 158], [131, 158], 0, { H: [97, 118], a: 5, a2: 5 }),
      P([96, 118], -10, [162, 151], [162, 151], 0, { H: [97, 118], a: -20, a2: -20 }),
      P([96, 118], -10, [177, 113], [177, 113], 0, { H: [97, 118], a: -55, a2: -55 }),
      P([96, 118], -10, [162, 151], [162, 151], 0, { H: [97, 118], a: -20, a2: -20 }),
    ],
  },
  nordic: {
    m: ["hams"],
    s: ["glutes", "calves", "lowerback"],
    hz: 15,
    ez: 19,
    fz: 9,
    kz: 9,
    sec: 5,
    prop: "pad",
    fr: [
      P([92, 125], 2, [50, 163], [50, 163], [22, 32], kneel),
      P([124, 141], 54, [50, 163], [50, 163], [26, 34], kneel),
    ],
  },
  calf2: {
    m: ["calves"],
    s: ["quads"],
    hz: 14,
    ez: 17,
    fz: 8,
    kz: 8,
    prop: "wall",
    view: [-0.5, 0.14],
    fr: [
      P([118, 84], 0, F, F, 0, { H: [163, 62] }),
      P([122, 74], 0, [122, 155], [122, 155], 0, { H: [163, 56], a: 58, a2: 58 }),
    ],
  },
  soleus: {
    m: ["calves"],
    s: ["quads"],
    hz: 14,
    ez: 17,
    fz: 6,
    kz: 7,
    side: 1,
    prop: "wall",
    view: [-0.5, 0.14],
    fr: [
      P([106, 95], 8, F, [84, 146], 0, { H: [163, 70], a2: 60 }),
      P([110, 85], 8, [122, 155], [88, 136], 0, { H: [163, 62], a: 58, a2: 60 }),
    ],
  },
  tibraise: {
    m: ["shins"],
    s: [],
    hz: 18,
    ez: 20,
    fz: 8,
    kz: 8,
    prop: "wall-b",
    view: [0.8, 0.12],
    fr: [
      P([100, 90], 0, [128, 164], [128, 164], [2, 50]),
      P([100, 90], 0, [128, 164], [128, 164], [2, 50], { a: -16, a2: -16 }),
    ],
  },
  pogo: {
    m: ["calves"],
    s: ["quads", "shins"],
    hz: 18,
    ez: 21,
    fz: 8,
    kz: 8,
    at: 0.48,
    ...beats(0.56, [
      [0, feet([118, 88], 1, [118, 160], 38, [6, 45])],
      [0.1, feet([118, 75], 0, [118, 154], 62, [9, 42])],
      [0.185, feet([118, 64.5], 0, [118, 143.5], 66, [11, 40])],
      [0.27, feet([118, 61], 0, [118, 140], 60, [12, 39])],
      [0.355, feet([118, 64.5], 0, [118, 143.5], 54, [11, 40])],
      [0.44, feet([118, 75], 0, [118, 155], 50, [9, 42])],
    ]),
  },
  // ---- upper body ----
  row: {
    m: ["lats", "traps"],
    s: ["biceps", "shoulders", "lowerback"],
    hz: 18,
    ez: 20,
    fz: 9,
    kz: 10,
    prop: "db-h",
    fr: [P([100, 94], 66, F, F, [0, 50]), P([100, 94], 66, F, F, [-22, 18])],
  },
  // The other hand leans on a bench; the working leg stands back.
  onerow: {
    m: ["lats", "traps"],
    s: ["biceps", "shoulders", "obliques"],
    hz: 17,
    ez: 20,
    fz: 10,
    kz: 11,
    side: 1,
    prop: "db-1",
    view: [-0.3, 0.14],
    fr: [
      P([97, 96], 76, [82, 164], [126, 164], 0, { H: [146, 132], H2: [160, 131] }),
      P([97, 96], 76, [82, 164], [126, 164], 0, { H: [118, 100], H2: [160, 131] }),
    ],
  },
  bentrow: {
    m: ["lats", "traps"],
    s: ["biceps", "lowerback", "hams"],
    hz: 20,
    ez: 23,
    fz: 9,
    kz: 10,
    prop: "bar-h",
    fr: [P([98, 94], 62, F, F, [-4, 50]), P([98, 94], 62, F, F, [-20, 24])],
  },
  benchpress: {
    m: ["chest", "triceps"],
    s: ["shoulders"],
    hz: 27,
    ez: 34,
    fz: 13,
    kz: 13,
    prop: "bench-p",
    view: [0.62, 0.24],
    fr: [
      P([126, 118], -90, [160, 164], [160, 164], 0, { H: [84, 68] }),
      P([126, 118], -90, [160, 164], [160, 164], 0, { H: [92, 100] }),
    ],
  },
  dips: {
    m: ["triceps", "chest"],
    s: ["shoulders", "abs"],
    hz: 24,
    ez: 25,
    fz: 8,
    kz: 8,
    prop: "dip",
    view: [0.6, 0.1],
    fr: [
      P([112, 76], 5, [86, 138], [86, 138], 0, { H: [118, 80], a: 62, a2: 62 }),
      P([102, 101], 24, [74, 158], [74, 158], 0, { H: [118, 80], a: 62, a2: 62 }),
    ],
  },
  curl: {
    arc: 1,
    m: ["biceps"],
    s: ["forearms"],
    hz: 19,
    ez: 18,
    fz: 9,
    kz: 9,
    prop: "db-z",
    view: [0.75, 0.1],
    fr: [P([120, 84], 0, F, F, [10, 48]), P([120, 84], 0, F, F, [17, 7])],
  },
  triext: {
    arc: [-1, -0.9, 0],
    m: ["triceps"],
    s: ["shoulders", "abs"],
    fz: 9,
    kz: 9,
    prop: "db-ch",
    view: [0.45, 0.1],
    fr: [
      P([120, 84], 0, F, F, 0, { W: [114, -10, 5], W2: [114, -10, -5], Q: [0.6, -1, 0.3], Q2: [0.6, -1, -0.3] }),
      P([120, 84], 0, F, F, 0, { W: [100, 24, 5], W2: [100, 24, -5], Q: [0.6, -1, 0.3], Q2: [0.6, -1, -0.3] }),
    ],
  },
  latraise: {
    arc: 1,
    m: ["shoulders"],
    s: ["traps"],
    fz: 9,
    kz: 9,
    prop: "db-h",
    view: [1.2, 0.1],
    fr: [
      P([120, 84], 0, F, F, 0, { W: [122, 88, 21], W2: [122, 88, -21], Q: [-1, 0.2, 0.2], Q2: [-1, 0.2, -0.2] }),
      P([120, 84], 0, F, F, 0, { W: [126, 41, 65], W2: [126, 41, -65], Q: [-1, 0.2, 0.2], Q2: [-1, 0.2, -0.2] }),
    ],
  },
  latpull: {
    m: ["lats", "biceps"],
    s: ["traps", "forearms"],
    fz: 9,
    kz: 9,
    prop: "pull-m",
    view: [0.85, 0.08],
    fr: [
      P([110, 122], 0, [146, 164], [146, 164], 0, {
        W: [115, 28, 30],
        W2: [115, 28, -30],
        Q: [-0.2, 1, 0.6],
        Q2: [-0.2, 1, -0.6],
      }),
      P([110, 122], -12, [146, 164], [146, 164], 0, {
        W: [116, 74, 32],
        W2: [116, 74, -32],
        Q: [-0.5, 1, 0.5],
        Q2: [-0.5, 1, -0.5],
      }),
    ],
  },
  cablerow: {
    m: ["lats", "traps"],
    s: ["biceps", "shoulders", "lowerback"],
    hz: 6,
    ez: 16,
    fz: 9,
    kz: 9,
    prop: "row-m",
    view: [0.5, 0.14],
    fr: [
      P([76, 128], 16, [150, 122], [150, 122], 0, { H: [136, 95], a: -45, a2: -45 }),
      P([76, 128], -5, [150, 122], [150, 122], 0, { H: [92, 96], a: -45, a2: -45 }),
    ],
  },
  facepull: {
    m: ["shoulders", "traps"],
    s: ["lats", "biceps"],
    fz: 9,
    kz: 9,
    prop: "band-p",
    view: [-0.75, 0.14],
    fr: [
      P([116, 84], 0, F, [106, 164], 0, { W: [165, 36, 6], W2: [165, 36, -6], Q: [-0.2, 0.3, 1], Q2: [-0.2, 0.3, -1] }),
      P([116, 84], -3, F, [106, 164], 0, {
        W: [124, 20, 27],
        W2: [124, 20, -27],
        Q: [-0.7, 0.2, 1],
        Q2: [-0.7, 0.2, -1],
      }),
    ],
  },
  pullup: {
    m: ["lats", "biceps"],
    s: ["traps", "forearms", "abs"],
    prop: "bar-up",
    view: [-0.95, 0.06],
    fr: hang([34, [0.4, 1, 0.5]]),
  },
  chinup: {
    m: ["lats", "biceps"],
    s: ["traps", "forearms", "abs"],
    prop: "bar-up",
    view: [0.85, 0.06],
    fr: hang([15, [0.8, 1, 0.1]]),
  },
  press: {
    m: ["shoulders", "triceps"],
    s: ["traps", "abs"],
    hz: 20,
    ez: 23,
    fz: 9,
    kz: 9,
    prop: "db-h",
    view: [0.9, 0.12],
    fr: [P([120, 84], 0, F, F, [12, -4]), P([120, 84], 0, F, F, [3, -50])],
  },
  pushup: {
    m: ["chest", "triceps"],
    s: ["shoulders", "abs"],
    hz: 28,
    ez: 36,
    fz: 6,
    kz: 7,
    fr: [pushTop, P([118, 151], 86, [36, 157], [36, 157], 0, { H: [150, 168], a: 75, a2: 75 })],
  },
  kneepush: {
    m: ["chest", "triceps"],
    s: ["shoulders", "abs"],
    hz: 28,
    ez: 36,
    fz: 7,
    kz: 7,
    fr: [
      P([101, 145], 62, [29, 146], [29, 146], 0, { H: [135, 168], a: 215, a2: 215 }),
      P([105, 155], 76, [29, 146], [29, 146], 0, { H: [135, 168], a: 215, a2: 215 }),
    ],
  },
  incpush: {
    m: ["chest", "triceps"],
    s: ["shoulders", "abs"],
    hz: 27,
    ez: 35,
    fz: 6,
    kz: 7,
    prop: "bench-f",
    fr: [
      P([123, 113], 57, [54, 157], [54, 157], 0, { H: [161, 130], a: 65, a2: 65 }),
      P([129, 126], 67, [54, 157], [54, 157], 0, { H: [161, 130], a: 65, a2: 65 }),
    ],
  },
  floorpress: {
    m: ["chest", "triceps"],
    s: ["shoulders"],
    hz: 19,
    ez: 34,
    fz: 9,
    kz: 9,
    prop: "db-h",
    view: [0.62, 0.3],
    fr: [
      P([120, 160], -90, [160, 164], [160, 164], 0, { H: [80, 136] }),
      P([120, 160], -90, [160, 164], [160, 164], 0, { H: [74, 110] }),
    ],
  },
  bandpull: {
    arc: 1,
    m: ["traps", "shoulders"],
    s: ["lats"],
    fz: 9,
    kz: 9,
    prop: "band-h",
    view: [0.95, 0.16],
    fr: [
      P([120, 84], 0, F, F, 0, { W: [168, 41, 12], W2: [168, 41, -12], Q: [0, 1, 0.4], Q2: [0, 1, -0.4] }),
      P([120, 84], -2, F, F, 0, { W: [130, 41, 64], W2: [130, 41, -64], Q: [0, 1, 0], Q2: [0, 1, 0] }),
    ],
  },
  // ---- core ----
  plank: {
    m: ["abs", "obliques"],
    s: ["shoulders", "glutes", "quads"],
    hz: 13,
    ez: 16,
    fz: 6,
    kz: 7,
    hold: 1,
    fr: [
      P([118, 149], 82, [33, 157], [33, 157], 0, { H: [188, 168], a: 75, a2: 75 }),
      P([118, 146], 80, [33, 157], [33, 157], 0, { H: [188, 168], a: 75, a2: 75 }),
    ],
  },
  sideplank: {
    m: ["obliques", "glutes"],
    s: ["abs", "shoulders"],
    hold: 1,
    view: [0.35, 0.16],
    axis: [140, 31],
    fr: [15, 18].map((tilt) =>
      P([100, 140], 90, [18, 140], [18, 140], 0, {
        roll: 90,
        tilt,
        a: 110,
        a2: 110,
        A: [18, 140, 4],
        A2: [18, 140, -5],
        K: [0, 1, 0],
        K2: [0, 1, 0],
        W: [104, 138, 17],
        Q: [-0.2, 0, 1],
        W2: [136, 166, -41],
        Q2: [0, 0, -1],
      }),
    ),
  },
  deadbug: {
    arc: 1,
    m: ["abs"],
    s: ["obliques", "flexors"],
    hz: 13,
    ez: 14,
    fz: 8,
    kz: 9,
    sec: 6,
    at: 0.25,
    fr: two(deadbug, { f: [207, 150], H2: [34, 138] }, { f2: [207, 150], H: [34, 138] }),
  },
  birddog: {
    arc: 1,
    m: ["lowerback", "glutes"],
    s: ["shoulders", "abs", "hams"],
    hz: 15,
    ez: 16,
    fz: 9,
    kz: 9,
    sec: 6,
    at: 0.25,
    fr: two(fours, { f: [20, 114], a: 100, H2: [197, 103] }, { f2: [20, 114], a2: 100, H: [197, 103] }),
  },
  bear: {
    m: ["abs", "quads"],
    s: ["shoulders", "obliques"],
    hz: 16,
    ez: 17,
    fz: 9,
    kz: 10,
    hold: 1,
    fr: [
      P([98, 113], 82, [66, 157], [66, 157], 0, { H: [149, 166], a: 75, a2: 75 }),
      P([98, 110], 82, [66, 157], [66, 157], 0, { H: [149, 166], a: 75, a2: 75 }),
    ],
  },
  mclimb: {
    m: ["abs", "flexors"],
    s: ["shoulders", "quads"],
    hz: 19,
    ez: 21,
    fz: 7,
    kz: 8,
    sec: 2.4,
    at: 0.25,
    fr: two(
      { ...pushTop, h: [114, 128], t: 74 },
      { h: [112, 122], t: 78, f: [106, 150] },
      { h: [112, 122], t: 78, f2: [106, 150] },
    ),
  },
  crunch: {
    m: ["abs"],
    s: ["obliques"],
    hz: 13,
    ez: 16,
    fz: 9,
    kz: 9,
    fr: [
      P([112, 160], -90, [148, 164], [148, 164], 0, { H: [106, 138] }),
      P([112, 160], -72, [148, 164], [148, 164], 0, { H: [114, 130] }),
    ],
  },
  situp: {
    arc: 1,
    m: ["abs", "flexors"],
    s: ["obliques"],
    fz: 9,
    kz: 9,
    view: [0.5, 0.16],
    fr: [-90, -28].map(sit),
    sec: 5,
  },
  // Up with the weights at the shoulders, then overhead, and the same way back.
  situppress: {
    m: ["abs", "shoulders"],
    s: ["flexors", "triceps", "obliques"],
    hz: 20,
    ez: 24,
    fz: 9,
    kz: 9,
    sec: 7,
    at: 0.5,
    prop: "db-h",
    view: [0.6, 0.14],
    fr: [
      P([112, 160], -90, [148, 164], [148, 164], [2, -16]),
      P([112, 160], -10, [148, 164], [148, 164], [13, -3]),
      P([112, 160], -4, [148, 164], [148, 164], [3, -50]),
      P([112, 160], -10, [148, 164], [148, 164], [13, -3]),
    ],
  },
  russian: {
    m: ["obliques", "abs"],
    s: ["flexors"],
    fz: 6,
    kz: 7,
    hw: 1,
    sec: 3,
    view: [0.75, 0.22],
    fr: [-44, 44].map((tw) =>
      P([100, 158], -36, [156, 142], [156, 142], 0, {
        tw,
        a: 5,
        a2: 5,
        W: [107, 118, 4],
        W2: [107, 118, -4],
        Q: [0.2, 1, 0.4],
        Q2: [0.2, 1, -0.4],
      }),
    ),
  },
  pallof: {
    m: ["obliques", "abs"],
    s: ["shoulders", "glutes"],
    fz: 12,
    kz: 13,
    side: 1,
    prop: "band-s",
    view: [0.95, 0.16],
    fr: [
      P([118, 88], 4, F, F, 0, { W: [138, 60, 3], W2: [138, 60, -3], Q: [-0.2, 1, 0.8], Q2: [-0.2, 1, -0.8] }),
      P([118, 88], 4, F, F, 0, { W: [169, 54, 3], W2: [169, 54, -3], Q: [-0.2, 1, 0.8], Q2: [-0.2, 1, -0.8] }),
    ],
  },
  abwheel: {
    m: ["abs"],
    s: ["lats", "shoulders", "obliques", "flexors"],
    hz: 11,
    ez: 14,
    fz: 9,
    kz: 9,
    sec: 5,
    prop: "wheel",
    fr: [
      P([81, 124], 62, [48, 162], [48, 162], 0, { H: [128, 153], ...kneel }),
      P([120, 137], 74, [48, 162], [48, 162], 0, { H: [214, 153], ...kneel }),
    ],
  },
  hangleg: {
    arcf: 1,
    m: ["abs", "flexors"],
    s: ["forearms", "obliques", "quads"],
    fz: 6,
    kz: 7,
    prop: "bar-up",
    view: [0.6, 0.06],
    fr: [
      P([117, 86], 0, [102, 152], [102, 152], 0, {
        W: [118, -12, 20],
        W2: [118, -12, -20],
        Q: [-0.5, 1, 0.6],
        Q2: [-0.5, 1, -0.6],
        a: 70,
        a2: 70,
      }),
      P([111, 85], -8, [188, 78], [188, 78], 0, {
        W: [118, -12, 20],
        W2: [118, -12, -20],
        Q: [-0.5, 1, 0.6],
        Q2: [-0.5, 1, -0.6],
        a: -20,
        a2: -20,
      }),
    ],
  },
  copenhagen: {
    m: ["adductors", "obliques"],
    s: ["abs", "shoulders", "glutes"],
    side: 1,
    hold: 1,
    prop: "bench-c",
    view: [0.45, 0.14],
    axis: [140, 41],
    fr: [2, 4].map((tilt) =>
      P([100, 140], 90, [18, 140], [18, 140], 0, {
        roll: 90,
        tilt,
        a: 110,
        a2: 110,
        A: [18, 140, 4],
        A2: [22, 140, -22],
        K: [0, 1, 0],
        K2: [0, 1, 0],
        W: [104, 138, 17],
        Q: [-0.2, 0, 1],
        W2: [136, 166, -41],
        Q2: [0, 0, -1],
      }),
    ),
  },
  // ---- the whole body ----
  farmer: {
    walk: 1,
    m: ["forearms", "traps"],
    s: ["obliques", "abs", "glutes", "calves"],
    hz: 22,
    ez: 22,
    fz: 6,
    kz: 7,
    sec: 2.6,
    prop: "db-h",
    view: [0.5, 0.12],
    fr: [86, 84, 86, 84].map((y) => P([120, y], 2, F, F, [2, 50])),
  },
  burpee: {
    m: ["quads", "chest", "abs"],
    s: ["shoulders", "triceps", "glutes", "calves"],
    hz: 24,
    ez: 32,
    fz: 13,
    kz: 17,
    at: 1.5 / 5.4,
    ...beats(5.4, burpee),
  },
  hollow: {
    m: ["abs"],
    s: ["flexors", "quads"],
    hz: 11,
    ez: 12,
    fz: 5,
    kz: 5,
    hold: 1,
    fr: [
      P([122, 162], -72, [203, 146], [203, 146], 0, { H: [30, 122], a: 14, a2: 14 }),
      P([122, 162], -68, [203, 141], [203, 141], 0, { H: [32, 116], a: 10, a2: 10 }),
    ],
  },
  superman: {
    m: ["lowerback", "glutes"],
    s: ["traps", "hams", "shoulders"],
    hz: 17,
    ez: 18,
    fz: 9,
    kz: 9,
    fr: [
      P([112, 162], 88, [31, 164], [31, 164], 0, { H: [210, 163], a: 200, a2: 200 }),
      P([112, 162], 73, [32, 148], [32, 148], 0, { H: [208, 134], a: 200, a2: 200 }),
    ],
  },
  legraise: {
    arcf: 1,
    m: ["abs", "flexors"],
    s: ["quads"],
    hz: 20,
    ez: 21,
    fz: 5,
    kz: 5,
    sec: 5,
    fr: [
      P([112, 161], -90, [128, 81], [128, 81], 0, { H: [115, 166], a: -70, a2: -70 }),
      P([112, 161], -90, [191, 146], [191, 146], 0, { H: [115, 166], a: -10, a2: -10 }),
    ],
  },
  // ---- stretches and mobility ----
  hipflex: {
    m: ["flexors"],
    s: ["quads"],
    hz: 13,
    ez: 22,
    fz: 8,
    kz: 8,
    side: 1,
    hold: 1,
    ease: 1,
    fr: [
      P([104, 126], 0, [62, 166], [140, 164], [8, 40], { a: 175 }),
      P([116, 131], -4, [62, 166], [140, 164], [8, 40], { a: 175 }),
    ],
  },
  couch: {
    m: ["quads", "flexors"],
    s: [],
    hz: 11,
    ez: 22,
    fz: 9,
    kz: 9,
    side: 1,
    hold: 1,
    ease: 1,
    prop: "bench",
    fr: [
      P([108, 126], 26, [80, 132], [144, 164], [20, 34], { a: 235 }),
      P([105, 125], 0, [80, 132], [144, 164], [24, 40], { a: 235 }),
    ],
  },
  quad: {
    m: ["quads"],
    s: ["flexors"],
    fz: 9,
    kz: 9,
    hz: 16,
    ez: 18,
    side: 1,
    hold: 1,
    ease: 1,
    fr: [
      P([118, 84], 0, [112, 163], F, [2, 50]),
      P([119, 84], -6, [98, 83.5], F, [-26, 48], { r2: [6, 48], a: 200, tw: 16 }),
    ],
  },
  hamst: {
    m: ["hams"],
    s: ["calves", "lowerback"],
    hz: 13,
    ez: 17,
    fz: 7,
    kz: 8,
    hold: 1,
    ease: 1,
    fr: [
      P([90, 161], 4, [172, 163], [172, 163], [34, 36], { a: -80, a2: -80 }),
      P([90, 161], 25, [172, 163], [172, 163], [40, 18], { a: -80, a2: -80 }),
    ],
  },
  hamstand: {
    m: ["hams"],
    s: ["calves"],
    hz: 11,
    ez: 17,
    fz: 8,
    kz: 8,
    side: 1,
    hold: 1,
    ease: 1,
    prop: "bench-f",
    fr: [
      P([106, 85], 4, [178, 126], [108, 164], [28, 38], { a: -60 }),
      P([102, 86], 46, [178, 126], [108, 164], [32, 36], { a: -60 }),
    ],
  },
  fold: {
    m: ["hams", "lowerback"],
    s: ["calves"],
    hz: 10,
    ez: 13,
    fz: 9,
    kz: 9,
    hold: 1,
    ease: 1,
    fr: [P([120, 84], 2, F, F, [4, 50]), P([102, 88], 122, F, F, [-8, 49])],
  },
  calfst: {
    m: ["calves"],
    s: ["hams"],
    hz: 14,
    ez: 17,
    fz: 8,
    kz: 8,
    side: 1,
    hold: 1,
    ease: 1,
    prop: "wall",
    view: [-0.5, 0.14],
    fr: [
      P([106, 91], 10, [66, 164], [122, 164], 0, { H: [163, 58] }),
      P([110, 97], 17, [66, 164], [122, 164], 0, { H: [163, 58] }),
    ],
  },
  soleusst: {
    m: ["calves"],
    s: ["shins"],
    hz: 14,
    ez: 17,
    fz: 8,
    kz: 8,
    side: 1,
    hold: 1,
    ease: 1,
    prop: "wall",
    view: [-0.5, 0.14],
    fr: [
      P([104, 90], 4, [88, 164], [126, 164], 0, { H: [163, 60] }),
      P([102, 108], 10, [88, 164], [126, 164], 0, { H: [163, 72] }),
    ],
  },
  anklerock: {
    m: ["calves", "shins"],
    s: [],
    hz: 13,
    ez: 17,
    fz: 9,
    kz: 9,
    side: 1,
    prop: "wall",
    view: [-0.5, 0.14],
    fr: [
      P([107, 127], 8, [134, 164], [60, 166], 0, { H: [163, 86], a2: 175 }),
      P([130, 131], 5, [134, 164], [60, 166], 0, { H: [163, 88], a2: 175 }),
    ],
  },
  deepsq: {
    m: ["adductors", "glutes"],
    s: ["calves", "lowerback"],
    hz: 5,
    ez: 16,
    fz: 15,
    kz: 22,
    hold: 1,
    ease: 1,
    view: [0.8, 0.16],
    fr: [P([118, 86], 4, F, F, [18, 36]), P([92, 136], 26, F, F, [32, 18])],
  },
  pigeon: {
    m: ["glutes"],
    s: ["flexors"],
    hz: 14,
    ez: 17,
    side: 1,
    hold: 1,
    ease: 1,
    view: [0.7, 0.3],
    fr: [
      P([112, 158], 34, F, [31, 166], 0, {
        H: [160, 167],
        a: 60,
        a2: 200,
        A: [137, 166, -3],
        K: [0.45, 0.1, 0.9],
        A2: [31, 166, -9],
        K2: [0, 1, 0],
      }),
      P([112, 158], 70, F, [31, 166], 0, {
        H: [195, 167],
        a: 60,
        a2: 200,
        A: [137, 166, -3],
        K: [0.45, 0.1, 0.9],
        A2: [31, 166, -9],
        K2: [0, 1, 0],
      }),
    ],
  },
  fig4: {
    m: ["glutes"],
    s: ["adductors"],
    side: 1,
    hold: 1,
    ease: 1,
    view: [0.7, 0.3],
    fr: [
      P([116, 160], -90, F, F, 0, {
        a: -20,
        a2: 20,
        A: [126, 127, -14],
        K: [-0.1, -0.4, 1],
        A2: [160, 164, -9],
        K2: [0, -1, 0],
        W: [104, 163, 25],
        W2: [104, 163, -25],
        Q: [-1, 0, 1],
        Q2: [-1, 0, -1],
      }),
      P([116, 160], -90, F, F, 0, {
        a: -20,
        a2: 0,
        A: [93, 131, -14],
        K: [-0.2, -0.5, 1],
        A2: [126, 120, -9],
        K2: [-0.3, -1, 0],
        W: [110, 133, 3],
        W2: [110, 133, -17],
        Q: [0, 0, 1],
        Q2: [0, 0, -1],
      }),
    ],
  },
  knee: {
    m: ["glutes", "lowerback"],
    s: ["hams"],
    hz: 7,
    ez: 17,
    fz: 7,
    kz: 7,
    side: 1,
    hold: 1,
    ease: 1,
    fr: [
      P([112, 160], -90, [150, 164], [152, 164], 0, { H: [97, 146] }),
      P([112, 160], -90, [118, 106], [152, 164], 0, { H: [96, 128] }),
    ],
  },
  butterfly: {
    m: ["adductors"],
    s: ["flexors"],
    hold: 1,
    ease: 1,
    view: [1.15, 0.3],
    fr: [
      P([100, 158], 2, F, F, 0, {
        a: 30,
        a2: 30,
        A: [130, 166, 8],
        A2: [130, 166, -8],
        K: [0.3, -0.7, 1],
        K2: [0.3, -0.7, -1],
        W: [130, 158, 6],
        W2: [130, 158, -6],
        Q: [-0.2, 0, 1],
        Q2: [-0.2, 0, -1],
      }),
      P([100, 158], 22, F, F, 0, {
        a: 30,
        a2: 30,
        A: [130, 166, 8],
        A2: [130, 166, -8],
        K: [0.3, -0.1, 1],
        K2: [0.3, -0.1, -1],
        W: [132, 160, 6],
        W2: [132, 160, -6],
        Q: [-0.2, 0, 1],
        Q2: [-0.2, 0, -1],
      }),
    ],
  },
  adductor: {
    m: ["adductors"],
    s: ["hams"],
    side: 1,
    view: [0.95, 0.3],
    hz: 16,
    ez: 17,
    fr: [
      { ...fours, a: 20, A: [91, 164, 88], K: [0, -1, 0], A2: [62, 166, -9], K2: [1, 1, 0] },
      { ...fours, h: [82, 126], t: 80, a: 20, A: [91, 164, 88], K: [0, -1, 0], A2: [62, 166, -9], K2: [1, 1, 0] },
    ],
  },
  child: {
    m: ["lowerback", "lats"],
    s: ["glutes", "shoulders"],
    hz: 15,
    ez: 17,
    fz: 10,
    kz: 14,
    hold: 1,
    ease: 1,
    fr: [
      P([100, 124], 80, [67, 166], [67, 166], 0, { H: [172, 166], a: 170, a2: 170 }),
      P([71, 144], 100, [67, 166], [67, 166], 0, { H: [172, 166], a: 170, a2: 170 }),
    ],
  },
  cobra: {
    m: ["abs", "flexors"],
    s: ["chest"],
    hz: 17,
    ez: 19,
    fz: 8,
    kz: 8,
    hold: 1,
    ease: 1,
    fr: [
      P([106, 162], 84, [25, 165], [25, 165], 0, { H: [147, 167], a: 200, a2: 200 }),
      P([106, 160], 56, [25, 165], [25, 165], 0, { H: [147, 167], a: 200, a2: 200 }),
    ],
  },
  dog: {
    m: ["hams", "calves"],
    s: ["lats", "shoulders"],
    hz: 16,
    ez: 17,
    fz: 9,
    kz: 9,
    hold: 1,
    ease: 1,
    fr: [
      P([100, 124], 80, [64, 166], [64, 166], 0, { H: [170, 166], a: 80, a2: 80 }),
      P([112, 95], 130, [70, 163], [70, 163], 0, { H: [183, 166], a: 25, a2: 25 }),
    ],
  },
  lats: {
    m: ["lats"],
    s: ["shoulders", "triceps"],
    hz: 9,
    ez: 14,
    fz: 9,
    kz: 9,
    hold: 1,
    ease: 1,
    prop: "bench-f",
    fr: [
      P([84, 124], 62, [44, 166], [44, 166], 0, { H: [166, 130], a: 170, a2: 170 }),
      P([66, 128], 92, [44, 166], [44, 166], 0, { H: [166, 130], a: 170, a2: 170 }),
    ],
  },
  openrot: {
    arc: [0, 0, 1],
    m: ["traps", "obliques"],
    s: ["shoulders", "chest"],
    fz: 9,
    kz: 9,
    side: 1,
    sec: 6,
    view: [0.85, 0.2],
    fr: [
      { ...fours, tw: 0, W: [149, 165, 15], W2: [149, 165, -15], Q: [-1, 0, 0.3], Q2: [-1, 0, -0.3] },
      { ...fours, tw: 58, W: [150, 40, 22], W2: [149, 165, -15], Q: [-1, 0, 0.3], Q2: [-1, 0, -0.3] },
    ],
  },
  wgs: {
    arc: [1, 0, 0.5],
    m: ["flexors", "obliques"],
    s: ["hams", "adductors", "chest"],
    side: 1,
    sec: 7,
    view: [0.7, 0.18],
    fr: [
      P([98, 127], 66, [146, 164], [22, 154], 0, {
        tw: 0,
        a2: 72,
        A: [146, 164, 27],
        K: [1, 0, 0.5],
        A2: [22, 154, -8],
        K2: [0, 1, 0],
        W: [148, 165, 13],
        W2: [148, 166, -15],
        Q: [-1, 0, 0.3],
        Q2: [-1, 0, -0.3],
      }),
      P([98, 127], 66, [146, 164], [22, 154], 0, {
        tw: 62,
        a2: 72,
        A: [146, 164, 27],
        K: [1, 0, 0.5],
        A2: [22, 154, -8],
        K2: [0, 1, 0],
        W: [146, 38, 20],
        W2: [148, 166, -15],
        Q: [-1, 0, 0.6],
        Q2: [-1, 0, -0.3],
      }),
    ],
  },
  lyingtwist: {
    m: ["obliques", "lowerback"],
    s: ["glutes", "chest"],
    hold: 1,
    ease: 1,
    view: [0.45, 0.55],
    axis: [160, 12],
    hw: 1,
    fr: [
      P([116, 160], -90, F, F, 0, {
        roll: 0,
        tw: 0,
        a: 0,
        a2: 0,
        A: [156, 126, 7],
        A2: [156, 126, -7],
        K: [-0.4, -1, 0],
        K2: [-0.4, -1, 0],
        W: [70, 162, 66],
        W2: [70, 162, -66],
        Q: [0, 1, 0],
        Q2: [0, 1, 0],
      }),
      P([116, 160], -90, F, F, 0, {
        roll: -86,
        tw: -86,
        a: 0,
        a2: 0,
        A: [156, 126, 5],
        A2: [156, 126, -5],
        K: [-0.4, -1, 0],
        K2: [-0.4, -1, 0],
        W: [70, 162, 66],
        W2: [70, 162, -66],
        Q: [0, 1, 0],
        Q2: [0, 1, 0],
      }),
    ],
  },
  seattwist: {
    m: ["obliques", "glutes"],
    s: ["lowerback"],
    side: 1,
    hold: 1,
    ease: 1,
    view: [0.8, 0.24],
    fr: [
      P([94, 160], 0, [128, 164], [175, 163], 0, {
        tw: 0,
        a2: -80,
        A: [139, 164, -22],
        K: [0, -1, 0.45],
        A2: [175, 163, -6],
        K2: [0, -1, 0],
        W: [106, 150, 26],
        W2: [124, 112, 4],
        Q: [-1, 0, 0.4],
        Q2: [0.3, 1, 0],
      }),
      P([94, 160], -2, [128, 164], [175, 163], 0, {
        tw: 58,
        a2: -80,
        A: [139, 164, -22],
        K: [0, -1, 0.45],
        A2: [175, 163, -6],
        K2: [0, -1, 0],
        W: [64, 163, 14],
        W2: [121, 113, 24],
        Q: [-1, 0, 0.4],
        Q2: [0.05, 1, 0.6],
      }),
    ],
  },
  chest: {
    arc: 1,
    m: ["chest", "shoulders"],
    s: ["biceps"],
    hz: 6,
    ez: 16,
    fz: 9,
    kz: 9,
    hold: 1,
    ease: 1,
    view: [0.55, 0.12],
    fr: [P([120, 84], 2, F, F, [-14, 48]), P([120, 84], -5, F, F, [-36, 35])],
  },
  legswing: {
    arcf: 1,
    m: ["flexors", "hams"],
    s: ["glutes"],
    hz: 18,
    ez: 20,
    fz: 8,
    kz: 8,
    side: 1,
    sec: 2,
    fr: [P([118, 84], 14, [62, 141], F, [2, 50], { a: 75 }), P([118, 84], -8, [195, 106], F, [2, 50], { a: -60 })],
  },
  // ---- foam rolling ----
  ...rolls(P, crossed),
  // ---- gym ball and medicine ball ----
  ...balls(P, crossed, beats),
  ...inches(P, beats),
};

/** Seconds one round of the movement takes. */
export const roundOf = (m: Move) => m.sec ?? (m.ease ? 10 : m.hold ? 6 : 4);
