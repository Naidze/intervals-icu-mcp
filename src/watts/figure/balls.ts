// The gym ball and the medicine ball: the poses of poses.ts for everything done with one. `o` in a pose is where a gym
// ball on the floor is (x, and z to you), `b` the middle of a ball anywhere else (held, thrown or against the wall).
// A ball under the body goes half as far as the body rolling over it. The realistic athlete is brought exactly onto
// the ball, and the hands round it, by real/ball.js.
import type { Beat, Move, Pose, XY, XYZ } from "./poses.js";

/** Half their thickness: a 65 cm gym ball with someone on it, and a medicine ball of about 25 cm. */
export const GYM_R = 27,
  MED_R = 11.5;
/** The middle of a medicine ball lying on the floor. */
const LOW = 171.5 - MED_R;
const RAD = Math.PI / 180;
type Make = (h: XY, t: number, f: XY, f2: XY, r: XY | 0, o?: Partial<Pose>) => Pose;
type Crossed = (h: XY, t: number) => Partial<Pose>;

/** A ball held in both hands: the wrists just behind it, the elbows down and out. */
const held = (b: XYZ, el: XYZ = [-0.4, 1, 0.5]): Partial<Pose> => ({
  b,
  g: 1,
  W: [b[0] - 6, b[1], b[2] + 11],
  W2: [b[0] - 6, b[1], b[2] - 11],
  Q: el,
  Q2: [el[0], el[1], -el[2]],
});
/** In front of the turned chest: `far` ahead of the neck, `low` down along the trunk. */
const ahead = (h: XY, t: number, tw: number, far: number, low: number): XYZ => {
  const s = Math.sin(t * RAD),
    c = Math.cos(t * RAD),
    out = far * Math.cos(tw * RAD);
  return [h[0] + (48 - low) * s + out * c, h[1] - (48 - low) * c + out * s, far * Math.sin(tw * RAD)];
};

export const balls = (
  P: Make,
  crossed: Crossed,
  beats: (sec: number, list: Beat[]) => Pick<Move, "sec" | "beat" | "fr">,
): Record<string, Move> => {
  const F: XY = [118, 164],
    kneel = { a: 200, a2: 200 };
  // Forearms or hands on top of the ball, z apart.
  const onTop = (x: number, y: number, z: number, el: XYZ, dz = 0): Partial<Pose> => ({
    W: [x, y, z + dz],
    W2: [x, y, -z + dz],
    Q: el,
    Q2: [el[0], el[1], -el[2]],
  });
  const stir = (x: number, z: number) =>
    P([98, 117], 62, [29, 157], [29, 157], 0, {
      ...onTop(163 + 2 * x, 113, 7, [-1, 1.4, 0.35], 2 * z),
      a: 75,
      a2: 75,
      o: [152 + x, z],
    });
  const dead = P([128, 160], -90, [168, 119], [168, 119], 0, {
    ...onTop(72, 112, 9, [-0.3, 0.4, 1]),
    a: -40,
    a2: -40,
    b: [99, 115, 0],
  });
  const twist = (tw: number) =>
    P([100, 158], -36, [156, 142], [156, 142], 0, {
      tw,
      a: 5,
      a2: 5,
      ...held(ahead([100, 158], -36, tw, 37, tw ? 24 : 18), [0.2, 1, 0.5]),
    });
  const lie: XY = [120, 160],
    feet: XY = [160, 164];
  const chop = (h: XY, t: number, tw: number, b: XYZ) => P(h, t, F, F, 0, { tw, ...held(b, [-0.3, 1, 0.7]) });
  // Overhead the elbows look ahead, on the way there down and ahead: so the hands don't turn round the ball.
  const UP: XYZ = [1, 0.3, 0.5],
    RISE: XYZ = [0.7, 1, 0.45],
    CHEST: XYZ = [-0.1, 1, 0.4];
  const press = (h: XY, t: number, b: XYZ, el: XYZ) => P(h, t, F, F, 0, held(b, el));
  const back = (h: XY, t: number, f2: XY, a2: number, tw: number) =>
    P(h, t, [136, 164], f2, 0, { a2, tw, ...held(ahead(h, t, tw, 36, 17)) });
  const sit = (t: number, b: XYZ, el: XYZ) => P([112, 160], t, [150, 164], [150, 164], 0, held(b, el));
  const slam = (h: XY, t: number, b: XYZ, o: Partial<Pose> = {}, el?: XYZ) =>
    P(h, t, F, F, 0, { ...held(b, el), ...o });
  const pushBall = { ...held([153, LOW, 0], [-1, 0, 0.8]), a: 75, a2: 75 };
  return {
    // ---- gym ball ----
    ballcurl: {
      m: ["hams"],
      s: ["glutes", "calves", "lowerback"],
      hz: 26,
      ez: 25,
      fz: 8,
      kz: 8,
      prop: "gball",
      view: [0.45, 0.16],
      fr: [
        P([102.6, 143], -112, [179, 113], [179, 113], 0, { H: [109, 166], a: -60, a2: -60, o: [174, 0] }),
        P([99.6, 137], -120, [139, 110], [139, 110], 0, { H: [109, 166], a: 16, a2: 16, o: [146, 0] }),
      ],
    },
    ballthrust: {
      m: ["glutes"],
      s: ["hams", "quads", "abs"],
      fz: 11,
      kz: 12,
      prop: "gball",
      view: [0.5, 0.16],
      fr: [
        P([133, 145], -42, [163, 164], [163, 164], 0, { ...crossed([133, 145], -42), o: [82, 0] }),
        P([122, 114], -84, [163, 164], [163, 164], 0, { ...crossed([122, 114], -84), o: [71, 0] }),
      ],
    },
    ballwall: {
      arc: 1,
      m: ["quads", "glutes"],
      s: ["adductors", "abs"],
      hz: 11,
      ez: 15,
      fz: 11,
      kz: 13,
      prop: "gball-wall",
      view: [0.62, 0.12],
      fr: [
        P([150, 86], 0, [173, 164], [173, 164], [12, 46], { b: [115, 80, 0] }),
        P([150, 121], 0, [173, 164], [173, 164], [46, 4], { b: [115, 97, 0] }),
      ],
    },
    balltuck: {
      m: ["abs", "flexors"],
      s: ["shoulders", "obliques", "quads"],
      hz: 18,
      ez: 20,
      fz: 7,
      kz: 7,
      prop: "gball",
      view: [0.45, 0.16],
      fr: [
        P([115, 113], 85, [33, 112], [33, 112], 0, { H: [166, 168], a: 190, a2: 190, o: [48, 0] }),
        P([126, 90], 112, [72, 114], [72, 114], 0, { H: [166, 168], a: 190, a2: 190, o: [66, 0] }),
      ],
    },
    ballstir: {
      m: ["abs", "obliques"],
      s: ["shoulders", "glutes", "lats"],
      fz: 13,
      kz: 12,
      roll: 1,
      sec: 4,
      flow: 1,
      prop: "gball",
      view: [0.6, 0.18],
      fr: [stir(3, 0), stir(0, 3), stir(-3, 0), stir(0, -3)],
    },
    ballroll: {
      m: ["abs"],
      s: ["lats", "shoulders", "obliques"],
      fz: 9,
      kz: 9,
      sec: 5,
      prop: "gball",
      view: [0.45, 0.16],
      fr: [
        P([84, 122], 28, [48, 162], [48, 162], 0, { ...onTop(133, 112, 9, [-0.4, 1, 0.4]), ...kneel, o: [141, 0] }),
        P([107, 129], 58, [48, 162], [48, 162], 0, { ...onTop(187, 112, 9, [-0.4, 1, 0.4]), ...kneel, o: [168, 0] }),
      ],
    },
    ballcrunch: {
      m: ["abs"],
      s: ["obliques"],
      fz: 12,
      kz: 13,
      prop: "gball",
      view: [0.55, 0.16],
      fr: [-90, -68].map((t) =>
        P([124, 111], t, [170, 164], [170, 164], 0, { ...crossed([124, 111], t), o: [101, 0] }),
      ),
    },
    ballext: {
      m: ["lowerback", "glutes"],
      s: ["hams", "traps"],
      fz: 12,
      kz: 11,
      prop: "gball",
      view: [0.5, 0.16],
      fr: [
        P([104, 108], 92, [38, 157], [38, 157], 0, {
          ...onTop(150, 118, 18, [0.2, 0.2, 1]),
          a: 75,
          a2: 75,
          o: [116, 0],
        }),
        P([104, 108], 60, [38, 157], [38, 157], 0, {
          ...onTop(152, 72, 18, [0.2, 0.2, 1]),
          a: 75,
          a2: 75,
          o: [116, 0],
        }),
      ],
    },
    balldead: {
      m: ["abs"],
      s: ["obliques", "flexors"],
      fz: 8,
      kz: 9,
      sec: 6,
      at: 0.25,
      prop: "gball",
      view: [0.5, 0.2],
      fr: [
        dead,
        { ...dead, f: [207, 148], a: -10, W2: [31, 150, -14], Q2: [0, 0.4, -1] },
        dead,
        { ...dead, f2: [207, 148], a2: -10, W: [31, 150, 14], Q: [0, 0.4, 1] },
      ],
      arc: 1,
    },
    ballback: {
      m: ["chest", "abs"],
      s: ["lats", "shoulders"],
      fz: 12,
      kz: 13,
      hold: 1,
      ease: 1,
      arc: 1,
      prop: "gball",
      view: [0.5, 0.16],
      fr: [
        P([128, 118], -70, [168, 164], [168, 164], 0, { ...onTop(100, 70, 14, [0.4, -0.4, 1]), o: [101, 0] }),
        P([126, 113], -88, [168, 164], [168, 164], 0, { ...onTop(28, 128, 17, [0.3, -0.6, 1]), o: [102, 0] }),
      ],
    },
    ballpray: {
      m: ["lats"],
      s: ["shoulders", "traps", "chest"],
      fz: 10,
      kz: 11,
      hold: 1,
      ease: 1,
      prop: "gball",
      view: [0.45, 0.16],
      fr: [
        P([88, 125], 38, [52, 162], [52, 162], 0, { ...onTop(143, 112, 9, [-0.4, 1, 0.4]), ...kneel, o: [156, 0] }),
        P([73, 131], 76, [52, 162], [52, 162], 0, { ...onTop(178, 113, 9, [-0.3, 1, 0.5]), ...kneel, o: [174, 0] }),
      ],
    },
    // ---- medicine ball ----
    // Up on the toes, then everything at once: the ball is on the floor a fifth of a second later and hops once.
    mbslam: {
      m: ["abs", "lats", "shoulders"],
      s: ["glutes", "quads", "triceps"],
      fz: 15,
      kz: 16,
      at: 0.95 / 3.1,
      prop: "mball",
      view: [0.5, 0.12],
      ...beats(3.1, [
        [0, slam([120, 84], 3, [150, 58, 0], {}, CHEST)],
        [0.4, slam([121, 82], -2, [156, 10, 0], {}, RISE)],
        [0.8, slam([123, 77], -9, [128, -44, 0], { f: [118, 159], f2: [118, 159], a: 46, a2: 46 }, UP)],
        [1.02, slam([123, 76], -11, [121, -46, 0], { f: [118, 158], f2: [118, 158], a: 50, a2: 50 }, UP)],
        [1.13, slam([116, 84], 12, [166, 12, 0], { f: [118, 162], f2: [118, 162], a: 30, a2: 30 }, RISE)],
        [1.21, slam([107, 97], 40, [178, 84, 0], { g: 0.7 })],
        [1.29, slam([98, 112], 60, [172, LOW, 0], { g: 0, W: [148, 128, 15], W2: [148, 128, -15] })],
        [1.43, slam([95, 118], 66, [170, LOW - 13, 0], { g: 0, W: [122, 138, 21], W2: [122, 138, -21] })],
        [1.6, slam([95, 119], 63, [168, LOW, 0], { g: 0, W: [130, 136, 19], W2: [130, 136, -19] })],
        [2.05, slam([92, 126], 56, [162, LOW, 0])],
        [2.25, slam([93, 124], 54, [161, LOW - 3, 0])],
        [2.7, slam([108, 100], 28, [152, 104, 0])],
      ]),
    },
    mbthrust: {
      m: ["quads", "glutes", "shoulders"],
      s: ["triceps", "abs", "adductors"],
      fz: 14,
      kz: 17,
      sec: 4.5,
      flow: 1,
      prop: "mball",
      view: [0.6, 0.12],
      at: 0,
      fr: [
        press([93, 128], 24, [136, 92, 0], CHEST),
        press([120, 84], 2, [147, 48, 0], CHEST),
        press([120, 84], 0, [148, 8, 0], RISE),
        press([120, 84], 0, [127, -42, 0], UP),
        press([120, 84], 0, [148, 8, 0], RISE),
        press([120, 84], 2, [147, 48, 0], CHEST),
      ],
    },
    mbtwist: {
      m: ["obliques", "abs"],
      s: ["flexors"],
      fz: 6,
      kz: 7,
      sec: 3.4,
      flow: 1,
      at: 0.25,
      prop: "mball",
      view: [0.75, 0.22],
      fr: [twist(0), twist(50), twist(0), twist(-50)],
    },
    mbchop: {
      m: ["obliques", "abs"],
      s: ["shoulders", "glutes", "quads"],
      fz: 17,
      kz: 17,
      side: 1,
      sec: 3.4,
      flow: 1,
      at: 0,
      prop: "mball",
      view: [0.95, 0.12],
      fr: [
        chop([120, 86], 0, 38, [146, 14, 27]),
        chop([114, 93], 14, 0, [177, 58, 2]),
        chop([102, 111], 34, -34, [146, 116, -30]),
        chop([114, 93], 14, 0, [177, 62, 2]),
      ],
    },
    mbchest: {
      m: ["chest", "triceps"],
      s: ["shoulders"],
      fz: 10,
      kz: 10,
      sec: 3,
      flow: 1,
      at: 0.25,
      prop: "mball",
      view: [0.55, 0.2],
      fr: [
        P(lie, -90, feet, feet, 0, held([86, 130, 0], [0.2, 0.6, 1])),
        P(lie, -90, feet, feet, 0, held([80, 100, 0], [0.2, 0.6, 1])),
        P(lie, -90, feet, feet, 0, { ...held([79, 104, 0], [0.2, 0.6, 1]), b: [79, 52, 0], g: 0 }),
        P(lie, -90, feet, feet, 0, held([80, 100, 0], [0.2, 0.6, 1])),
      ],
    },
    mblunge: {
      m: ["quads", "glutes", "obliques"],
      s: ["hams", "adductors", "abs"],
      fz: 8,
      kz: 8,
      side: 1,
      sec: 5,
      flow: 1,
      at: 0.5,
      prop: "mball",
      view: [0.75, 0.14],
      fr: [
        back([133, 84], 2, [131, 164], 20, 0),
        back([121, 98], 4, [98, 149], 48, 0),
        back([104, 124], 5, [70, 158], 60, 0),
        back([104, 124], 5, [70, 158], 60, 42),
        back([104, 124], 5, [70, 158], 60, 0),
        back([121, 98], 4, [98, 149], 48, 0),
      ],
    },
    mbpush: {
      m: ["chest", "triceps"],
      s: ["shoulders", "abs"],
      fz: 9,
      kz: 9,
      prop: "mball",
      view: [0.5, 0.16],
      fr: [
        P([110.5, 122.5], 66.5, [37, 157], [37, 157], 0, pushBall),
        P([117, 141], 78, [37, 157], [37, 157], 0, pushBall),
      ],
    },
    mbsitup: {
      m: ["abs", "flexors"],
      s: ["obliques", "shoulders"],
      fz: 10,
      kz: 11,
      sec: 5,
      flow: 1,
      at: 0.5,
      prop: "mball",
      view: [0.5, 0.16],
      fr: [
        sit(-90, [8, LOW, 0], [0.2, -0.6, 1]),
        sit(-76, [44, 92, 0], [0.3, -0.4, 1]),
        sit(-40, [104, 66, 0], [0.2, 0.6, 1]),
        sit(-6, [152, 82, 0], [0, 1, 0.6]),
        sit(-40, [104, 66, 0], [0.2, 0.6, 1]),
        sit(-76, [44, 92, 0], [0.3, -0.4, 1]),
      ],
    },
  };
};
