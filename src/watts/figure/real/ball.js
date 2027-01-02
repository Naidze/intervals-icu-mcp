// The realistic athlete with a gym ball or a medicine ball (balls.ts). The poses are made for the simple figure; here
// the skin itself is brought onto the ball, whatever the size and the shape of the person, and the palms round it.
import { Quaternion, Vector3 } from "three";
import { sphere } from "./grasp.js";
import { GYM_R, MED_R } from "../balls.ts";

const V = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);
const square = (v, d) => v.addScaledVector(d, -v.dot(d)).normalize();

// One after the other until nothing moves any more: [what moves, onto what, which part of the body has to touch it].
// lift: the whole body, up or down; push: the whole body, away from the wall; feet, arms: only those; long: the hips, until the legs are straight. legs: the sides whose foot
// goes up and down with the body.
const KNEEL = {
    steps: [
      ["lift", "floor", "leg"],
      ["arms", "ball", "fore"],
    ],
    legs: "RL",
  },
  OVER = { steps: [["lift", "ball", "seat"]], legs: "" };
export const BALLS = {
  ballcurl: {
    steps: [
      ["lift", "floor", "seat"],
      ["feet", "ball", "low"],
    ],
    legs: "",
  },
  balltuck: { steps: [["feet", "ball", "low"]], legs: "" },
  ballinch: { steps: [["feet", "ball", "low"], ["long"]], legs: "" },
  ballthrust: OVER,
  ballcrunch: OVER,
  ballext: OVER,
  ballback: OVER,
  ballwall: { steps: [["push", "ball", "seat"]], legs: "" },
  ballstir: { steps: [["arms", "ball", "fore"]], legs: "" },
  ballroll: KNEEL,
  ballpray: KNEEL,
};
/** The ones on their back on the floor (athlete.js RESTS). */
export const LYING = ["balldead", "mbtwist", "mbchest", "mbsitup"];

/** Half the ball's size. */
export const sizeOf = (prop) => (prop.startsWith("gball") ? GYM_R : MED_R);
/** The middle of the ball in the scene. */
export const middle = (p, prop, S) =>
  p.b ? V((p.b[0] - 120) * S, (171.5 - p.b[1]) * S, p.b[2] * S) : V((p.o[0] - 120) * S, sizeOf(prop) * S, p.o[1] * S);

/** How far the skin sinks into the gym ball. */
const PRESS = 1.8;
/** How far the points have to go (up, or forward for a ball behind the back) to lie on the ball. */
export function onBall(each, c, r, forward) {
  let most = -1e9;
  each((p) => {
    const x = p.x - c.x,
      y = p.y - c.y,
      z = p.z - c.z,
      q = Math.hypot(forward ? y : x, z);
    if (q < r * 0.9) most = Math.max(most, Math.sqrt(r * r - q * q) - (forward ? x : y));
  });
  return most < -1e8 ? 0 : most - PRESS;
}

// Which way the forearm points with the wrist at `to`: the elbow bends towards `el`.
const forearm = (at, to, [upper, fore], el) => {
  const way = to.clone().sub(at),
    d = Math.min(way.length(), upper + fore - 0.1),
    along = (upper * upper - fore * fore + d * d) / (2 * d);
  way.normalize();
  return to
    .clone()
    .sub(at)
    .addScaledVector(way, -along)
    .addScaledVector(square(el.clone(), way), -Math.sqrt(Math.max(0, upper * upper - along * along)))
    .normalize();
};
// Both palms on the ball. `at`: where on it, from its middle (ahead, up, out), turning with the chest unless it lies `still`. The fingers
// go on where the forearm points, so the wrist stays straight, or to `point`. A ball in the hands comes closer when the
// arms don't reach it.
const round =
  (spot, { still, point, away } = {}) =>
  ({ z, at, chest, out, reach, long, p, prop, scale, grab }) => {
    const s = z > 0 ? "R" : "L",
      o = out[s],
      c0 = middle(p, prop, scale),
      r = sizeOf(prop) * scale,
      u = V(spot[0], spot[1], z * spot[2]).normalize();
    const far = c0.clone().sub(at),
      side = V(0, 0, z).applyQuaternion(chest),
      hd = point ? V(point[0], point[1], z * point[2]) : far.clone();
    let to;
    for (let n = 0; n < (point ? 1 : 6); n++) {
      if (!still) {
        // out to the side, and `spot[0]` further round the way the fingers go
        const on = square(hd.clone(), side);
        u.copy(side).multiplyScalar(spot[2]).addScaledVector(on, spot[0]).normalize();
      }
      square(hd, u);
      to = c0
        .clone()
        .addScaledVector(u, r + grab.mid - 0.25)
        .addScaledVector(hd, 1.5 - grab.along);
      if (!point) hd.lerp(forearm(at, to, long, o.el), 0.6);
    }
    square(hd, u);
    const pm = u.clone().negate(),
      lies = { to: to.clone(), hd: hd.clone(), pm: pm.clone() },
      over = to.distanceTo(at) - (reach - 0.8);
    out.ball ||= c0.clone();
    if (over > 0 && !still) {
      const back = at.clone().sub(to).setLength(over);
      if (p.g ?? 1) out.ball.add(back.clone().multiplyScalar(0.5 * (p.g ?? 1)));
      to.add(back);
    }
    // Let go of: thrown (g), or this hand reaches `away`.
    const k = p.g ?? 1,
      gone = away ? Math.max(0, Math.min(1, (o.to.distanceTo(to) - 2 * scale) / (40 * scale))) : 0,
      w = Math.min(1, k * 1.6) * (1 - gone * gone * (3 - 2 * gone));
    const now = o.to.clone().lerp(to, w);
    // Off the ball the hand goes on where the forearm points, the palm turning with it.
    if (away && w < 1) {
      const turn = new Quaternion().setFromUnitVectors(
        hd,
        hd
          .clone()
          .lerp(forearm(at, now, long, o.el), 1 - w)
          .normalize(),
      );
      hd.applyQuaternion(turn);
      pm.applyQuaternion(turn);
    }
    return { to: now, el: o.el, hd, pm, held: { key: "ball", f: sphere(c0, r), at: lies, w, wide: true } };
  };
// Forearms or hands laid on top of the ball: palms down on it.
const over = ({ z, at, out, p, prop, scale }) => {
  const o = out[z > 0 ? "R" : "L"],
    c = middle(p, prop, scale),
    hand = o.to.clone(),
    pm = c.sub(hand).normalize();
  return { to: o.to, el: o.el, pm, hd: square(V(1, 0, z * -0.12), pm) };
};
const HOLD = [4, 14, 14, 16, 18],
  FLAT = [-6, 8, 8, 8, 10],
  AROUND = [-0.12, 0, 1];

/** Finer points (finer.js). `headHeld` and `hug`: hands behind the head, and on the shoulders. */
export const ballFiner = (headHeld, hug) => ({
  ballcurl: () => ({ gaze: 0.62 }),
  ballinch: () => ({ gaze: 0.8, point: [1, 0.12] }),
  ballthrust: () => ({ hand: hug(0), fingers: [10, 24, 26, 28, 30], gaze: 0.85 }),
  ballcrunch: (k) => ({ hand: hug(0), fingers: [10, 24, 26, 28, 30], arch: 22 - 55 * k, gaze: 0.9 }),
  ballext: (k) => ({ hand: headHeld, fingers: [10, 22, 22, 24, 28], arch: -26 + 32 * k, gaze: 0.85 }),
  ballback: (k) => ({ arch: 8 + 30 * k, gaze: 1.1 }),
  ballroll: () => ({ hand: over, fingers: FLAT }),
  ballpray: () => ({ hand: over, fingers: FLAT }),
  ballstir: () => ({ hand: over, fingers: [30, 50, 52, 54, 56] }),
  balldead: () => ({ hand: round([-1, 0.1, 0.35], { still: true, away: true, point: [0, 1, 0] }), fingers: FLAT }),
  ...Object.fromEntries(
    "mbslam mbthrust mbtwist mbchop mbchest mblunge mbsitup"
      .split(" ")
      .map((id) => [id, () => ({ hand: round(AROUND), fingers: HOLD })]),
  ),
  mbpush: () => ({ hand: round([0.05, 0.72, 0.7], { still: true, point: [0.7, -0.6, 0.5] }), fingers: HOLD }),
});
