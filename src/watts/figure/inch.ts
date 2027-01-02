// The inchworms. From standing the hands walk out to a push-up position and back again. With the toes on the gym ball the hands
// stay: the hips go up, pull the ball in, and come down again.
import { GYM_R } from "./balls.js";
import type { Beat, Move, Pose, XY } from "./poses.js";

const RAD = Math.PI / 180,
  FLOOR = 167;
type Make = (h: XY, t: number, f: XY, f2: XY, r: XY | 0, o?: Partial<Pose>) => Pose;
/** The body with the hands there, `x` halfway between them. */
type Over = (x: number, H: XY, H2: XY) => Pose;

/** One hand after the other along `stops`, a rest there, and back the same way. Starts at `t` seconds. */
function handWalk(over: Over, stops: number[], t: number, list: Beat[]): number {
  const at = [stops[0], stops[0]],
    end = stops.length - 1,
    still = (sec: number) => {
      t += sec;
      list.push([t, list[list.length - 1][1]]);
    };
  const step = (who: number, to: number) => {
    const from = at[who],
      H = (x: number, y: number): [XY, XY] => {
        const o: [XY, XY] = [
          [at[0], FLOOR],
          [at[1], FLOOR],
        ];
        o[who] = [x, y];
        return o;
      };
    const both = (at[0] + at[1]) / 2,
      next = (to + at[1 - who]) / 2;
    list.push([t + 0.2, over((both + next) / 2, ...H((from + to) / 2, FLOOR - 13))]);
    at[who] = to;
    list.push([t + 0.4, over(next, ...H(to, FLOOR))]);
    t += 0.4;
    still(0.06);
  };
  list.push([t, over(stops[0], [stops[0], FLOOR], [stops[0], FLOOR])]);
  still(0.1);
  // Near, far, near, far; the last one comes beside the other.
  for (let i = 1; i <= end + 1; i++) step((i + 1) % 2, stops[Math.min(i, end)]);
  still(0.5);
  for (let i = end - 1; i >= -1; i--) step((end - 1 - i) % 2, stops[Math.max(i, 0)]);
  return t;
}

export const inches = (
  P: Make,
  beats: (sec: number, list: Beat[]) => Pick<Move, "sec" | "beat" | "fr">,
): Record<string, Move> => {
  // ---- from standing: down with straight legs ----
  const TOES = 60,
    stops = [94, 116, 136, 156, 174];
  // The legs lean further back the longer it gets, the arms stay straight.
  const fold: Over = (x, H, H2) => {
    const u = (x - stops[0]) / (stops[4] - stops[0]),
      lean = (-7 + 79 * u ** 0.85) * RAD,
      a = 20 + 52 * Math.min(1, Math.max(0, u * 1.6 - 0.25)),
      f: XY = [TOES + (a - 20) * 0.155, 164 - (a - 20) * 0.2];
    const h: XY = [f[0] + 81.5 * Math.sin(lean), f[1] - 81.5 * Math.cos(lean)],
      dx = x - h[0],
      dy = FLOOR - h[1],
      d = Math.hypot(dx, dy);
    // The angle at the hips between the hands and the trunk, from the three sides.
    const t = Math.atan2(dx, -dy) - Math.acos(Math.min(1, (48 * 48 + d * d - 51 * 51) / (96 * d)));
    return P(h, t / RAD, f, f, 0, { H, H2, a, a2: a });
  };
  const up = P([TOES + 2, 84], 2, [TOES, 164], [TOES, 164], 0, { H: [TOES + 8, 86], H2: [TOES + 8, 86] });
  const down = P([TOES - 5, 86], 62, [TOES, 164], [TOES, 164], 0, { H: [TOES + 30, 136], H2: [TOES + 30, 136] });
  const stand: Beat[] = [
      [0, up],
      [0.3, up],
      [1.1, down],
    ],
    s = handWalk(fold, stops, 1.6, stand);
  stand.push([s + 0.5, down], [s + 1.3, up]);

  // ---- toes on the gym ball ----
  const HAND = 150,
    ANKLE = 30,
    IN = 46,
    AHEAD = 5,
    up0 = 171.5 - 2 * GYM_R - 14.5; // IN: how far the ball comes in
  const LEG = 81.5,
    flat = Math.hypot(HAND - ANKLE, FLOOR - up0),
    high = flat - Math.hypot(HAND - ANKLE - IN, FLOOR - up0);
  // The nearer the hands and the feet, the higher the hips: legs and arms stay straight, so two circles say where they are.
  const pike = (ankle: number): Pose => {
    const H: XY = [HAND, FLOOR],
      x = HAND,
      dx = x - ankle,
      dy = FLOOR - up0,
      d = Math.hypot(dx, dy),
      u = (flat - d) / high,
      reach = 67 + 24 * u,
      along = (LEG * LEG - reach * reach + d * d) / (2 * d),
      out = Math.sqrt(LEG * LEG - along * along);
    const h: XY = [ankle + (dx * along + dy * out) / d, up0 + (dy * along - dx * out) / d],
      [a, b] = [x - h[0], FLOOR - h[1]],
      q = Math.hypot(a, b);
    // The hips pass over the hands: the angle goes on past half a turn there, it doesn't start again from the other side.
    const to = Math.atan2(a, -b),
      t = (to < 0 ? to + 2 * Math.PI : to) - Math.acos(Math.min(1, (48 * 48 + q * q - 50 * 50) / (96 * q))),
      foot = 75 - 12 * u;
    return P(h, t / RAD, [ankle, up0], [ankle, up0], 0, { H, H2: H, a: foot, a2: foot, o: [ankle + AHEAD, 0] });
  };
  const REST = 0.3,
    UP = 1.6,
    HOLD = 0.4,
    trip: Beat[] = [[0, pike(ANKLE)]];
  // Up, a moment there, and down; in small steps, so the legs stay straight on the way.
  const way = (t: number, from: number, to: number) => {
    for (let i = 0; i <= 8; i++)
      trip.push([t + (UP * i) / 8, pike(from + ((to - from) * (1 - Math.cos((Math.PI * i) / 8))) / 2)]);
  };
  way(REST, ANKLE, ANKLE + IN);
  way(REST + UP + HOLD, ANKLE + IN, ANKLE);
  const r = 2 * (REST + UP) + HOLD;
  return {
    inchworm: {
      m: ["hams", "shoulders", "abs"],
      s: ["calves", "chest", "lowerback"],
      hz: 15,
      ez: 16,
      fz: 9,
      kz: 9,
      at: 0.5,
      view: [0.45, 0.14],
      ...beats(s + 1.4, stand),
    },
    ballinch: {
      m: ["abs", "shoulders"],
      s: ["flexors", "hams", "chest"],
      hz: 16,
      ez: 18,
      fz: 6,
      kz: 6,
      at: 0.5,
      prop: "gball",
      view: [0.45, 0.16],
      ...beats(r, trip),
    },
  };
};
