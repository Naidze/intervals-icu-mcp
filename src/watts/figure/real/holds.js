// What the hands do: round a bar or a handle, flat on the floor, a bench or a wall, or free. poses.ts says about where
// each hand is; here the palm is laid exactly on what it holds, and the body follows a hand that carries it.
import { Vector3 } from "three";
import { cylinder } from "./grasp.js";

const V = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);
const step = (a, b, x) => {
  const u = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return u * u * (3 - 2 * u);
};
const perp = (v, d) => v.clone().addScaledVector(d, -v.dot(d)).normalize();
const X = V(1, 0, 0),
  Y = V(0, 1, 0),
  Z = V(0, 0, 1);

/** Free hands, a fist round something `r` thick, a flat hand. Degrees per finger, thumb first. */
const FREE = [12, 25, 28, 30, 32],
  FLAT = [-18, -3, -3, -3, -1],
  FIST = [46, 74, 76, 78, 80];

// The axis a hand closes round, and which way the palm looks (-1 overhand, 1 underhand; "in": palms to each other).
const GRIP = {
  "bar-h": [Z, -1],
  "bar-hip": [Z, -1],
  "bar-sh": [Z, -1],
  "bar-fr": [Z, -1],
  "bar-up": [Z, -1],
  "bench-p": [Z, -1],
  "pull-m": [Z, -1],
  wheel: [Z, -1],
  kb: [Z, -1],
  "db-h": [X, "in"],
  "db-z": [Z, 1],
  dip: [X, "in"],
  "band-p": [Y, "in"],
  "band-s": [Y, "in"],
  "band-h": [Y, "in"],
  "row-m": [Y, "in"],
  "press-m": [X, "in"],
  "ext-m": [X, "in"],
  "curl-m": [X, "in"],
};
const OWN = { chinup: [Z, 1], press: [Z, -1], floorpress: [Z, -1], situppress: [Z, -1], dbrdl: [Z, -1] };
/** How thick what they hold is (props.js), from the middle out. */
const THICK = {
  "bar-up": 1.5,
  dip: 2,
  "db-h": 1.7,
  "db-z": 1.7,
  kb: 1.6,
  wheel: 1.5,
  "band-p": 1.1,
  "band-s": 1.1,
  "band-h": 1.1,
};
/** Both hands on one bar, so they stay level. */
const ONE_BAR = new Set([
  "bar-h",
  "bar-hip",
  "bar-sh",
  "bar-fr",
  "bar-up",
  "bench-p",
  "pull-m",
  "wheel",
  "kb",
  "band-s",
  "row-m",
]);
/** How much higher the pull-up bar is than in the simple figure's poses: room for arms at full length. */
export const BAR_UP = 22;
/** At the top of a pull-up: how far the wrists are above the shoulders. */
const TOP = 6;
/** Things that stand still: the body comes to them. */
const FIXED = new Set(["bar-up", "dip"]);
// Hands near the floor that don't lean on it.
const NOT_FLOOR = new Set(["butterfly", "hamst", "hollow", "fold", "russian"]);
/** Hands that carry the body. */
const BEARS = new Set(
  "pushup kneepush incpush plank sideplank copenhagen birddog bear mclimb burpee inchworm ballinch adductor cobra dog calf calf2 calfst soleus soleusst anklerock balltuck wgs openrot child pigeon rollshin".split(
    " ",
  ),
);

/** On their knees, or the hips lie: the trunk bends down to the hands, the hips stay. */
const BENDS = new Set(
  "birddog bear mclimb adductor cobra dog wgs openrot child pigeon rollshin onerow abwheel".split(" "),
);

/** Arms stretched out ahead along the floor: how much of the arms' extra length goes ahead. */
const REACHES = { child: 2.8, dog: 2.8, lats: 2.8, pigeon: 1.6 };

export function holds({
  x,
  ph,
  j,
  p,
  B,
  rest,
  scale,
  world,
  chest,
  hips,
  M,
  ik,
  trunk,
  tip,
  fit,
  more = {},
  ahead,
  aside,
}) {
  const id = x.id,
    prop = x.prop,
    side = {},
    legs = V(),
    inv = M.clone().invert();
  const at = (s) => B["upperarm01." + s].at;
  const joint = (s) => (s === "R" ? j.near : j.far);
  const natural = (s) => {
    const o = joint(s),
      r = rest[s],
      reach = (r.a1 + r.a2) / 52;
    const to = V(...o.wrist.map((v, i) => (v - o.shoulder[i]) * reach)).add(at(s));
    // Shoulders are wider than the simple figure's: hands that meet in the middle still do.
    const across = Z.clone().applyQuaternion(chest).multiplyScalar(r.z),
      app = Math.abs(across.dot(V(...o.shoulder.map((v, i) => v - j.neck[i])))) || 15,
      real = at(s).clone().sub(B.spine01.at).dot(across);
    const w = across.dot(V(...o.wrist.map((v, i) => v - j.neck[i])));
    if (w < app) to.addScaledVector(across, w + (real - app) * Math.max(0, w / app) ** 2 - (real + (w - app) * reach));
    return { to, el: V(...o.elbow.map((v, i) => v - (o.shoulder[i] + o.wrist[i]) / 2)) };
  };
  const both = (f) => {
    for (const s of ["R", "L"]) f(s, rest[s], rest[s].z);
  };
  const arm = (s, to, el) => {
    const r = rest[s],
      a = ik(at(s), to, r.a1, r.a2, el);
    return { ...a, fo: a.end.clone().sub(a.mid).normalize() };
  };
  const bend = (limit = 1.2) => {
    let all = 0;
    for (let n = 0; n < 12; n++) {
      let most = 0.05,
        by = 0;
      both((s, r) => {
        const v = side[s].to.clone().sub(at(s)),
          over = (v.length() - (r.a1 + r.a2 - 0.6)) * (side[s].load ?? 1);
        if (over <= most) return;
        const t = Z.clone().cross(at(s).clone().sub(hips)),
          g = v.normalize().dot(t);
        most = over;
        by = Math.max(-0.12, Math.min(0.12, (over * g) / Math.max(g * g, 60)));
      });
      by = Math.max(-limit, Math.min(limit, all + by)) - all;
      if (Math.abs(by) < 1e-4) return;
      all += by;
      tip(by);
    }
  };
  // The hips move until every loaded hand can reach.
  const follow = (free) => {
    for (let n = 0; n < 4; n++) {
      const pull = V();
      let most = 0.05;
      both((s, r) => {
        const v = side[s].to.clone().sub(at(s)),
          over = (v.length() - (r.a1 + r.a2 - 0.6)) * (side[s].load ?? 1);
        if (over > most) {
          most = over;
          pull.copy(v).setLength(over);
        }
      });
      if (!pull.lengthSq()) return;
      hips.add(pull);
      if (free) legs.add(pull);
      trunk();
    }
  };
  const up = V(0, 1, 0).transformDirection(inv);
  both((s, r, z) => {
    side[s] = { ...natural(s), curl: fit.fingers || FREE, free: !fit.fingers && !GRIP[prop] && !fit.hand ? 1 : 0 };
    // An arm that hangs hangs nearly straight, the elbow behind it and not out to the side.
    if (side[s].free && !fit.el && !x.axis) {
      const o = side[s],
        v = o.to.clone().sub(at(s)),
        l = v.length(),
        most = r.a1 + r.a2,
        hangs = step(0.8, 0.96, -v.y / l) * step(0.86, 0.94, l / most);
      v.setLength(l + (most * 0.988 - l) * hangs * 0.7);
      o.to.copy(at(s)).add(v);
      o.el.lerp(V(-1, 0, z * 0.3).multiplyScalar(Math.max(6, o.el.length())), hangs);
    }
    if (fit.hands) side[s].to.add(V(fit.hands[0], fit.hands[1], z * fit.hands[2]).multiplyScalar(scale));
    if (more.arms) side[s].to.y += more.arms;
    if (fit.el) side[s].el = V(fit.el[0], fit.el[1], z * fit.el[2]);
    if (prop === "bar-sh") side[s].el = V(-0.5, -1, z * 0.6);
    if (prop === "bar-fr") side[s].el = V(1, -1, z * 0.12).applyQuaternion(chest);
  });
  if (fit.hand) {
    const set = () =>
      both((s, r, z) =>
        Object.assign(
          side[s],
          fit.hand({
            z,
            p,
            prop,
            scale,
            chest,
            B,
            up,
            M,
            hips,
            at: at(s),
            out: side,
            reach: r.a1 + r.a2,
            grab: r.grab,
            long: [r.a1, r.a2],
            leg: ["hip", "knee", "ankle"].map((n) =>
              world((fit.cross || (fit.own && s === "L") ? j.far : j.near)[n])
                .add(hips)
                .sub(world(j.hips)),
            ),
          }),
        ),
      );
    set();
    if (id === "onerow") {
      side.R.load = 0;
      bend();
      set();
    }
    return { side, legs, up, grip: side.grip, ball: side.ball };
  }

  // ---- round a bar or a handle ----
  const g = OWN[id] || GRIP[prop];
  if (g) {
    const [axis, way] = g,
      grip = {},
      thick = (THICK[prop] || 1.4) * scale,
      { along, depth } = rest.R.grab,
      off = depth + thick - 0.2;
    const dumb = prop === "db-h" || prop === "db-z";
    const hand = (s, z, fo) => {
      const hd = prop === "bar-fr" ? V(-0.97, 0.24, 0) : perp(fo, axis),
        pm = V()
          .crossVectors(axis, hd)
          .multiplyScalar(way === "in" ? z : way);
      return { hd, pm };
    };
    const from = (s, z, a) => {
      const { hd, pm } = hand(s, z, a.fo);
      return a.end.clone().addScaledVector(hd, along).addScaledVector(pm, off);
    };
    both((s, r, z) => (grip[s] = from(s, z, arm(s, side[s].to, side[s].el))));
    const neck = B.neck01.at.copy(B.neck01.h).sub(B.spine01.h).applyQuaternion(chest).add(B.spine01.at);
    const near = (x0, y0) => V(x0, y0, 0).multiplyScalar(scale).applyQuaternion(chest).add(neck);
    if (FIXED.has(prop))
      both((s, r, z) => {
        const o = joint(s).wrist;
        prop === "dip"
          ? grip[s].set(world([0, 0, 0]).x + o[0] * scale, 86 * scale, z * 24 * scale)
          : grip[s].set(-2 * scale, (187 + BAR_UP) * scale, o[2] * scale);
      });
    else if (ONE_BAR.has(prop)) {
      const mid = grip.R.clone().add(grip.L).multiplyScalar(0.5);
      let wide = Math.abs(grip.R.z - grip.L.z) / 2;
      if (prop === "bar-sh") (mid.copy(near(-10.5, -3)), (wide = 27 * scale));
      if (prop === "bar-fr") (mid.copy(near(11, -2.8)), (wide = 22 * scale));
      if (prop === "bar-hip") (mid.copy(hips).add(V(5, 14.5, 0).multiplyScalar(scale)), (wide = 26 * scale));
      if (prop === "kb") wide = 4.7 * scale;
      if (prop === "wheel") ((wide = 9 * scale), (mid.y = 13 * scale));
      if (prop === "band-s" || prop === "row-m") wide = 3.4 * scale;
      if (prop === "bar-h") mid.y = Math.max(mid.y, 17.1 * scale); // the plates stand on the floor
      mid.x += ahead; // past the legs
      if (fit.bar) mid.add(V(...fit.bar(ph)).multiplyScalar(scale));
      both((s, r, z) => grip[s].set(mid.x, mid.y, mid.z + z * wide));
      if (prop === "band-s") {
        grip.R.y += 4.4 * scale;
        grip.L.y -= 4.4 * scale;
        grip.R.z = grip.L.z = mid.z;
      }
    } else
      both((s, r, z) => {
        grip[s].x += ahead;
        grip[s].z += z * aside[s];
      }); // a dumbbell past the legs
    const solve = () =>
      both((s, r, z) => {
        const o = side[s];
        for (let n = 0; n < 5; n++) {
          const { hd, pm } = hand(s, z, arm(s, o.to, o.el).fo);
          Object.assign(o, { hd, pm });
          o.to = grip[s].clone().addScaledVector(hd, -along).addScaledVector(pm, -off);
        }
        o.curl = fit.fingers || FIST;
        if (dumb) o.to.addScaledVector(V().crossVectors(o.hd, o.pm), -r.grab.across); // the hand in the middle of the handle
        if (!fit.fingers) o.held = { key: "bar" + thick.toFixed(2), f: cylinder(grip[s], axis, thick) };
      });
    solve();
    if (prop === "wheel") {
      bend();
      solve();
    }
    if (FIXED.has(prop)) {
      if (prop === "bar-up") {
        // hanging, not pulling: as low as the arms let the body
        // From hanging on straight arms to the shoulders just under the bar, evenly.
        const go = (v) => {
            hips.add(v);
            legs.add(v);
            trunk();
          },
          u = Math.max(0, Math.min(1, (86 - p.h[1]) / 41));
        for (let n = 0; n < 6; n++) {
          const v = side.R.to.clone().sub(at("R")),
            flat = Math.hypot(v.x, v.z),
            most = rest.R.a1 + rest.R.a2 - 0.9,
            gap = Math.sqrt(Math.max(0, most * most - flat * flat));
          go(V(0, v.y - (gap + (TOP * scale - gap) * u), 0));
          solve();
        }
      }
      follow(true);
      solve();
    }
    return { side, legs, up, grip: { R: grip.R, L: grip.L, axis } };
  }

  // ---- flat on the floor, a bench or a wall ----
  const down = up.clone().negate(),
    high = (v) => v.clone().applyMatrix4(M).y;
  const thick = 3.4 * scale,
    bench = prop === "bench-f" && id !== "hamstand" ? 37.5 * scale : 0,
    wall = prop === "wall" ? 48 * scale : 0;
  let bears = false;
  if (!NOT_FLOOR.has(id))
    both((s, r, z) => {
      const o = side[s],
        app = world(joint(s).wrist),
        k =
          wall || id === "bear"
            ? 1
            : 1 -
              step(
                (BEARS.has(id) && id !== "burpee" && id !== "birddog" && !id.includes("inch") ? 13 : 8) * scale,
                26 * scale,
                high(app) - bench,
              );
      const flat = Math.max(k, wall ? 1 : 1 - step(10 * scale, 44 * scale, high(app) - bench)); // it turns more slowly than it lifts
      if (flat < 0.001) return;
      const spot = app.clone();
      spot.x += (REACHES[id] || 0) * Math.max(id === "child" ? -3 : 0, r.a1 + r.a2 - 52 * scale); // longer arms stay straight
      if (wall) spot.x = wall - thick;
      else spot.addScaledVector(up, thick + bench - high(app));
      const solve = () => {
        const { fo } = arm(s, o.to, o.el),
          v = wall
            ? V(0, 1, z * 0.12)
            : fit.point
              ? V(fit.point[0], 0, z * fit.point[1])
              : fo.clone().addScaledVector(up, -fo.dot(up)),
          lies = v.length();
        // A hand behind the shoulder still points ahead.
        if (!wall && !fit.point && p.t > -20) v.x = Math.max(0, v.x);
        // Under the shoulders the fingers point ahead, beside a lying body along the arm.
        if (!wall && !fit.point && p.t > -20) v.addScaledVector(V(1, 0, z * -0.08), 1.25 - 1.1 * lies);
        o.hd = v.normalize();
        o.pm = wall ? X.clone() : down.clone();
      };
      if (!BEARS.has(id)) {
        // Too far away: it lies as far out as the arm goes.
        const v = spot.clone().sub(at(s)),
          h = v.dot(up),
          out = v.addScaledVector(up, -h),
          most = Math.sqrt(Math.max(1, (r.a1 + r.a2 - 0.5) ** 2 - h * h));
        if (out.length() > most) spot.add(out.clone().setLength(most - out.length()));
      }
      const free = o.to.clone();
      o.to = free.clone().lerp(spot, k);
      o.load = k;
      o.k = flat;
      o.curl = FREE.map((c, i) => c + (FLAT[i] - c) * flat);
      solve();
      o.solve = solve;
      if (BEARS.has(id)) bears = true;
    });
  if (bears) {
    both((s) => (side[s].load ??= 0));
    if (BENDS.has(id)) bend(id === "dog" ? 0.3 : 1.2);
    if (!BENDS.has(id) || id === "dog") follow(false);
    both((s) => side[s].solve?.());
  }
  return { side, legs, up };
}
