// What an exercise holds, stands on or leans against, in 3D: weights in the hands, benches, machines, bands, a wall.
// The sizes are those of body.ts (centimetres of the simple figure) times the body's scale, so both figures agree.
import * as THREE from "three";
import { ROLLER_R } from "../rolls.ts";
import { middle, sizeOf } from "./ball.js";
import { BAR_UP } from "./holds.js";
import { lengthOf } from "./roller.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0),
  RAD = Math.PI / 180;
// Pose coordinates (poses.ts) to the scene.
const P = (x, y, z = 0) => V(x - 120, 171.5 - y, z);

export function props(x, S) {
  const g = new THREE.Group(),
    std = (o) => new THREE.MeshStandardMaterial(o),
    done = [];
  const M = {
    steel: std({ color: "#b9bec2", roughness: 0.3, metalness: 1 }),
    frame: std({ color: "#7d868c", roughness: 0.45, metalness: 0.55 }),
    rubber: std({ color: "#3a4045", roughness: 0.7 }),
    pad: std({ color: "#3b4248", roughness: 0.62 }),
    plate: std({ color: "#2f63b8", roughness: 0.55 }),
    wood: std({ color: "#c8a479", roughness: 0.75 }),
    foam: std({ color: "#2f6fd0", roughness: 0.85 }),
    groove: std({ color: "#1d4a92", roughness: 0.9 }),
    band: std({ color: "#2f73d8", roughness: 0.6, side: THREE.DoubleSide }),
    wall: std({ color: "#cfd3d1", roughness: 0.95, emissive: "#ffffff", emissiveIntensity: 0.5 }),
  };
  const add = (geo, mat, to = g) => {
    const m = new THREE.Mesh(geo, M[mat]);
    m.castShadow = mat !== "wall";
    m.receiveShadow = true;
    to.add(m);
    return m;
  };
  const cyl = (r, l, mat, to, n = 28) => add(new THREE.CylinderGeometry(r, r, l, n), mat, to);
  /** A round bar from a to b; again with other points to move it. */
  const lay = (m, a, b) => {
    m.position.copy(a).add(b).multiplyScalar(0.5);
    m.scale.y = a.distanceTo(b);
    m.quaternion.setFromUnitVectors(UP, b.clone().sub(a).normalize());
    return m;
  };
  const rod = (a, b, r = 2, mat = "frame") => lay(cyl(r, 1, mat), a, b);
  /** A padded board from a to b (its middle line), t half its thickness, w half its width. */
  const board = (a, b, t, w, mat = "pad") => {
    const m = add(new RoundedBoxGeometry(a.distanceTo(b), t * 2, w * 2, 3, Math.min(1.6, t * 0.8)), mat);
    m.position.copy(a).add(b).multiplyScalar(0.5);
    m.rotation.z = Math.atan2(b.y - a.y, b.x - a.x);
    return m;
  };
  const legs = (xs, top, w) =>
    xs.forEach((q) => {
      [1, -1].forEach((s) => rod(P(q, top, w * s), P(q, 171, w * s), 1.7));
      rod(P(q, 170, -w - 3), P(q, 170, w + 3), 1.7);
    });
  /** A flat band through points, `wide` along a direction at each. */
  const band = (n, closed, wide) => {
    const geo = new THREE.BufferGeometry(),
      at = new THREE.BufferAttribute(new Float32Array(n * 6), 3),
      ix = [];
    for (let i = 0; i < n - (closed ? 0 : 1); i++) {
      const a = i * 2,
        b = ((i + 1) % n) * 2;
      ix.push(a, b, a + 1, b, b + 1, a + 1);
    }
    geo.setAttribute("position", at);
    geo.setIndex(ix);
    const m = add(geo, "band");
    m.frustumCulled = false;
    return (pts, across) => {
      pts.forEach((p, i) => {
        const d = (across[i] || across[0]).clone().multiplyScalar(wide / 2);
        at.setXYZ(i * 2, p.x + d.x, p.y + d.y, p.z + d.z);
        at.setXYZ(i * 2 + 1, p.x - d.x, p.y - d.y, p.z - d.z);
      });
      at.needsUpdate = true;
      geo.computeVertexNormals();
    };
  };
  const barbell = () => {
    const b = new THREE.Group();
    cyl(1.35, 118, "steel", b).rotation.x = Math.PI / 2;
    for (const s of [1, -1]) {
      const put = (r, l, z, mat, n) => {
        const m = cyl(r, l, mat, b, n);
        m.rotation.x = Math.PI / 2;
        m.position.z = z * s;
      };
      put(2.3, 17, 52, "steel");
      put(2.9, 2, 43.4, "steel");
      const disc = add(
        new THREE.LatheGeometry(
          [
            [2.3, -2.4],
            [6, -2.4],
            [6.6, -1.7],
            [13.6, -1.7],
            [14.4, -2.4],
            [16.6, -2.4],
            [17, -2],
            [17, 2],
            [16.6, 2.4],
            [14.4, 2.4],
            [13.6, 1.7],
            [6.6, 1.7],
            [6, 2.4],
            [2.3, 2.4],
          ].map(([r, y]) => new THREE.Vector2(r, y)),
          56,
        ),
        "plate",
        b,
      );
      disc.rotation.x = Math.PI / 2;
      disc.position.z = 47 * s;
      put(4.6, 5.2, 47, "steel", 36);
    }
    g.add(b);
    return b;
  };
  /** A hex dumbbell along Y: r the heads' size, l their length, half the grip between them. */
  const dumbbell = (r, l, half) => {
    const b = new THREE.Group(),
      hex = new THREE.Shape(),
      c = r * 0.12,
      pts = [];
    for (let i = 0; i < 6; i++)
      pts.push(new THREE.Vector2(Math.cos((i * 60 + 30) * RAD) * r, Math.sin((i * 60 + 30) * RAD) * r));
    pts.forEach((p, i) => {
      const a = pts[(i + 5) % 6].clone().sub(p).setLength(c).add(p),
        e = pts[(i + 1) % 6].clone().sub(p).setLength(c).add(p);
      i ? hex.lineTo(a.x, a.y) : hex.moveTo(a.x, a.y);
      hex.quadraticCurveTo(p.x, p.y, e.x, e.y);
    });
    const head = new THREE.ExtrudeGeometry(hex, {
      depth: l - 1.8,
      bevelSize: 0.9,
      bevelThickness: 0.9,
      bevelSegments: 4,
      curveSegments: 5,
    })
      .translate(0, 0, -(l - 1.8) / 2)
      .rotateX(Math.PI / 2);
    for (const s of [1, -1]) {
      add(head, "rubber", b).position.y = (half + l / 2) * s;
      cyl(r * 0.48, 0.3, "steel", b, 40).position.y = (half + l + 0.05) * s;
    }
    add(
      new THREE.LatheGeometry(
        [
          [1.4, -half - 0.5],
          [1.4, -half + 0.6],
          [1.65, -half * 0.4],
          [1.72, 0],
          [1.65, half * 0.4],
          [1.4, half - 0.6],
          [1.4, half + 0.5],
        ].map(([a, y]) => new THREE.Vector2(a, y)),
        24,
      ),
      "steel",
      b,
    );
    g.add(b);
    return b;
  };
  const turnTo = (m, axis) => m.quaternion.setFromUnitVectors(UP, axis);
  const pr = x.prop;

  // The scene's group is scaled, so everything below thinks in the simple figure's centimetres.
  g.scale.setScalar(S);
  const local = (v) => v.clone().divideScalar(S);
  const mid = (o) => local(o.grip.R).add(local(o.grip.L)).multiplyScalar(0.5);
  const on = (f) => done.push(f);

  if (["bar-h", "bar-hip", "bar-sh", "bar-fr", "bench-p"].includes(pr)) {
    const b = barbell();
    on((o) => b.position.copy(mid(o)));
  }
  if (pr === "bar-up") {
    rod(V(-2, 187 + BAR_UP, -66), V(-2, 187 + BAR_UP, 66), 1.5, "steel");
    for (const s of [1, -1]) {
      rod(V(-2, 0, 66 * s), V(-2, 190 + BAR_UP, 66 * s), 2.4);
      rod(V(-32, 1.6, 66 * s), V(28, 1.6, 66 * s), 1.8);
    }
  }
  if (pr === "db-h" || pr === "db-z") {
    const b = { R: dumbbell(5.8, 6.4, 6), L: dumbbell(5.8, 6.4, 6) };
    on((o) => {
      for (const s in b) {
        b[s].position.copy(local(o.grip[s]));
        turnTo(b[s], o.grip.axis);
      }
    });
  }
  if (pr === "db-1") {
    const b = dumbbell(5.8, 6.4, 6);
    on((o) => {
      b.position.copy(local(o.grip.at));
      turnTo(b, V(1, 0, 0));
    });
  }
  if (pr === "db-ch") {
    const b = dumbbell(7.2, 8.6, 6.4);
    on((o) => {
      b.position.copy(local(o.grip.at));
      b.rotation.z = o.grip.tilt;
    });
    b.rotation.order = "ZYX";
    b.rotation.y = Math.PI / 6; // flat sides to the palms
  }
  if (pr === "kb") {
    const b = new THREE.Group();
    add(new THREE.SphereGeometry(9.4, 40, 28), "rubber", b).position.y = -16;
    cyl(6, 1.4, "rubber", b, 36).position.y = -25;
    const loop = new THREE.CatmullRomCurve3(
      [
        [-7, -10],
        [-10.2, -4.6],
        [-8.8, -0.7],
        [0, 0],
        [8.8, -0.7],
        [10.2, -4.6],
        [7, -10],
      ].map(([a, y]) => V(0, y, a)),
    );
    add(new THREE.TubeGeometry(loop, 40, 1.6, 14), "rubber", b);
    g.add(b);
    on((o) => {
      b.position.copy(mid(o));
      turnTo(b, o.plan.side.R.hd.clone().add(o.plan.side.L.hd).setZ(0).normalize().negate());
    });
  }
  if (pr === "wheel") {
    const b = new THREE.Group();
    cyl(1.5, 34, "rubber", b).rotation.x = Math.PI / 2;
    const w = cyl(12.6, 5, "plate", b, 56),
      t = cyl(13, 3.4, "rubber", b, 56);
    w.rotation.x = t.rotation.x = Math.PI / 2;
    g.add(b);
    on((o) => {
      b.position.copy(mid(o));
      b.rotation.z = -b.position.x / 13;
    });
  }
  const flat = (x0, x1, top, w) => {
    board(P(x0, 171.5 - top + 3.2), P(x1, 171.5 - top + 3.2), 3.2, w);
    for (const s of [1, -1]) {
      const z = (w - 9) * s;
      for (const q of [x0 + 5, x1 - 5]) rod(P(q, 171.5 - top + 5, z), P(q, 171, z), 1.7);
      rod(P(x0 + 2, 170, z), P(x1 - 2, 170, z), 1.7);
    }
  };
  if (pr === "bench") flat(38, 78, 37.5, 46);
  if (pr === "bench-f" || pr === "db-1") flat(152, 192, 37.5, 46);
  if (pr === "bar-hip") flat(28, 66, 42, 46);
  if (pr === "bench-c") flat(2, 36, 38, 46);
  if (pr === "box") {
    const b = add(new RoundedBoxGeometry(48, 26, 48, 2, 0.8), "wood");
    b.position.set(32, 13, 0);
  }
  if (pr === "wall" || pr === "wall-b" || pr === "gball-wall") {
    const X = pr === "wall" ? 50.5 : -33.5,
      tall = add(new THREE.BoxGeometry(5, 150, 84), "wall"),
      low = add(new THREE.BoxGeometry(5, 2, 84), "wall");
    tall.position.set(X, 75, 0);
    low.position.set(X, 1, 0);
    // Seen from behind the wall it would hide everything: then only its foot is drawn.
    g.userData.view = (yaw) => {
      const hides = Math.sin(yaw) * (pr === "wall" ? 1 : -1) > 0.12;
      tall.visible = !hides;
      low.visible = hides;
    };
  }
  if (pr === "band-k") {
    const put = band(28, true, 5.5);
    on((o) => {
      const at = (s) =>
          local(
            o.side[s].knee
              .clone()
              .addScaledVector(o.side[s].th, -9 * S)
              .applyMatrix4(o.M),
          ),
        a = at("R"),
        b = at("L");
      const along = o.side.R.th.clone().add(o.side.L.th).transformDirection(o.M),
        out = a.clone().sub(b).normalize(),
        w = V().crossVectors(out, along).normalize(),
        pts = [];
      for (const [c, s] of [
        [a, 1],
        [b, -1],
      ])
        for (let k = 0; k < 14; k++) {
          const q = ((k / 13) * 2 - 1) * 1.57;
          pts.push(
            c
              .clone()
              .addScaledVector(out, Math.cos(q) * 7.6 * s)
              .addScaledVector(w, Math.sin(q) * 8.2 * s),
          );
        }
      put(pts, [along]);
    });
  }
  if (pr === "band-f") {
    const put = band(28, true, 4);
    on((o) => {
      const at = (s) => local(o.foot[s]),
        a = at("R"),
        b = at("L"),
        out = V(0, 0, 1),
        pts = [],
        w = V(0, 1, 0);
      for (const [c, s] of [
        [a, 1],
        [b, -1],
      ])
        for (let k = 0; k < 14; k++) {
          const q = ((k / 13) * 2 - 1) * 1.57;
          pts.push(
            c
              .clone()
              .addScaledVector(out, Math.cos(q) * 5 * s)
              .addScaledVector(w, Math.sin(q) * 4.4 * s),
          );
        }
      put(pts, [V(1, 0, 0)]);
    });
  }
  const strip = (n = 1) => Array.from({ length: n }, () => band(2, false, 2.6));
  if (pr === "band-h") {
    const [put] = [band(6, false, 4)];
    on((o) => {
      const a = local(o.grip.R),
        b = local(o.grip.L),
        ea = a.clone().add(V(0, -7, 0)),
        eb = b.clone().add(V(0, -7, 0));
      put(
        [ea, a, a.clone().lerp(b, 0.33), a.clone().lerp(b, 0.66), b, eb],
        [V(0, 1, 0), V(0, 1, 0), V(0, 1, 0), V(0, 1, 0), V(0, 1, 0), V(0, 1, 0)].map((v, i) =>
          i === 0 || i === 5 ? V(1, 0, 0) : v,
        ),
      );
    });
  }
  if (pr === "band-p" || pr === "band-s") {
    const a = pr === "band-p" ? P(212, 34) : P(118, 58, -88),
      post = rod(V(a.x, 0, a.z), V(a.x, 178, a.z), 2.6),
      foot = cyl(16, 2, "frame", g, 40),
      puts = strip(pr === "band-p" ? 2 : 1);
    foot.position.set(a.x, 1, a.z);
    const grips = pr === "band-p" ? [cyl(1.5, 13, "rubber"), cyl(1.5, 13, "rubber")] : [cyl(1.6, 20, "rubber")];
    void post;
    on((o) => {
      const pts = pr === "band-p" ? [local(o.grip.R), local(o.grip.L)] : [mid(o)];
      pts.forEach((p, i) => {
        grips[i].position.copy(p);
        puts[i]([p, a], [UP]);
      });
    });
  }
  if (pr === "dip")
    for (const s of [1, -1]) {
      rod(P(66, 85.5, 24 * s), P(156, 85.5, 24 * s), 1.9, "steel");
      for (const q of [72, 150]) rod(P(q, 85.5, 24 * s), P(q, 171, 24 * s));
      rod(P(60, 170, 24 * s), P(162, 170, 24 * s));
    }
  if (pr === "bench-p") {
    board(P(52, 133), P(140, 133), 3.4, 14);
    legs([62, 130], 137, 11);
  }
  if (pr === "pull-m") {
    board(P(90, 136), P(130, 136), 3.5, 15);
    legs([96, 124], 139, 11);
    rod(P(172, 171), P(172, -34), 3.4);
    rod(P(172, -34), P(116, -34), 2.6);
    rod(P(100, 169), P(172, 169), 2.4);
    // The roller that keeps the thighs down.
    const hold = cyl(4.4, 40, "pad");
    hold.rotation.x = Math.PI / 2;
    hold.position.copy(P(137, 113));
    rod(P(137, 113, -21), P(137, 113, 21), 1.4, "steel");
    rod(P(172, 111), P(137, 113), 2);
    const cable = rod(V(), V(0, 1, 0), 0.45, "steel"),
      bar = rod(V(0, 0, -38), V(0, 0, 38), 1.4, "steel"),
      ends = [1, -1].map(() => rod(V(), V(0, 1, 0), 1.4, "rubber"));
    on((o) => {
      const c = mid(o);
      lay(cable, c, P(118, -33));
      bar.position.copy(c);
      ends.forEach((m, i) => {
        const s = i ? -1 : 1;
        lay(m, c.clone().add(V(0, 0, 38 * s)), c.clone().add(V(0, -7, 50 * s)));
      });
    });
  }
  if (pr === "row-m") {
    board(P(66, 142.5), P(116, 142.5), 3.5, 15);
    legs([74, 108], 146, 11);
    // A plate for each foot, the cable between them, on a bar from the post.
    for (const s of [1, -1]) {
      board(P(155, 143, 0), P(168.5, 108, 0), 1.5, 9, "frame").position.z = 11.5 * s;
      rod(P(163, 127, 11.5 * s), P(172, 130, 11.5 * s), 1.8);
    }
    rod(P(172, 130, -13), P(172, 130, 13), 2);
    rod(P(172, 130), P(188, 134), 2.4);
    rod(P(188, 171), P(188, 70), 3.4);
    rod(P(108, 168), P(188, 168), 2.4);
    const cable = rod(V(), V(0, 1, 0), 0.45, "steel"),
      h = [1, -1].map(() => [
        rod(V(), V(0, 1, 0), 1.5, "rubber"),
        rod(V(), V(0, 1, 0), 0.8, "steel"),
        rod(V(), V(0, 1, 0), 0.8, "steel"),
      ]);
    on((o) => {
      const c = mid(o),
        tip = c.clone().add(V(12, 0, 0));
      lay(cable, tip, P(188, 106));
      h.forEach(([k, a, b], i) => {
        const p = local(o.grip[i ? "L" : "R"]),
          t = p.clone().add(V(0, 6, 0)),
          d = p.clone().add(V(0, -6, 0));
        lay(k, d, t);
        lay(a, t, tip);
        lay(b, d, tip);
      });
    });
  }
  // Something to hold beside the seat, joined to it at both ends: `to`, where from a point on the handle.
  const handles = (to) => {
    const h = ["R", "L"].map((s) => [
      s,
      rod(V(), V(0, 1, 0), 1.5, "rubber"),
      ...[1, -1].map(() => rod(V(), V(0, 1, 0), 1.1)),
    ]);
    on((o) =>
      h.forEach(([s, a, ...ends]) => {
        const p = local(o.grip[s]),
          e = [7, -7].map((d) => p.clone().add(V(d, 0, 0)));
        lay(a, ...e);
        ends.forEach((m, i) => lay(m, e[i], to(e[i], s === "R" ? 1 : -1)));
      }),
    );
  };
  // The roller of a leg machine: behind (1) or in front of (-1) the shins. Its arms turn round the knee, on hubs that
  // brackets hold to the seat's frame at `to`.
  const roller = (q, to) => {
    const pad = cyl(4.4, 38, "pad"),
      bar = cyl(1.4, 46, "steel"),
      arms = [1, -1].map((s) => {
        const hub = cyl(4.6, 4.4, "frame"),
          cap = cyl(2.6, 5.6, "steel");
        hub.rotation.x = cap.rotation.x = Math.PI / 2;
        return {
          z: 22 * s,
          hub,
          cap,
          arm: rod(V(), V(0, 1, 0), 1.7, "steel"),
          hold: rod(V(), V(0, 1, 0), 2.1),
          end: to.clone().setZ(to.z * s),
        };
      });
    pad.rotation.x = bar.rotation.x = Math.PI / 2;
    on((o) => {
      const k = local(o.side.R.knee),
        a = local(o.side.R.ankle),
        d = a.clone().sub(k).normalize(),
        c = a
          .clone()
          .addScaledVector(d, -9.5)
          .add(V(d.y * q, -d.x * q, 0).multiplyScalar(8.8));
      pad.position.set(c.x, c.y, 0);
      bar.position.copy(pad.position);
      for (const { z, hub, cap, arm, hold, end } of arms) {
        const at = V(k.x, k.y, z);
        hub.position.copy(at);
        cap.position.copy(at);
        lay(arm, at, V(c.x, c.y, z));
        lay(hold, at, end);
      }
    });
  };
  if (pr === "press-m") {
    board(P(31, 99), P(77, 146), 3.5, 17);
    board(P(76, 146), P(104, 146), 3.5, 17);
    rod(P(60, 124), P(60, 171), 3);
    rod(P(92, 150), P(92, 171), 3);
    rod(P(50, 169), P(188, 169), 2.6);
    const sled = board(V(-19, 0, 0), V(19, 0, 0), 2, 27, "frame");
    for (const s of [1, -1]) {
      rod(P(118, 104, 31 * s), P(188, 47, 31 * s), 2, "steel");
      rod(P(188, 47, 31 * s), P(188, 171, 31 * s));
      rod(P(118, 104, 31 * s), P(118, 171, 31 * s));
    }
    on((o) => {
      const a = local(o.side.R.ankle),
        d = P(145, 82).sub(P(84, 132)).normalize();
      sled.position
        .copy(a.setZ(0))
        .addScaledVector(d, 10.6)
        .addScaledVector(V(-d.y, d.x, 0), 5);
      sled.rotation.z = Math.atan2(d.x, -d.y);
    });
    // Wheels carry it along the rails.
    const top = P(188, 47),
      rail = top.clone().sub(P(118, 104)).normalize(),
      axle = cyl(1.5, 66, "steel"),
      wheels = [1, -1].map((s) => {
        const w = cyl(4.2, 3.4, "rubber");
        w.position.z = 31 * s;
        return w;
      }),
      struts = [1, -1].map(() => rod(V(), V(0, 1, 0), 1.8));
    axle.rotation.x = Math.PI / 2;
    for (const w of wheels) w.rotation.x = Math.PI / 2;
    on(() => {
      const c = sled.position,
        on = top
          .clone()
          .addScaledVector(rail, c.clone().addScaledVector(rail, 7).sub(top).dot(rail))
          .add(V(-rail.y, rail.x, 0).multiplyScalar(6.2));
      axle.position.set(on.x, on.y, 0);
      for (const w of wheels) w.position.setX(on.x).setY(on.y);
      struts.forEach((m, i) => {
        const z = i ? -16 : 16;
        lay(m, V(c.x, c.y, z), V(on.x, on.y, z));
      });
    });
    for (const q of [118, 186]) rod(P(q, 169, -31), P(q, 169, 31), 2.2);
    handles((p, s) => V(p.x, p.y, 14 * s));
  }
  if (pr === "roller" || pr === "roller-x") {
    // A foam roller: a hollow core, grooves round it and across them, so you see it turn.
    const b = new THREE.Group(),
      half = lengthOf(x.id),
      ring = [
        [4.6, -half],
        [6.9, -half],
        [ROLLER_R, -half + 0.6],
      ];
    for (let q = -half + 5.5; q < half - 3; q += 5.5)
      ring.push([ROLLER_R, q - 0.45], [ROLLER_R - 0.6, q - 0.25], [ROLLER_R - 0.6, q + 0.25], [ROLLER_R, q + 0.45]);
    ring.push([ROLLER_R, half - 0.6], [6.9, half], [4.6, half]);
    add(
      new THREE.LatheGeometry(
        ring.map(([r, y]) => new THREE.Vector2(r, y)),
        64,
      ),
      "foam",
      b,
    );
    add(
      new THREE.LatheGeometry(
        [
          [4.6, half],
          [4.7, half + 0.1],
          [4.1, half + 0.1],
          [4.1, -half - 0.1],
          [4.7, -half - 0.1],
          [4.6, -half],
        ].map(([r, y]) => new THREE.Vector2(r, y)),
        48,
      ),
      "rubber",
      b,
    );
    for (let i = 0; i < 6; i++) {
      const m = add(new RoundedBoxGeometry(0.5, half * 2 - 3, 0.9, 1, 0.2), "groove", b),
        a = (i * Math.PI) / 3;
      m.position.set(Math.cos(a) * (ROLLER_R - 0.2), 0, Math.sin(a) * (ROLLER_R - 0.2));
      m.rotation.y = -a;
    }
    const spin = new THREE.Group();
    spin.add(b);
    g.add(spin);
    const along = pr === "roller-x";
    b.rotation.set(along ? 0 : Math.PI / 2, 0, along ? Math.PI / 2 : 0);
    on(({ p }) => {
      spin.position.set(p.o[0] - 120, ROLLER_R, p.o[1]);
      along ? (spin.rotation.x = p.o[1] / ROLLER_R) : (spin.rotation.z = -(p.o[0] - 120) / ROLLER_R);
    });
  }
  if (pr === "mball" || pr?.startsWith("gball")) {
    // Rings round the gym ball and a seam with a grip pattern on the medicine ball, so you see them turn.
    const gym = pr !== "mball",
      r = sizeOf(pr),
      b = new THREE.Group(),
      spin = new THREE.Group();
    add(new THREE.SphereGeometry(r, 64, 48), gym ? "foam" : "rubber", b);
    if (gym)
      for (let i = -4; i <= 4; i++) {
        const h = i * r * 0.15,
          m = add(new THREE.TorusGeometry(Math.sqrt(r * r - h * h), 0.42, 8, 72), "groove", b);
        m.position.z = h;
        m.castShadow = false;
      }
    else
      for (const [h, w] of [
        [0, 1.1],
        [r * 0.52, 0.45],
        [-r * 0.52, 0.45],
      ]) {
        const m = add(
          new THREE.TorusGeometry(Math.sqrt(r * r - h * h) - w * 0.55, w, 10, 64),
          h ? "groove" : "foam",
          b,
        );
        m.position.z = h;
        m.castShadow = false;
      }
    b.rotation.set(0.5, gym ? 0.35 : 0.7, 0);
    spin.add(b);
    g.add(spin);
    on(({ p, plan }) => {
      const c = plan.ball ? local(plan.ball) : middle(p, pr, 1);
      spin.position.copy(c);
      // On the floor it rolls; down the wall too.
      if (gym) spin.rotation.set(c.z / r, 0, pr === "gball" ? -c.x / r : c.y / r);
      else {
        // it turns with the hands that hold it: from palm to palm, and ahead where the fingers point
        const { R, L } = plan.side,
          across = L.pm.clone().sub(R.pm).normalize(),
          on = R.hd.clone().add(L.hd);
        on.addScaledVector(across, -on.dot(across)).normalize();
        spin.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(on, V().crossVectors(across, on), across));
      }
    });
  }
  if (pr === "curl-m") {
    board(P(78, 132.5), P(182, 132.5), 3.5, 17);
    legs([90, 170], 136, 13);
    roller(1, P(90, 140, 13));
    handles((p, s) => V(p.x, 171.5 - 135, 14 * s));
  }
  if (pr === "ext-m") {
    board(P(80, 132.5), P(132, 132.5), 3.5, 18);
    board(P(84, 130), P(74.5, 76), 3.5, 17);
    legs([88, 124], 136, 14);
    roller(-1, P(124, 141, 14));
    handles((p, s) => V(p.x, p.y, 15 * s));
  }
  if (pr === "pad") {
    const p = cyl(4.6, 44, "pad");
    p.rotation.x = Math.PI / 2;
    p.position.copy(P(52, 151));
    for (const s of [1, -1]) rod(P(52, 151, 23 * s), P(52, 171, 23 * s));
    rod(P(52, 151, -23), P(52, 151, 23), 1.6, "steel");
  }
  return {
    group: g,
    wall: M.wall,
    update: (o) => done.forEach((f) => f(o)),
    dispose() {
      g.traverse((m) => m.geometry?.dispose());
      Object.values(M).forEach((m) => m.dispose());
    },
  };
}
