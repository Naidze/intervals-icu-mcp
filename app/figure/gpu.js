// The athlete in the phone app: the website's own bodies, poses and studio (src/watts/figure/real/), drawn with WebGPU.
// The skin here is the website's `dress` (web.js there) in three.js's node language, which becomes a program for each
// phone's graphics chip. Change the two together: app/tools/compare.mjs puts them side by side.
//
// "three" means "three/webgpu" throughout the app (metro.config.js).
import * as THREE from "three";
import {
  BRDF_Lambert,
  clamp,
  diffuseColor,
  diffuseContribution,
  dot,
  Fn,
  float,
  frontFacing,
  materialColor,
  max,
  mix,
  mrt,
  normalize,
  normalLocal,
  normalMap,
  ivec2,
  normalView,
  pass,
  screenCoordinate,
  positionLocal,
  sin,
  smoothstep,
  sqrt,
  step,
  texture,
  textureLoad,
  textureSize,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
  materialReference,
} from "three/tsl";
import { ao } from "three/addons/tsl/display/GTAONode.js";
import { denoise } from "three/addons/tsl/display/DenoiseNode.js";
import { look } from "../../src/watts/figure/real/athlete.js";
import { glow } from "./glow.js";
import { studio as open } from "../../src/watts/figure/real/studio.js";

const clay = uniform(0).onRenderUpdate(() => look.clay.value),
  flex = uniform(0).onRenderUpdate(() => look.flex.value),
  clayColor = uniform(look.clayColor.value);

// Light travels a little way through skin: a soft, reddish edge to the shade.
class Skin extends THREE.PhysicalLightingModel {
  direct(light, builder) {
    super.direct(light, builder);
    const ndl = dot(normalView, light.lightDirection),
      hard = clamp(ndl, 0, 1);
    const wrap = vec3(0.22, 0.07, 0.04).mul(clay.mul(-0.7).add(1)),
      soft = mix(vec3(hard), max(vec3(0), wrap.add(ndl).div(wrap.add(1))), 0.8);
    light.reflectedLight.directDiffuse.addAssign(
      soft
        .sub(hard)
        .mul(light.lightColor)
        .mul(BRDF_Lambert({ diffuseColor: diffuseContribution })),
    );
  }
}
class SkinMaterial extends THREE.MeshPhysicalNodeMaterial {
  static get type() {
    return "SkinMaterial";
  }
  setupLightingModel() {
    return new Skin();
  }
  setupLighting(builder) {
    return clamp(super.setupLighting(builder), vec3(0), diffuseColor.rgb.mul(2.2).add(0.35));
  }
}

/** Skin, clothes and hair in one material, with the working muscles drawn on it (see web.js). */
function dress(from, work) {
  const { map, normalMap: relief, roughnessMap, specularIntensity, side } = from,
    mat = new SkinMaterial();
  Object.assign(mat, { map, normalMap: relief, roughnessMap, specularIntensity, side });
  // The map of working muscles changes with the exercise.
  const muscles = texture(work.value);
  Object.defineProperty(work, "value", {
    get: () => muscles.value,
    set: (t) => {
      muscles.value = t;
    },
  });

  const at = uv(),
    here = muscles.sample(at),
    mk = here.mul(frontFacing.select(1, 0)).toVar(),
    on = smoothstep(0.2, 0.6, max(mk.r, mk.g)).toVar();
  const main = smoothstep(0.2, 0.6, mk.r),
    help = smoothstep(0.2, 0.6, mk.g);
  const swell = muscles.sample(at).level(0);
  mat.positionNode = positionLocal.add(normalLocal.mul(swell.r.mul(0.5).add(swell.g.mul(0.2)).mul(flex)));

  const plain = mix(materialColor.rgb, clayColor.mul(0.72), clay).toVar();
  mat.colorNode = Fn(() => {
    // Dark between the bundles, bright on top, fine fibres along them.
    const cloth = dot(plain, vec3(0.3, 0.6, 0.1))
        .min(0.4)
        .mul(0.32)
        .add(0.78),
      thread = sin(mk.b.mul(70)).mul(0.5).add(0.5);
    const tone = clamp(smoothstep(0.16, 0.8, mk.b).mul(0.88).add(thread.mul(0.12)), 0, 1);
    const red = mix(vec3(0.13, 0.005, 0.005), vec3(0.66, 0.035, 0.022), tone),
      amber = mix(vec3(0.36, 0.1, 0.012), vec3(0.92, 0.4, 0.06), tone);
    return vec4(mix(mix(plain, amber.mul(cloth), help.mul(0.92)), red.mul(cloth), main.mul(0.94)), 1);
  })();
  mat.roughnessNode = Fn(() => {
    const shine = materialReference("roughnessMap", "texture").g,
      skin = smoothstep(0.03, 0.12, plain.r.sub(plain.b)).mul(step(plain.g, plain.r));
    const rough = mix(mix(float(0.88), clamp(shine.mul(-1.3).add(0.6), 0.32, 0.6), skin), 0.7, clay);
    return mix(rough, 0.46, on.mul(0.8));
  })();
  mat.normalNode = normalMap(
    Fn(() => {
      // Each muscle bulges, its bundles a little too.
      const n = materialReference("normalMap", "texture").xyz.mul(2).sub(1).toVar(),
        xy = n.xy.mul(clay.oneMinus()).toVar();
      const rise = (p) => {
          const e = muscles.sample(p);
          return max(e.r, e.g).mul(0.5).add(e.b.mul(0.42));
        },
        px = vec2(1.6).div(vec2(textureSize(muscles, 0)));
      const x = vec2(px.x, 0),
        y = vec2(0, px.y),
        bulge = vec2(rise(at.sub(x)).sub(rise(at.add(x))), rise(at.sub(y)).sub(rise(at.add(y))));
      xy.assign(mix(xy, xy.mul(0.35).add(clamp(bulge.mul(1.5), -0.75, 0.75)), on));
      const z = mix(n.z, sqrt(max(0.1, dot(xy, xy).oneMinus())), step(0.01, on));
      return vec3(xy, z).mul(0.5).add(0.5);
    })(),
  );
  from.dispose();
  return mat;
}

const drawing = {
  dress,
  glow,
  sky() {
    const m = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide }),
      y = normalize(positionLocal).y;
    m.colorNode = mix(
      vec3(0.2, 0.19, 0.18),
      mix(vec3(0.42, 0.42, 0.43), vec3(0.9, 0.93, 1), smoothstep(0, 1, y)),
      smoothstep(-0.35, 0.1, y),
    );
    return m;
  },
  folds(renderer, scene, camera) {
    // How far away and which way everything faces, without smoothed edges: the shader can't read those from a smoothed picture.
    const shape = pass(scene, camera, { samples: 0 });
    shape.setMRT(mrt({ output: vec4(normalView, 1) }));
    const normal = shape.getTextureNode(),
      depth = shape.getTextureNode("depth"),
      view = pass(scene, camera, { samples: 4 }),
      picture = view.getTextureNode();
    const dark = ao(depth, normal, camera);
    dark.radius.value = 14;
    dark.thickness.value = 6;
    dark.scale.value = 1.15;
    dark.samples.value = 12;
    dark.resolutionScale = 0.5;
    const smooth = denoise(dark.getTextureNode(), depth, normal, camera);
    const all = new THREE.RenderPipeline(renderer);
    all.outputNode = vec4(picture.rgb.mul(mix(1, smooth.r, 0.85)), picture.a);
    return {
      draw: () => all.render(),
      dispose() {
        shape.dispose();
        view.dispose();
        dark.dispose();
        all.dispose();
      },
    };
  },
};

/**
 * Which muscles light up, painted by the graphics chip: dot by dot it takes a phone's JavaScript seconds (the same is done
 * that way in `paint`, athlete.js). `area`: a part of the body, `kinds`: for each muscle 1 (main), 2 (helping) or 0.
 */
function painter(renderer, area, kinds) {
  const make = () => {
    const { n, ids } = area,
      map = new THREE.DataTexture(ids, n, n),
      list = new THREE.DataTexture(new Uint8Array(32 * 4), 32, 1);
    map.needsUpdate = true;
    const out = new THREE.RenderTarget(n, n, {
      depthBuffer: false,
      generateMipmaps: true,
      magFilter: THREE.LinearFilter,
      minFilter: THREE.LinearMipmapLinearFilter,
      anisotropy: 4,
    });
    const m = new THREE.NodeMaterial();
    Object.assign(m, { depthTest: false, depthWrite: false, blending: THREE.NoBlending });
    m.fragmentNode = Fn(() => {
      const at = ivec2(screenCoordinate.xy),
        spot = (x, y) => {
          const s = textureLoad(map, clamp(at.add(ivec2(x, y)), ivec2(0), ivec2(n - 1))),
            on = textureLoad(
              list,
              ivec2(
                s.r
                  .mul(255 / 12)
                  .add(0.5)
                  .toInt(),
                0,
              ),
            );
          return vec4(on.r.mul(s.g), on.g.mul(s.g), s.b, s.g);
        };
      const mid = spot(0, 0).toVar(),
        soft = mid.mul(2).add(spot(-1, 0)).add(spot(1, 0)).add(spot(0, -1)).add(spot(0, 1)).div(6).toVar();
      return vec4(soft.rg, mid.b, soft.a);
    })();
    return { list, out, quad: new THREE.QuadMesh(m) };
  };
  const { list, out, quad } = (area.painter ||= make());
  list.image.data.fill(0);
  kinds.forEach((k, i) => {
    if (k) list.image.data[i * 4 + k - 1] = 255;
  });
  list.needsUpdate = true;
  const was = renderer.getRenderTarget();
  renderer.setRenderTarget(out);
  quad.render(renderer);
  renderer.setRenderTarget(was);
  return out.texture;
}

/**
 * `files`: how the phone (or a test page) reads files and pictures: { bytes, image, pixels }, see web.js.
 * `context`, `device`: the canvas's own and the graphics chip, when they're there already.
 */
export const studio = (canvas, who, { files, context, device, ...o }) => {
  let r = null;
  const renderer = async () => {
    r = new THREE.WebGPURenderer({
      canvas,
      antialias: true,
      alpha: true,
      ...(context && { context }),
      ...(device && { device }),
    });
    await r.init();
    return r;
  };
  return open(canvas, who, {
    ...o,
    gear: { ...drawing, ...files, renderer, paint: (area, kinds) => painter(r, area, kinds) },
  });
};
