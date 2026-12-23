// The inchworms: the hands walk out to a push-up position and back again. One from standing, one over the gym ball.
import { GYM_R } from "./balls.js";
import type { Beat, Move, Pose, XY } from "./poses.js";

const RAD = Math.PI / 180, FLOOR = 167;
type Make = (h: XY, t: number, f: XY, f2: XY, r: XY | 0, o?: Partial<Pose>) => Pose;
/** The body with the hands there, `x` halfway between them. */
type Over = (x: number, H: XY, H2: XY) => Pose;

/** One hand after the other along `stops`, a rest there, and back the same way. Starts at `t` seconds. */
function handWalk(over: Over, stops: number[], t: number, list: Beat[]): number {
  const at = [stops[0], stops[0]], end = stops.length - 1, still = (sec: number) => { t += sec; list.push([t, list[list.length - 1][1]]); };
  const step = (who: number, to: number) => {
    const from = at[who], H = (x: number, y: number): [XY, XY] => { const o: [XY, XY] = [[at[0], FLOOR], [at[1], FLOOR]]; o[who] = [x, y]; return o; };
    const both = (at[0] + at[1]) / 2, next = (to + at[1 - who]) / 2;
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

export const inches = (P: Make, beats: (sec: number, list: Beat[]) => Pick<Move, "sec" | "beat" | "fr">): Record<string, Move> => {
  // ---- from standing: down with straight legs ----
  const TOES = 60, stops = [94, 116, 136, 156, 174];
  // The legs lean further back the longer it gets, the arms stay straight.
  const fold: Over = (x, H, H2) => {
    const u = (x - stops[0]) / (stops[4] - stops[0]), lean = (-7 + 79 * u ** 0.85) * RAD, a = 20 + 52 * Math.min(1, Math.max(0, u * 1.6 - 0.25)), f: XY = [TOES + (a - 20) * 0.155, 164 - (a - 20) * 0.2];
    const h: XY = [f[0] + 81.5 * Math.sin(lean), f[1] - 81.5 * Math.cos(lean)], dx = x - h[0], dy = FLOOR - h[1], d = Math.hypot(dx, dy);
    // The angle at the hips between the hands and the trunk, from the three sides.
    const t = Math.atan2(dx, -dy) - Math.acos(Math.min(1, (48 * 48 + d * d - 51 * 51) / (96 * d)));
    return P(h, t / RAD, f, f, 0, { H, H2, a, a2: a });
  };
  const up = P([TOES + 2, 84], 2, [TOES, 164], [TOES, 164], 0, { H: [TOES + 8, 86], H2: [TOES + 8, 86] });
  const down = P([TOES - 5, 86], 62, [TOES, 164], [TOES, 164], 0, { H: [TOES + 30, 136], H2: [TOES + 30, 136] });
  const stand: Beat[] = [[0, up], [0.3, up], [1.1, down]], s = handWalk(fold, stops, 1.6, stand);
  stand.push([s + 0.5, down], [s + 1.3, up]);

  // ---- over the gym ball: from the hips on it to the shins on it ----
  const START = 92, WAY = 108, BALL = 42, long = [0, 1, 2, 3, 4, 5, 6].map((i) => START + (WAY * i) / 6);
  // One straight line from the shoulders over the ball to the feet. The ball goes half as far as the body rolling over it.
  const plank: Over = (x, H, H2) => {
    const u = (x - START) / WAY, ball = BALL + (x - START) / 2, neck: XY = [x + 9, 119], top = 171.5 - 2 * GYM_R - (9 - 4.5 * u), g = Math.atan2(neck[1] - top, neck[0] - ball);
    const back = (far: number): XY => [neck[0] - far * Math.cos(g), neck[1] - far * Math.sin(g)], f = back(48 + 81.5);
    return P(back(48), 90 + g / RAD, f, f, 0, { H, H2, a: 185, a2: 185, o: [ball, 0] });
  };
  const roll: Beat[] = [[0, plank(START, [START, FLOOR], [START, FLOOR])]], r = handWalk(plank, long, 0.4, roll);
  return {
    inchworm: { m: ["hams", "shoulders", "abs"], s: ["calves", "chest", "lowerback"], hz: 15, ez: 16, fz: 9, kz: 9, at: 0.5, view: [0.45, 0.14], ...beats(s + 1.4, stand) },
    ballinch: { m: ["abs", "shoulders"], s: ["chest", "glutes", "lowerback"], hz: 16, ez: 18, fz: 6, kz: 6, at: 0.5, prop: "gball", view: [0.45, 0.16], ...beats(r + 0.3, roll) },
  };
};
