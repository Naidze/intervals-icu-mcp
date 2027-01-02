// A hand closing round what it holds. The palm lies on it, then every finger bends joint by joint until its skin touches,
// and the thumb comes round from the other side. Worked out once for each hand and thing, on the hand's own size.
import { Matrix4, Quaternion, Vector3 } from "three";

const V = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);
const RAD = Math.PI / 180,
  MOST = [88, 108, 72],
  about = (axis, g) => new Quaternion().setFromAxisAngle(axis, g);

/** How far a point is from the skin of a thing (cm, inside is less than zero). `at`: its middle, `axis`: along it. */
export const cylinder =
  (at, axis, r, half = 1e3) =>
  (p) => {
    const v = p.clone().sub(at),
      a = v.dot(axis),
      d = Math.sqrt(Math.max(0, v.lengthSq() - a * a)) - r,
      e = Math.abs(a) - half;
    return Math.max(d, e) > 0 && d > 0 && e > 0 ? Math.hypot(d, e) : Math.max(d, e);
  };
export const sphere = (at, r) => (p) => p.distanceTo(at) - r;
/** A six-sided block; `out`: from its middle to the middle of a flat side, `r`: to a corner. */
export const hexagon = (at, axis, out, r, half) => {
  const sides = [0, 1, 2].map((k) => out.clone().applyAxisAngle(axis, (k * Math.PI) / 3));
  return (p) => {
    const v = p.clone().sub(at),
      d = Math.max(...sides.map((n) => Math.abs(v.dot(n)))) - r * 0.866,
      e = Math.abs(v.dot(axis)) - half;
    return d > 0 && e > 0 ? Math.hypot(d, e) : Math.max(d, e);
  };
};
export const any =
  (...fs) =>
  (p) =>
    Math.min(...fs.map((f) => f(p)));

/** What is needed of a hand: `B` the bones at rest, `skin` = calls back with each point that moves with the hand and its bone. */
export function hands(B, rest, skin) {
  const hand = {};
  for (const s of ["R", "L"]) {
    const { hand: H, palm: P } = rest[s],
      A = V().crossVectors(H, P).normalize(),
      W = B["wrist." + s].h,
      flat = (v) => {
        const d = v.clone().sub(W);
        return V(d.dot(H), d.dot(P), d.dot(A));
      };
    const bones = [1, 2, 3, 4, 5].map((i) => [1, 2, 3].map((k) => flat(B[`finger${i}-${k}.${s}`].h))),
      palm = [],
      on = {};
    skin((p, n) => {
      if (n === "wrist." + s) palm.push(flat(p));
      else if (n.startsWith("finger") && n.endsWith(s)) (on[n] ||= []).push(flat(p));
    });
    const fingers = bones.map((b, i) => {
      const last = on[`finger${i + 1}-3.${s}`],
        d = b[2].clone().sub(b[1]).normalize(),
        long = Math.max(...last.map((p) => p.clone().sub(b[2]).dot(d)));
      const r = b.map((h, k) => {
        const e = k < 2 ? b[k + 1].clone().sub(h).normalize() : d,
          all = on[`finger${i + 1}-${k + 1}.${s}`]
            .map((p) => {
              const v = p.clone().sub(h);
              return v.addScaledVector(e, -v.dot(e)).length();
            })
            .sort((x, y) => x - y);
        return all[all.length >> 1];
      });
      const tip = b[2].clone().addScaledVector(d, Math.max(1, long - r[2])),
        dots = [];
      [
        [b[0], b[1]],
        [b[1], b[2]],
        [b[2], tip],
      ].forEach(([p, q], k) => {
        for (const u of k === 2 ? [0.35, 0.7, 1] : [0.3, 0.6, 0.9])
          dots.push({ k, u, p: p.clone().lerp(q, u), r: r[k] * (k === 2 && u === 1 ? 0.9 : 1) });
      });
      return { b, tip, dots };
    });
    const mean = (f) => (f(1) + f(2) + f(3) + f(4)) / 4,
      along = mean((i) => bones[i][0].x) - 0.4,
      across = mean((i) => bones[i][0].z);
    // How thick the palm is where a handle lies on it.
    const depth = (h, wide) =>
      palm.reduce((m, p) => (Math.abs(p.x - h) < 1.1 && Math.abs(p.z - across) < wide ? Math.max(m, p.y) : m), 0.8);
    hand[s] = {
      H,
      P,
      A,
      fingers,
      palm,
      m: new Matrix4().makeBasis(H, V().crossVectors(A, H), A),
      along,
      across,
      depth: depth(along, 2.4),
      mid: depth(along - 2.2, 2),
      done: {},
    };
  }
  /** The turns of the hand's 15 finger joints (thumb first), each relative to the hand. */
  const close = (s, key, f, { to, hd, pm }, wide) => {
    const h = hand[s];
    if (h.done[key]) return h.done[key];
    const ax = V().crossVectors(hd, pm).normalize(),
      py = V().crossVectors(ax, hd),
      dist = (p) => f(to.clone().addScaledVector(hd, p.x).addScaledVector(py, p.y).addScaledVector(ax, p.z));
    const Z = V(0, 0, 1),
      Y = V(0, 1, 0),
      out = [],
      shut = [];
    // Joint positions and points of a finger with its three turns.
    const bend = (g, qs) => {
      const at = [g.b[0]];
      for (let k = 1; k < 3; k++)
        at.push(
          g.b[k]
            .clone()
            .sub(g.b[k - 1])
            .applyQuaternion(qs[k - 1])
            .add(at[k - 1]),
        );
      return g.dots.map((d) => ({
        k: d.k,
        u: d.u,
        r: d.r,
        p: d.p.clone().sub(g.b[d.k]).applyQuaternion(qs[d.k]).add(at[d.k]),
      }));
    };
    for (let i = 1; i < 5; i++) {
      const g = h.fingers[i],
        d = g.b[1].clone().sub(g.b[0]),
        side = about(Y, Math.atan2(d.z, d.x) * (wide ? 0.25 : 0.85)),
        a = [-8, 0, 0];
      const turns = () => a.map((_, k) => about(Z, a.slice(0, k + 1).reduce((x, y) => x + y) * RAD).multiply(side));
      const free = (k) => bend(g, turns()).every((d) => d.k < k || dist(d.p) > d.r - 0.12);
      for (let k = 0; k < 3; k++) {
        const most = wide ? MOST[k] * 0.62 : MOST[k];
        while (a[k] < most && free(k)) a[k] += 4;
        for (let n = 0; n < 5 && !free(k); n++) a[k] -= 1;
      }
      out[i] = turns();
      shut.push(...bend(g, out[i]));
    }
    // The thumb: across the palm, towards it, and its two joints. As close to the thing as it gets, clear of the fingers.
    const g = h.fingers[0],
      sg = Math.sign(h.fingers[1].b[0].z - h.fingers[4].b[0].z),
      X = V(1, 0, 0);
    const own = [0, 1, 2].map((k) =>
      V()
        .crossVectors(k < 2 ? g.b[k + 1].clone().sub(g.b[k]) : g.tip.clone().sub(g.b[2]), V(0, 0.5, -sg))
        .normalize(),
    );
    const turns = (a) => {
      const q0 = about(X, -sg * a[0] * RAD).multiply(about(Y, sg * a[1] * RAD)),
        q1 = q0.clone().multiply(about(own[1], a[2] * RAD));
      return [q0, q1, q1.clone().multiply(about(own[2], a[3] * RAD))];
    };
    const fist = key === "fist",
      lim = fist
        ? [
            [-15, 85],
            [-40, 60],
            [-5, 65],
            [-10, 80],
          ]
        : [
            [-15, 60],
            [-25, 35],
            [-5, 60],
            [-10, 70],
          ],
      middle = shut.filter((d) => d.k === 1 && d.u === 0.6)[0].p;
    // In a fist the thumb lies across the outside of the first two fingers.
    const over = shut
      .filter((d) => d.k === 1 && d.u === 0.6)
      .slice(0, 2)
      .reduce((v, d) => v.add(d.p), V())
      .multiplyScalar(0.5)
      .add(V(0.3, 1.7, 0));
    const cost = (a) => {
      let c = a.reduce((m, v, k) => m + (v * [0.006, 0.01, 0.006, 0.006][k]) ** 2, 0);
      for (const d of bend(g, turns(a))) {
        const e = dist(d.p) - d.r;
        if (e < 0) c += 30 * e * e;
        else if (fist) c += 0;
        else if (d.k === 2) c += 0.6 * Math.min(e, 6) ** 2;
        else if (d.k === 1) c += 0.12 * Math.min(e, 6) ** 2;
        for (const o of shut) {
          const q = o.p.distanceTo(d.p) - (o.r + d.r) * 0.92;
          if (q < 0) c += 12 * q * q;
        }
        if (fist) {
          if (d.k === 2) c += 0.5 * d.p.distanceToSquared(over) * d.u;
        } else if (!wide && d.k === 2 && d.u === 1) c += 0.03 * d.p.distanceToSquared(middle);
      }
      return c;
    };
    let best = null;
    for (const start of [
      [0, 0, 5, 5],
      [35, 0, 20, 20],
      [50, -15, 10, 30],
      [20, 20, 30, 30],
      [60, 20, 30, 30],
      [75, 0, 40, 50],
      [60, -25, 40, 40],
    ]) {
      const a = [...start];
      let c = cost(a);
      for (let st = 12; st > 1; st /= 2)
        for (let n = 0, moved = true; moved && n < 8; n++) {
          moved = false;
          for (let k = 0; k < 4; k++)
            for (const w of [st, -st]) {
              const was = a[k];
              a[k] = Math.max(lim[k][0], Math.min(lim[k][1], was + w));
              const e = cost(a);
              if (e < c - 1e-6) {
                c = e;
                moved = true;
              } else a[k] = was;
            }
        }
      if (!best || c < best.c) best = { c, a };
    }
    out[0] = turns(best.a);
    // From (along the hand, out of the palm, across) to how the hand lies at rest.
    const m = new Quaternion().setFromRotationMatrix(h.m),
      back = m.clone().invert();
    return (h.done[key] = out.map((qs) => qs.map((q) => m.clone().multiply(q).multiply(back))));
  };
  /** An empty hand at ease: the fingers together and softly bent, a little more towards the small one, the thumb beside them. */
  const ease = (s) => {
    const h = hand[s];
    if (h.ease) return h.ease;
    const Z = V(0, 0, 1),
      Y = V(0, 1, 0),
      sg = Math.sign(h.fingers[1].b[0].z - h.fingers[4].b[0].z),
      m = new Quaternion().setFromRotationMatrix(h.m),
      back = m.clone().invert();
    const out = h.fingers.map((g, i) => {
      if (!i) {
        const q = about(Y, sg * 16 * RAD).multiply(about(V(1, 0, 0), -sg * 22 * RAD));
        return [q, q.clone().multiply(about(Z, 8 * RAD)), q.clone().multiply(about(Z, 20 * RAD))];
      }
      // As bent as wanted, less what the hand already is at rest.
      const lines = [g.b[1].clone().sub(g.b[0]), g.b[2].clone().sub(g.b[1]), g.tip.clone().sub(g.b[2])],
        side = about(Y, Math.atan2(lines[0].z, lines[0].x) * 0.8);
      return [14 + 4 * i, 38 + 9 * i, 52 + 11 * i].map((a, k) =>
        about(Z, a * RAD - Math.atan2(lines[k].y, lines[k].x)).multiply(side),
      );
    });
    return (h.ease = out.map((qs) => qs.map((q) => m.clone().multiply(q).multiply(back))));
  };
  /** A flat hand: the fingers straight and next to each other, the thumb along the first one. */
  const flat = (s) => {
    const h = hand[s];
    if (h.flat) return h.flat;
    const Z = V(0, 0, 1),
      Y = V(0, 1, 0),
      sg = Math.sign(h.fingers[1].b[0].z - h.fingers[4].b[0].z),
      m = new Quaternion().setFromRotationMatrix(h.m),
      back = m.clone().invert();
    return (h.flat = h.fingers
      .map((g, i) => {
        if (!i) {
          const q = about(Y, sg * 24 * RAD).multiply(about(V(1, 0, 0), sg * 14 * RAD));
          return [q, q, q];
        }
        const lines = [g.b[1].clone().sub(g.b[0]), g.b[2].clone().sub(g.b[1]), g.tip.clone().sub(g.b[2])];
        return lines.map((l) =>
          about(Z, 2 * RAD - Math.atan2(l.y, l.x)).multiply(about(Y, Math.atan2(l.z, l.x) * 0.95)),
        );
      })
      .map((qs) => qs.map((q) => m.clone().multiply(q).multiply(back))));
  };
  return { hand, close, ease, flat };
}
