// The realistic athlete on a foam roller (rolls.ts): how the body is laid on it. The poses are made for the simple
// figure; here the skin itself is brought onto the roller, whatever the size and the shape of the person.
// lift: what the whole body goes up or down for. turn: then the trunk ("lean", at the hips) or the whole side-lying
// body ("tip") turns until the second thing touches. Each says where (on the
// roller or the floor), with which part (athlete.js `touch`), and for a turn how far that part is from the hips. legs: the sides whose foot comes along.
const PRONE = { lift: ["roller", "leg"], turn: ["lean", "floor", "arm", 44] };
export const ROLLS = {
  rollcalf: { lift: ["roller", "leg"], legs: "RL" },
  rollham: { lift: ["roller", "leg"], legs: "RL" },
  rollglute: { lift: ["roller", "seat"], legs: "" },
  rollquad: { ...PRONE, legs: "RL" },
  rollhip: { ...PRONE, lift: ["roller", "seat"], legs: "R" },
  rolladd: { ...PRONE, legs: "R" },
  rollit: { lift: ["roller", "leg"], turn: ["tip", "floor", "arm", 50], legs: "RL" },
  rollshin: { lift: ["roller", "leg"], legs: "RL" },
  rollback: { lift: ["roller", "seat"], legs: "" },
  rollopen: { lift: ["roller", "seat"], legs: "" },
  rolllats: { lift: ["floor", "hip"], turn: ["tip", "roller", "seat", 32], legs: "RL" },
  rollext: { lift: ["floor", "hip"], turn: ["lean", "roller", "seat", -34], legs: "" },
};

/** Half the roller's length: the long one lies along the back. */
export const lengthOf = (id) => (id === "rollopen" ? 46 : id === "rolladd" ? 16 : 22);
/** How far the skin gives way on the roller and on the floor. */
const PRESS = 1.1,
  SIT = 0.6;

/** How much higher the points have to come to lie on the roller at o (x, z). */
export function onRoller(each, id, prop, o, r, S) {
  const cx = (o[0] - 120) * S,
    cz = o[1] * S,
    R = r * S,
    half = lengthOf(id) * S,
    along = prop === "roller-x";
  let most = -1e9;
  each((p) => {
    const a = along ? p.x - cx : p.z - cz,
      q = along ? p.z - cz : p.x - cx;
    if (Math.abs(a) < half && Math.abs(q) < R) most = Math.max(most, R + Math.sqrt(R * R - q * q) - p.y);
  });
  return most < -1e8 ? 0 : most - PRESS;
}
export const onFloor = (each) => {
  let low = 1e9;
  each((p) => {
    low = Math.min(low, p.y);
  });
  return -SIT - low;
};
