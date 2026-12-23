// Finer points of single exercises that poses.ts, made for the simple figure, doesn't say: how far the feet turn out,
// where the eyes go, how the bar sits.
import { Vector3 } from "three";
import { ballFiner } from "./ball.js";

const V = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);
const squat = (stance, toes) => (k) => ({ stance, toes, knees: toes + 7 * k, arch: -5 + 1.5 * k, gaze: 0.45 });

// The dumbbell upright in front of the breastbone, the palms round its upper head.
const goblet = ({ z, chest, B, out }) => {
  const at = V(25, 5.5, 0).multiplyScalar(B.scale).applyQuaternion(chest).add(B.spine01.at);
  out.grip = { at: at.clone().add(V(0, -11.6 * B.scale, 0)), tilt: -0.12 };
  return { to: V(at.x - 6.5, at.y - 9.2, z * 6.2), el: V(-0.15, -1, z * 0.22), hd: V(0.55, 0.83, z * 0.1).normalize(), pm: V(0.05, 0.12, -z).normalize() };
};
// Overhead both palms push up under the upper head, and the dumbbell hangs down behind the neck.
const overhead = (S) => ({ z, at, out }) => {
  const o = out[z > 0 ? "R" : "L"], g = o.to.clone().setZ(0);
  out.grip = { at: g.clone().add(V(-6.5 * S, -8 * S, 0)), tilt: 0 };
  return { to: g.add(V(0, 0, z * 5.5 * S)), el: o.el, hd: V(-0.9, 0.25, -z * 0.25).normalize(), pm: V(0.25, 0.9, -z * 0.2).normalize() };
};

// Both hands clasped behind the near thigh, once it's close enough to reach.
const behindThigh = ({ z, B, at, out, reach, leg: [hip, knee, ankle] }) => {
  const S = B.scale, o = out[z > 0 ? "R" : "L"], th = knee.clone().sub(hip).normalize(), back = ankle.clone().sub(knee), hd = V(0, 0, -z).addScaledVector(th, 0.35).normalize();
  back.addScaledVector(th, -back.dot(th)).normalize();
  const to = hip.clone().lerp(knee, 0.66).addScaledVector(back, (z > 0 ? 11.5 : 9.5) * S).addScaledVector(th, -z * 1.5 * S).addScaledVector(hd, -9.5 * S);
  const d = to.distanceTo(at) / reach, u = Math.max(0, Math.min(1, (1.3 - d) / 0.35)), k = u * u * (3 - 2 * u);
  return { to: o.to.clone().lerp(to, k), el: o.el.clone().lerp(V(0.1, -0.5, z), k), hd, pm: back.negate(), k };
};

// Hands behind the head, holding it wherever it goes. The elbows out to the sides.
const headHeld = ({ z, chest, B }) => {
  const S = B.scale, q = B.head.R, to = V(-9.5, 5, z * 11.5).multiplyScalar(S).applyQuaternion(q).add(B.head.at), hd = V(-0.12, 0.3, -z).normalize(), pm = V(1, 0, -z * 0.12);
  return { to, el: V(0.25, 0.35, z).applyQuaternion(chest), hd: hd.clone().applyQuaternion(q), pm: pm.addScaledVector(hd, -pm.dot(hd)).normalize().applyQuaternion(q) };
};
// Lying with the arms out: the backs of the hands towards the floor.
const palmsUp = ({ z, at, out }) => {
  const o = out[z > 0 ? "R" : "L"], hd = o.to.clone().sub(at).normalize(), pm = V(0.45, 1, 0);
  return { to: o.to, el: o.el, hd, pm: pm.addScaledVector(hd, -pm.dot(hd)).normalize() };
};

// Side-on over the roller: the upper hand on the hip. The lower one flat on the floor, or for `rolllats` the arm lies long, palm up.
const onTheSide = (long) => ({ z, at, out, up, M, B, hips }) => {
  if (z < 0) { // the upper hand on the hip
    const to = hips.clone().add(V(9, 1, -19).multiplyScalar(B.scale));
    return { to, el: V(0.1, 0.6, -1), hd: V(-1, -0.12, 0.05).normalize(), pm: V(0, 0, 1) };
  }
  const o = out[z > 0 ? "R" : "L"], reach = long, to = o.to.clone(), pm = up.clone().multiplyScalar(reach ? 1 : -1);
  to.addScaledVector(up, (reach ? 5 : 2.9) - to.clone().applyMatrix4(M).y);
  const hd = reach ? to.clone().sub(at) : V(0.25, -1, 0);
  return { to, el: o.el, hd: hd.addScaledVector(up, -hd.dot(up) * (reach ? 0.6 : 1)).normalize(), pm: pm.addScaledVector(hd, -pm.dot(hd)).normalize() };
};
// Hugging yourself: each hand on the other shoulder.
const hug = ({ z, chest, B }) => {
  const S = B.scale, to = V(z > 0 ? 19.5 : 16.5, -1.5, -z * 5).multiplyScalar(S).applyQuaternion(chest).add(B.spine01.at);
  return { to, el: V(0.5, -1, z * 0.5).applyQuaternion(chest), hd: V(-0.25, 0.5, -z).applyQuaternion(chest).normalize(), pm: V(-1, 0, z * 0.25).applyQuaternion(chest).normalize() };
};

const FINER = {
  goblet: (k) => ({ ...squat(17.7, 24)(k), hand: goblet, fingers: [48, 30, 30, 32, 36] }),
  backsquat: squat(17.7, 22), frontsquat: squat(17.7, 24), airsquat: squat(17.7, 24), jumpsq: (k) => ({ gaze: 0.5 }),
  deepsq: squat(19, 30),
  sumo: () => ({ toes: 40, gaze: 0.5 }),
  triext: () => ({ hand: overhead(1), fingers: [40, 20, 20, 22, 26] }),
  ...Object.fromEntries("gluteb bridge gmarch hamwalk".split(" ").map((id) => [id, () => ({ gaze: 0.62 })])),
  ...Object.fromEntries("child dog pigeon lats abwheel superman hollow".split(" ").map((id) => [id, () => ({ el: [-0.25, 0.1, 1] })])),
  burpee: () => ({ el: [-1, 0, 0.45] }),
  butterfly: () => ({ hands: [2, 8, 0.5], fingers: [30, 45, 45, 45, 45] }), fold: () => ({ hands: [0, 4, 0] }),
  knee: () => ({ hand: behindThigh, fingers: [20, 34, 34, 34, 34] }),
  // On the foam roller (rolls.ts). `point`: where the fingers of a hand on the floor point (ahead, out), so it stays put as the body goes over it.
  ...Object.fromEntries("rollcalf rollham rollglute".split(" ").map((id) => [id, () => ({ point: [1, 0.45] })])),
  rollshin: () => ({ point: [1, -0.08] }),
  rollext: (k) => ({ hand: headHeld, fingers: [10, 22, 22, 24, 28], arch: -20 + 60 * k, gaze: 0.9 }),
  rollback: () => ({ hand: hug, fingers: [10, 24, 26, 28, 30] }),
  rolllats: () => ({ hand: onTheSide(true), shrug: [-22, 0], fingers: [0, 6, 7, 8, 10] }), rollit: () => ({ hand: onTheSide(false), fingers: [-20, 0, 0, 0, 0] }),
  rollopen: (k) => ({ hand: palmsUp, fingers: [14, 22, 24, 26, 28] }),
  // `leg`: where the thigh and the shin point, in degrees from straight down towards the front.
  legext: (k) => ({ leg: [87, -10 + 91 * k] }), legcurl: (k) => ({ leg: [-85, -94 - 96 * k] }),
  dog: () => ({ el: [-0.25, 0.1, 1], gaze: 0.68 }),
  ...ballFiner(headHeld, hug),
  deadlift: () => ({ gaze: 0.6 }), rdl: () => ({ gaze: 0.75 }),
};
/** `k`: 0-1, how deep into the movement. */
export const finer = (x, ph, k) => FINER[x.id]?.(k, ph) || {};
