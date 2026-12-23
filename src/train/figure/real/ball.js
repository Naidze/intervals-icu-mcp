// The realistic athlete with a gym ball or a medicine ball (balls.ts). The poses are made for the simple figure; here
// the skin itself is brought onto the ball, whatever the size and the shape of the person, and the palms round it.
import { Vector3 } from "three";
import { GYM_R, MED_R } from "../balls.ts";

const V = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);
const square = (v, d) => v.addScaledVector(d, -v.dot(d)).normalize();

// One after the other until nothing moves any more: [what moves, onto what, which part of the body has to touch it].
// lift: the whole body, up or down; push: the whole body, away from the wall; feet, arms: only those. legs: the sides whose foot
// goes up and down with the body.
const KNEEL = { steps: [["lift", "floor", "leg"], ["arms", "ball", "fore"]], legs: "RL" }, OVER = { steps: [["lift", "ball", "seat"]], legs: "" };
export const BALLS = {
  ballcurl: { steps: [["lift", "floor", "seat"], ["feet", "ball", "low"]], legs: "" },
  balltuck: { steps: [["feet", "ball", "low"]], legs: "" },
  ballthrust: OVER, ballcrunch: OVER, ballext: OVER, ballback: OVER,
  ballwall: { steps: [["push", "ball", "seat"]], legs: "" },
  ballstir: { steps: [["arms", "ball", "fore"]], legs: "" },
  ballroll: KNEEL, ballpray: KNEEL,
};
/** The ones on their back on the floor (athlete.js RESTS). */
export const LYING = ["balldead", "mbtwist", "mbchest", "mbsitup"];

/** Half the ball's size. */
export const sizeOf = (prop) => (prop.startsWith("gball") ? GYM_R : MED_R);
/** The middle of the ball in the scene. */
export const middle = (p, prop, S) => (p.b ? V((p.b[0] - 120) * S, (171.5 - p.b[1]) * S, p.b[2] * S) : V((p.o[0] - 120) * S, sizeOf(prop) * S, p.o[1] * S));

/** How far the skin sinks into the gym ball. */
const PRESS = 1.8;
/** How far the points have to go (up, or forward for a ball behind the back) to lie on the ball. */
export function onBall(each, c, r, forward) {
  let most = -1e9;
  each((p) => {
    const x = p.x - c.x, y = p.y - c.y, z = p.z - c.z, q = Math.hypot(forward ? y : x, z);
    if (q < r * 0.9) most = Math.max(most, Math.sqrt(r * r - q * q) - (forward ? x : y));
  });
  return most < -1e8 ? 0 : most - PRESS;
}

// Both palms on the ball. `at`: where on it, from its middle (ahead, up, out), turning with the chest unless `still`. The fingers
// point away from the shoulders. A ball in the hands comes closer when the arms don't reach it.
const round = (spot, { still, point } = {}) => ({ z, at, chest, out, reach, p, prop, scale }) => {
  const s = z > 0 ? "R" : "L", o = out[s], c0 = middle(p, prop, scale), r = sizeOf(prop) * scale;
  const u = V(spot[0], spot[1], z * spot[2]).normalize(), far = c0.clone().sub(at);
  if (!still) { // ahead: the way from the shoulders to the ball
    const side = V(0, 0, z).applyQuaternion(chest), on = square(far.clone(), side), top = V().crossVectors(side, on).multiplyScalar(z);
    u.copy(side).multiplyScalar(spot[2]).addScaledVector(on, spot[0]).addScaledVector(top, spot[1]).normalize();
  }
  const hd = square(point ? V(point[0], point[1], z * point[2]) : far.clone(), u), pm = u.clone().negate();
  const to = c0.clone().addScaledVector(u, r + 2.6 * scale).addScaledVector(hd, -8.2 * scale), over = to.distanceTo(at) - (reach - 0.8);
  out.ball ||= c0.clone();
  if (over > 0 && !still) { const back = at.clone().sub(to).setLength(over); if (p.g ?? 1) out.ball.add(back.clone().multiplyScalar(0.5 * (p.g ?? 1))); to.add(back); }
  // Let go of: thrown (g), or this hand reaches away.
  const k = p.g ?? 1, gone = still ? Math.max(0, Math.min(1, (o.to.distanceTo(to) - 10 * scale) / (16 * scale))) : 0, w = Math.min(1, k * 1.6) * (1 - gone * gone * (3 - 2 * gone));
  return { to: o.to.clone().lerp(to, w), el: o.el, hd, pm };
};
// Forearms or hands laid on top of the ball: palms down on it.
const over = ({ z, at, out, p, prop, scale }) => {
  const o = out[z > 0 ? "R" : "L"], c = middle(p, prop, scale), hand = o.to.clone(), pm = c.sub(hand).normalize();
  return { to: o.to, el: o.el, pm, hd: square(V(1, 0, z * -0.12), pm) };
};
const HOLD = [4, 14, 14, 16, 18], FLAT = [-6, 8, 8, 8, 10], AROUND = [-0.1, -0.15, 1];

/** Finer points (finer.js). `headHeld` and `hug`: hands behind the head, and on the shoulders. */
export const ballFiner = (headHeld, hug) => ({
  ballcurl: () => ({ gaze: 0.62 }),
  ballthrust: () => ({ hand: hug, fingers: [10, 24, 26, 28, 30], gaze: 0.85 }),
  ballcrunch: (k) => ({ hand: hug, fingers: [10, 24, 26, 28, 30], arch: 22 - 55 * k, gaze: 0.9 }),
  ballext: (k) => ({ hand: headHeld, fingers: [10, 22, 22, 24, 28], arch: -26 + 32 * k, gaze: 0.85 }),
  ballback: (k) => ({ arch: 8 + 30 * k, gaze: 1.1 }),
  ballroll: () => ({ hand: over, fingers: FLAT }), ballpray: () => ({ hand: over, fingers: FLAT }), ballstir: () => ({ hand: over, fingers: [30, 50, 52, 54, 56] }),
  balldead: () => ({ hand: round([-1, 0.1, 0.35], { still: true, point: [0, 1, 0] }), fingers: FLAT }),
  ...Object.fromEntries("mbslam mbthrust mbtwist mbchop mbchest mblunge mbsitup".split(" ").map((id) => [id, () => ({ hand: round(AROUND), fingers: HOLD })])),
  mbpush: () => ({ hand: round([-0.1, 0.75, 0.75], { still: true, point: [1, -0.1, 0] }), fingers: HOLD }),
});
