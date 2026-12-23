// Finer points of single exercises that poses.ts, made for the simple figure, doesn't say: how far the feet turn out,
// where the eyes go, how the bar sits.
import { Vector3 } from "three";
import { ballFiner } from "./ball.js";

const V = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);
const perp = (v, d) => v.clone().addScaledVector(d, -v.dot(d)).normalize();
/** How far into a stretch that is held for a while (poses.ts: `ease`), 0-1. */
const eased = (ph) => (1 - Math.cos(Math.PI * Math.min(1, ph / 0.2, (1 - ph) / 0.2))) / 2;
const squat = (stance, toes) => (k) => ({ stance, toes, knees: toes + 7 * k, arch: -5 + 1.5 * k, gaze: 0.45 });

// The dumbbell upright in front of the breastbone, the palms round its upper head.
const goblet = ({ z, chest, B, out }) => {
  const at = V(25, 5.5, 0).multiplyScalar(B.scale).applyQuaternion(chest).add(B.spine01.at);
  out.grip = { at: at.clone().add(V(0, -11.6 * B.scale, 0)), tilt: -0.12 };
  return { to: V(at.x - 6.5, at.y - 9.2, z * 6.2), el: V(-0.15, -1, z * 0.22), hd: V(0.55, 0.83, z * 0.1).normalize(), pm: V(0.05, 0.12, -z).normalize() };
};
// Overhead both palms push up under the upper head, and the dumbbell hangs down behind the neck. The upper arms stay
// still beside the head: only the elbows bend (`k`: 0-1).
const overhead = (k) => ({ z, at, out, B, long: [upper, fore] }) => {
  const S = B.scale, a = (14 + 104 * k) * (Math.PI / 180), elbow = at.clone().add(V(-0.08, 1, -z * 0.16).setLength(upper));
  const across = z * 5.5 * S - elbow.z, along = Math.sqrt(fore * fore - across * across), to = elbow.clone().add(V(-Math.sin(a) * along, Math.cos(a) * along, across));
  out.grip = { at: V(to.x - 6.5 * S, to.y - 8 * S, 0), tilt: 0 };
  return { to, el: elbow.sub(at.clone().add(to).multiplyScalar(0.5)), hd: V(-0.9, 0.25, -z * 0.25).normalize(), pm: V(0.25, 0.9, -z * 0.2).normalize() };
};

// Both hands clasped behind a thigh, `far` along it, once it's close enough to reach.
const behindThigh = (far, cross) => ({ z, B, at, out, reach, leg: [hip, knee, ankle] }) => {
  const S = B.scale, o = out[z > 0 ? "R" : "L"], th = knee.clone().sub(hip).normalize(), back = ankle.clone().sub(knee), hd = V(0, 0, -z).addScaledVector(th, 0.35).normalize();
  back.addScaledVector(th, -back.dot(th)).normalize();
  const to = hip.clone().lerp(knee, far).addScaledVector(back, (z > 0 ? 11.5 : 9.5) * S).addScaledVector(th, -z * 1.5 * S).addScaledVector(hd, -9.5 * S);
  const d = to.distanceTo(at) / reach, u = Math.max(0, Math.min(1, (1.36 - d) / 0.3)), k = u * u * (3 - 2 * u);
  // On the way there a hand goes round the leg: from its own side, or (the near one, under a crossed leg) over the belly.
  const via = to.clone().add(cross && z > 0 ? V(-34 * S, 0, 4 * S) : V(0, 0, z * 16 * S)), path = o.to.clone().lerp(via, k).lerp(via.lerp(to, k), k);
  return { to: path, el: o.el.clone().lerp(V(0.1, -0.5, z), k), hd, pm: back.negate(), k };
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
// Hugging yourself: each hand on the other shoulder. `up`: the elbows lifted off the belly (0-1).
const hug = (up) => ({ z, chest, B }) => {
  const S = B.scale, to = V(z > 0 ? 19.5 : 16.5, -1.5, -z * 5).multiplyScalar(S).applyQuaternion(chest).add(B.spine01.at);
  return { to, el: V(0.5 + up * 0.4, up - 1, z * 0.5).applyQuaternion(chest), hd: V(-0.25, 0.5, -z).applyQuaternion(chest).normalize(), pm: V(-1, 0, z * 0.25).applyQuaternion(chest).normalize() };
};

// A hand on the hip bone, the elbow out behind; `who`: which hands.
const onHip = (who) => ({ z, B, hips }) => {
  if (!who.includes(z > 0 ? "R" : "L")) return {};
  const S = B.scale, hd = V(0.72, -0.5, -z * 0.3).normalize();
  const on = V(0, 9.5, z * 19).multiplyScalar(S).applyQuaternion(B.root.R).add(hips);
  return { to: on.addScaledVector(hd, -5 * S), el: V(-1, 0.1, z * 0.9), hd: hd.applyQuaternion(B.root.R), pm: V(-0.1, -0.35, -z).normalize().applyQuaternion(B.root.R), curl: [18, 22, 24, 26, 28] };
};
// Hands rest on a straight leg in front, as far down as they reach: both on the near one, or each on its `own`.
const onLeg = (own) => ({ z, B, at, reach, leg: [hip, , ankle] }) => {
  const S = B.scale, th = ankle.clone().sub(hip).normalize(), up = V(-th.y, th.x, 0).normalize(), side = own ? 0 : 0.5;
  const hd = th.clone().addScaledVector(V(0, 0, -z), side * 0.7).normalize(), pm = up.clone().multiplyScalar(-1).addScaledVector(V(0, 0, -z), side).normalize();
  const spot = (u) => hip.clone().addScaledVector(th, u * 82 * S).addScaledVector(up, (own ? 9.5 - 3 * u + 20 * u * (1 - u) : 8.5) * S).add(V(0, 0, z * (own ? 1.5 : 4.5) * S)).addScaledVector(hd, -7 * S);
  let u = 0.8;
  while (u > 0.2 && spot(u).distanceTo(at) > reach * 0.97) u -= 0.01;
  return { to: spot(u), el: V(-0.4, 0, z), hd, pm, curl: [14, 16, 18, 20, 22] };
};
// Each hand comes over its own shin from outside and holds it just above the shoe, or as far down as it reaches.
const roundShin = ({ z, B, at, reach, leg: [hip, , ankle] }) => {
  const S = B.scale, th = ankle.clone().sub(hip).normalize(), up = V(-th.y, th.x, 0).normalize(), inside = V(0, 0, -z);
  const hd = th.clone().multiplyScalar(0.5).addScaledVector(inside, 0.8).addScaledVector(up, -0.12).normalize();
  const pm = perp(up.clone().multiplyScalar(-1).addScaledVector(inside, 0.35), hd);
  const spot = (u) => hip.clone().addScaledVector(th, u * 82 * S).addScaledVector(up, (11.7 - 2.5 * u + 12 * u * (1 - u)) * S).addScaledVector(hd, -8.5 * S);
  let u = 0.88;
  while (u > 0.2 && spot(u).distanceTo(at) > reach * 0.97) u -= 0.01;
  return { to: spot(u), el: V(-0.3, -0.8, z * 0.8), hd, pm, curl: [8, 26, 29, 32, 35] };
};
// The hand behind the back hooks under the raised foot from outside and holds its instep; the other one rests on the hip.
const POINT = 60;
const instep = (o) => {
  if (o.z < 0) return onHip("L")(o);
  const { z, B, at, out, reach, leg: [hip, knee, ankle] } = o, S = B.scale, a = POINT * (Math.PI / 180), s = ankle.clone().sub(knee).normalize(), f = knee.clone().sub(hip);
  f.addScaledVector(s, -f.dot(s)).normalize();
  const d = f.clone().multiplyScalar(Math.cos(a)).addScaledVector(s, Math.sin(a)), top = s.clone().multiplyScalar(-Math.cos(a)).addScaledVector(f, Math.sin(a));
  const hd = V(0, -0.75, -z).normalize(), pm = top.clone().multiplyScalar(-1);
  pm.addScaledVector(hd, -pm.dot(hd)).normalize();
  const to = ankle.clone().addScaledVector(d, 3.5 * S).addScaledVector(top, 5.5 * S).addScaledVector(hd, -8 * S);
  const u = Math.max(0, Math.min(1, (1.35 - to.distanceTo(at) / reach) / 0.25)), k = u * u * (3 - 2 * u);
  return { to: out.R.to.clone().lerp(to, k), el: V(-1, 0.1, 0.5), hd, pm, k, curl: [30, 62, 62, 62, 62].map((c) => 20 + (c - 20) * k) };
};

// One dumbbell, the forearm hanging straight down all the way while the elbow goes up and back past the hip (`k`: 0-1). The other
// hand flat on the bench.
const oneRow = (k) => ({ z, B, at, out, long: [upper, fore] }) => {
  const S = B.scale;
  if (z < 0) return { to: V(38 * S, (37.5 + 3.4) * S, at.z), el: V(-1, 0.2, -0.5), hd: V(1, 0, 0.12).normalize(), pm: V(0, -1, 0), curl: [-18, -3, -3, -3, -1] };
  const a = (15 + 93 * k) * (Math.PI / 180), elbow = at.clone().add(V(-Math.sin(a), -Math.cos(a), 0.12 + 0.1 * k).setLength(upper)), to = elbow.clone().add(V(0.03, -1, 0).setLength(fore * 0.998));
  out.grip = { at: to.clone().add(V(0, -9.2 * S, -3.4 * S)) };
  return { to, el: V(-1, 0.1, 0.3), hd: V(0, -1, 0), pm: V(0, 0, -1), curl: [46, 74, 76, 78, 80] };
};

// One hand a fist in front of the chest, the other one round it.
const clasped = ({ z, chest, B }) => {
  const S = B.scale, near = z > 0, hd = V(near ? 0.3 : -0.15, 0.55, near ? -0.85 : 0.85).normalize(), pm = V(-1, near ? -0.1 : 0, near ? -0.35 : -0.2);
  const to = V(near ? 27 : 31, -6, 0).multiplyScalar(S).addScaledVector(hd, -8.5 * S).applyQuaternion(chest).add(B.spine01.at);
  return { to, el: V(-0.1, -0.8, z), hd: hd.applyQuaternion(chest), pm: perp(pm.applyQuaternion(chest), hd), curl: near ? [50, 74, 76, 78, 80] : [20, 44, 46, 48, 50] };
};

const FINER = {
  // The top foot stays on the bench; only the lower shoulder gives a little.
  copenhagen: (k, ph) => ({ shrug: [0, 4 * Math.sin(Math.PI * ph) ** 2] }),
  sidelunge: () => ({ hand: clasped }), latwalk: () => ({ hand: clasped }),
  hipflex: () => ({ hand: onHip("RL") }), couch: () => ({ hand: onHip("RL") }), quad: () => ({ hand: instep, follow: "R", point: POINT }), adductor: () => ({ wide: "R" }),
  hamstand: () => ({ hand: onLeg() }), hamst: (k) => ({ hand: roundShin, own: true, arch: -40 * k, gaze: 0.85 }),
  pigeon: () => ({ el: [-0.25, 0.1, 1], follow: "R" }),
  goblet: (k) => ({ ...squat(17.7, 24)(k), hand: goblet, fingers: [48, 30, 30, 32, 36] }),
  backsquat: squat(17.7, 22), frontsquat: (k) => ({ ...squat(17.7, 24)(k), fingers: [95, 52, 56, 58, 60] }), airsquat: squat(17.7, 24), jumpsq: (k) => ({ gaze: 0.5 }),
  deepsq: (k) => ({ ...squat(19, 30)(k), hand: clasped }), russian: () => ({ hand: clasped }), situp: () => ({ hand: hug(0.75), fingers: [10, 24, 26, 28, 30] }),
  sumo: () => ({ toes: 40, gaze: 0.5 }),
  onerow: (k) => ({ hand: oneRow(k), gaze: 0.7 }), situppress: () => ({ gaze: 0.9 }),
  triext: (k) => ({ hand: overhead(k), fingers: [40, 20, 20, 22, 26] }),
  ...Object.fromEntries("gluteb bridge gmarch hamwalk".split(" ").map((id) => [id, () => ({ gaze: 0.62 })])),
  ...Object.fromEntries("child dog lats abwheel superman hollow".split(" ").map((id) => [id, () => ({ el: [-0.25, 0.1, 1] })])),
  // The elbows go back and out, above the hands.
  ...Object.fromEntries("pushup kneepush incpush".split(" ").map((id) => [id, () => ({ el: [-1, 0.8, 0.9] })])),
  burpee: () => ({ el: [-1, 0.4, 0.7] }),
  butterfly: () => ({ follow: "RL", hands: [2, 8, 0.5], fingers: [30, 45, 45, 45, 45] }), fold: () => ({ hands: [0, 4, 0], gaze: 1.05 }),
  // Up on straight arms, the chest open and the eyes to the sky.
  cobra: (k, ph) => ({ arch: 48 * eased(ph), look: -66 + 100 * eased(ph), el: [-1, 0.1, 0.35] }),
  // `cross`: how far up the other thigh the ankle lies (0-1), how far in front of it, how far out past its middle.
  fig4: () => ({ cross: [0.8, 9.5, 5], hand: behindThigh(0.55, true), fingers: [20, 34, 34, 34, 34] }),
  knee: () => ({ hand: behindThigh(0.66), fingers: [20, 34, 34, 34, 34] }),
  // On the foam roller (rolls.ts). `point`: where the fingers of a hand on the floor point (ahead, out), so it stays put as the body goes over it.
  ...Object.fromEntries("rollcalf rollham rollglute".split(" ").map((id) => [id, () => ({ point: [1, 0.45] })])),
  rollshin: () => ({ point: [1, -0.08] }),
  rollext: (k) => ({ hand: headHeld, fingers: [10, 22, 22, 24, 28], arch: -20 + 60 * k, gaze: 0.9 }),
  rollback: () => ({ hand: hug(0), fingers: [10, 24, 26, 28, 30] }),
  rolllats: () => ({ hand: onTheSide(true), shrug: [-22, 0], fingers: [0, 6, 7, 8, 10] }), rollit: () => ({ hand: onTheSide(false), fingers: [-20, 0, 0, 0, 0] }),
  rollopen: (k) => ({ hand: palmsUp, fingers: [14, 22, 24, 26, 28] }),
  // `leg`: where the thigh and the shin point, in degrees from straight down towards the front.
  legext: (k) => ({ leg: [87, -10 + 91 * k] }), legcurl: (k) => ({ leg: [-85, -94 - 96 * k] }),
  inchworm: () => ({ gaze: 0.7 }),
  dog: () => ({ el: [-0.25, 0.1, 1], gaze: 0.68 }),
  ...ballFiner(headHeld, hug),
  deadlift: () => ({ gaze: 0.6 }), rdl: () => ({ gaze: 0.75 }),
};
/** `k`: 0-1, how deep into the movement. */
export const finer = (x, ph, k) => FINER[x.id]?.(k, ph) || {};
