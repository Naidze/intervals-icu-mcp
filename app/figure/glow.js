// The Glow look in the phone app: the website's figure of light (src/watts/figure/real/glow.js) in three.js's node
// language, with the same numbers. Change the two together: `node app/tools/compare.mjs out.png <exercise> --glow`.
import * as THREE from "three";
import {
  clamp,
  cross,
  dFdx,
  dFdy,
  dot,
  exp,
  float,
  Fn,
  fract,
  fwidth,
  inverseSqrt,
  length,
  log,
  max,
  min,
  mix,
  normalize,
  normalLocal,
  normalViewGeometry,
  positionLocal,
  positionView,
  positionWorld,
  pow,
  screenCoordinate,
  sin,
  smoothstep,
  step,
  texture,
  textureSize,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
} from "three/tsl";

const dot1 = (...c) => {
  const t = new THREE.DataTexture(new Uint8Array([...c, 255]), 1, 1);
  t.needsUpdate = true;
  return t;
};
const NONE = dot1(0, 0, 0),
  FLAT = dot1(128, 128, 255);

export function glow(renderer, scene, camera, look) {
  const hue = uniform(new THREE.Color()),
    hot = uniform(new THREE.Color()),
    flex = uniform(0).onRenderUpdate(() => look.flex.value),
    mirrored = uniform(0),
    deep = uniform(40);
  /** `body`: { work, relief }, texture nodes of a part of the body. Without it: a thing, `dim` as bright. */
  const make = ({ body, dim = 1 } = {}) => {
    // Seen from both sides: the reflection looks at them the other way round.
    const m = new THREE.NodeMaterial();
    m.side = THREE.DoubleSide;
    if (body) {
      const w = body.work.sample(uv()).level(0);
      m.positionNode = positionLocal.add(normalLocal.mul(w.r.mul(0.5).add(w.g.mul(0.2)).mul(flex)));
    }
    m.fragmentNode = Fn(() => {
      const at = uv(),
        v = normalize(positionView.negate()),
        n = normalize(normalViewGeometry).toVar();
      n.mulAssign(step(0, dot(n, v)).mul(2).sub(1));
      const crease = float(0).toVar(),
        line = float(0).toVar(),
        bend = float(0).toVar();
      if (body) {
        const m = body.relief.sample(at).xyz.mul(2).sub(1).toVar(),
          a = dFdx(positionView).toVar(),
          b = dFdy(positionView).toVar(),
          s = dFdx(at).toVar(),
          t = dFdy(at).toVar();
        const p = cross(b, n).toVar(),
          q = cross(n, a).toVar(),
          T = p.mul(s.x).add(q.mul(t.x)).toVar(),
          B = p.mul(s.y).add(q.mul(t.y)).toVar();
        const k = inverseSqrt(max(max(dot(T, T), dot(B, B)), 1e-20)).toVar();
        crease.assign(smoothstep(0.12, 0.75, length(m.xy)));
        const px = vec2(2.5)
            .div(vec2(textureSize(body.work, 0)))
            .toVar(),
          x = vec2(px.x, 0),
          y = vec2(0, px.y),
          edge = (d) => body.work.sample(at.add(d)).a.sub(body.work.sample(at.sub(d)).a);
        const g = vec2(edge(x), edge(y)).toVar();
        line.assign(smoothstep(0.1, 0.55, length(g)));
        const xy = m.xy.mul(1.5).sub(g.mul(0.75)).toVar();
        n.assign(
          normalize(
            T.mul(k)
              .mul(xy.x)
              .add(B.mul(k).mul(xy.y))
              .add(n.mul(max(0.35, m.z))),
          ),
        );
      } else bend.assign(clamp(length(fwidth(n)).mul(1.6), 0, 1));
      const away = clamp(dot(n, v), 0, 1).oneMinus().toVar(),
        rim = pow(away, 2.4).toVar(),
        edge = pow(away, 6),
        top = max(0, dot(n, normalize(vec3(0.35, 0.9, 0.25)))).toVar();
      const c = hue
        .mul(
          away
            .mul(away)
            .mul(body ? 0.2 : 0.1)
            .add(0.03)
            .add(top.mul(top).mul(0.07))
            .add(rim.mul(1.5))
            .add(crease.mul(0.22))
            .add(line.mul(0.05))
            .add(bend.mul(0.5)),
        )
        .add(
          hot.mul(
            edge
              .mul(2.2)
              .add(rim.mul(top.mul(0.7).add(0.35)))
              .add(crease.mul(away).mul(0.25)),
          ),
        )
        .toVar();
      if (body) {
        // The muscles that work: red the main ones, orange those that help, brighter the harder they work.
        const mk = body.work.sample(at).toVar(),
          main = smoothstep(0.2, 0.6, mk.r),
          help = smoothstep(0.2, 0.6, mk.g),
          fibre = smoothstep(0.15, 0.9, mk.b).mul(0.88).add(0.12);
        const lit = flex.mul(0.75).add(0.4).mul(fibre).mul(top.mul(0.5).add(0.75)).add(rim.mul(0.7)).toVar();
        c.assign(mix(c, vec3(1, 0.025, 0.01).mul(lit).mul(1.7), main.mul(0.94)));
        c.assign(mix(c, vec3(1, 0.27, 0.01).mul(lit).mul(1.25), help.mul(0.9)));
      } else c.mulAssign(0.5 * dim);
      c.mulAssign(mix(1, exp(positionWorld.y.abs().negate().div(deep)), mirrored));
      return vec4(c, 1);
    })();
    return m;
  };

  const target = (samples = 0, depthBuffer = false) =>
    new THREE.RenderTarget(4, 4, { type: THREE.HalfFloatType, samples, depthBuffer });
  const full = target(4, true),
    mirror = target(0, true),
    a = target(),
    b = target(),
    c = target(),
    d = target(),
    e = target(),
    f = target();
  const quad = (node) => {
    const m = new THREE.NodeMaterial();
    Object.assign(m, { depthTest: false, depthWrite: false, fragmentNode: node });
    return new THREE.QuadMesh(m);
  };
  // A soft blur along one direction, nine looks.
  const smear = (from, to) => {
    const way = uniform(new THREE.Vector2()),
      t = texture(from.texture),
      at = uv();
    const q = quad(
      [0.17, 0.12, 0.07, 0.04].reduce(
        (s, w, i) =>
          s.add(
            t
              .sample(at.add(way.mul(i + 1)))
              .add(t.sample(at.sub(way.mul(i + 1))))
              .mul(w),
          ),
        t.sample(at).mul(0.2),
      ),
    );
    return (x, y) => {
      way.value.set(x, y);
      renderer.setRenderTarget(to);
      q.render(renderer);
    };
  };
  const blur = {
    me: smear(mirror, e),
    ef: smear(e, f),
    fa: smear(full, a),
    ab: smear(a, b),
    bc: smear(b, c),
    cd: smear(c, d),
  };

  const page = uniform(new THREE.Color()),
    paint = uniform(new THREE.Color()),
    soft = uniform(0),
    wet = uniform(1),
    foot = uniform(0.2);
  const last = quad(
    Fn(() => {
      // Up is down in WebGPU's pictures: `up` counts from the bottom, as on the website.
      const at = uv(),
        up = at.y.oneMinus(),
        s = texture(full.texture).sample(at).toVar(),
        see = (t) => texture(t.texture).sample(at).rgb;
      const o = vec2(at.x.sub(0.5), up.sub(foot))
        .mul(vec2(1.5, mix(4.2, 1.5, step(foot, up))))
        .toVar();
      const c = log(page.oneMinus())
        .div(-1.35)
        .add(hue.mul(0.014).mul(exp(dot(o, o).mul(-7))))
        .add(see(f).mul(wet))
        .toVar();
      c.assign(c.mul(s.a.oneMinus()).add(s.rgb));
      c.addAssign(see(b).mul(0.34).add(see(d).mul(0.42)).mul(s.a.mul(-0.75).add(1)));
      c.assign(exp(c.mul(-1.35)).oneMinus());
      c.assign(
        mix(
          c.mul(12.92),
          pow(max(c, vec3(0)), vec3(1 / 2.4))
            .mul(1.055)
            .sub(0.055),
          step(0.0031308, c),
        ),
      );
      const m = smoothstep(vec2(0), vec2(0.1, 0.14), min(at, at.oneMinus()));
      c.assign(mix(c, paint, m.x.mul(m.y).oneMinus().mul(soft).mul(s.a.oneMinus())));
      const grain = fract(sin(dot(screenCoordinate.xy, vec2(12.9898, 78.233))).mul(43758.5453));
      return vec4(c.add(grain.sub(0.5).div(255)), 1);
    })(),
  );

  // The reflection: the scene seen by a camera upside down under the floor (the website turns the scene over instead, but
  // the body's bones are worked out once a picture here).
  const under = new THREE.PerspectiveCamera(),
    over = new THREE.Matrix4().makeScale(1, -1, 1);
  under.matrixAutoUpdate = under.matrixWorldAutoUpdate = false;
  scene.traverse((m) => {
    if (m.material?.isMeshBasicMaterial) m.material.side = THREE.DoubleSide;
  });

  let W = 0,
    H = 0;
  const size = (w, h) => {
    if (w === W && h === H) return;
    W = w;
    H = h;
    full.setSize(w, h);
    mirror.setSize(w >> 1, h >> 1);
    for (const t of [a, b, e, f]) t.setSize(w >> 2, h >> 2);
    for (const t of [c, d]) t.setSize(w >> 4, h >> 4);
  };
  const parts = [],
    zero = new THREE.Vector3();
  return {
    thing: make(),
    wall: make({ dim: 0.3 }),
    /** One part of the body in light; `work`: which muscles work, `relief()`: its relief, once that has loaded. */
    part(work, relief) {
      const body = { work: texture(work.value || NONE), relief: texture(FLAT) };
      parts.push(() => {
        body.work.value = work.value || NONE;
        body.relief.value = relief() || FLAT;
      });
      return make({ body });
    },
    hue: ([color, edge]) => {
      hue.value.set(color);
      hot.value.set(edge);
    },
    /** The page it stands on, when that's dark: the edges melt into it. Otherwise (null) it's a dark panel. */
    page(color) {
      soft.value = color ? 1 : 0;
      page.value.set(color || "#040506");
      paint.value.setStyle(color || "#040506", THREE.LinearSRGBColorSpace);
    },
    draw(w, h, pitch, far) {
      size(w, h);
      for (const now of parts) now();
      deep.value = far;
      wet.value = 0.5 * Math.pow(Math.max(0, 1 - Math.sin(Math.max(0, pitch))), 1.5);
      camera.updateMatrixWorld();
      foot.value = zero.set(0, 0, 0).project(camera).y * 0.5 + 0.5;
      if (wet.value > 0.02) {
        mirrored.value = 1;
        Object.assign(under, { fov: camera.fov, aspect: camera.aspect, near: camera.near, far: camera.far });
        under.updateProjectionMatrix();
        under.matrixWorld.multiplyMatrices(over, camera.matrixWorld);
        under.matrixWorldInverse.multiplyMatrices(camera.matrixWorldInverse, over);
        renderer.setRenderTarget(mirror);
        renderer.render(scene, under);
        mirrored.value = 0;
        blur.me(0, 2.6 / (h >> 2));
        blur.ef(0.5 / (w >> 2), 1.2 / (h >> 2));
      }
      renderer.setRenderTarget(full);
      renderer.render(scene, camera);
      blur.fa(1 / (w >> 2), 0);
      blur.ab(0, 1 / (h >> 2));
      blur.bc(1 / (w >> 4), 0);
      blur.cd(0, 1 / (h >> 4));
      renderer.setRenderTarget(null);
      // The last picture has its own way from light to colours.
      const { toneMapping, outputColorSpace } = renderer;
      renderer.toneMapping = THREE.NoToneMapping;
      renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
      last.render(renderer);
      Object.assign(renderer, { toneMapping, outputColorSpace });
    },
  };
}
