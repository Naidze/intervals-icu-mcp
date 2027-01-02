// The athlete on the website: drawn with WebGL. Bundled into athlete.js (scripts/build-figure.mjs) and loaded by client.js
// where there's an athlete that moves. The phone app draws the same athlete with WebGPU (app/figure/gpu.js).
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { GTAOPass } from "three/addons/postprocessing/GTAOPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { look } from "./athlete.js";
import { glow } from "./glow.js";
import { studio as open } from "./studio.js";

const loader = new THREE.TextureLoader(),
  image = (url) => loader.loadAsync(url);

/**
 * Skin, clothes and hair in one material. The working muscles show as muscles: their shape and fibres come from a map
 * (`work`: red = main, green = helping, blue = fibres), and they swell a little as they work. In the light look
 * everything else is plain grey, and the pictures of skin and clothes aren't needed.
 */
function dress(mat, work) {
  mat.customProgramCacheKey = () => "body";
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uWork: work, uClay: look.clay, uClayC: look.clayColor, uFlex: look.flex });
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nuniform sampler2D uWork;uniform float uFlex;varying vec2 vSk;")
      .replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvSk=uv;{vec2 w=texture2D(uWork,uv).rg;transformed+=objectNormal*(w.x*.5+w.y*.2)*uFlex;}",
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        varying vec2 vSk;uniform sampler2D uWork;uniform float uClay;uniform vec3 uClayC;vec4 mk;float mOn;
        float rise(vec2 q){vec4 e=texture2D(uWork,q);return max(e.r,e.g)*.5+e.b*.42;}`,
      )
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
        diffuseColor.rgb=mix(diffuseColor.rgb,uClayC*.72,uClay);
        mk=gl_FrontFacing?texture2D(uWork,vSk):vec4(0.);mOn=smoothstep(.2,.6,max(mk.r,mk.g));`,
      )
      .replace(
        "#include <roughnessmap_fragment>",
        `
        float shine=0.;
        #ifdef USE_ROUGHNESSMAP
        shine=texture2D(roughnessMap,vRoughnessMapUv).g;
        #endif
        vec3 tc=diffuseColor.rgb;
        float skin=smoothstep(.03,.12,tc.r-tc.b)*step(tc.g,tc.r);
        float roughnessFactor=mix(mix(.88,clamp(.6-shine*1.3,.32,.6),skin),.7,uClay);
        if(mOn>.01){// dark between the bundles, bright on top, fine fibres along them
          float cloth=.78+.32*min(.4,dot(tc,vec3(.3,.6,.1))),thread=.5+.5*sin(mk.b*70.),tone=clamp(smoothstep(.16,.8,mk.b)*.88+thread*.12,0.,1.);
          vec3 red=mix(vec3(.13,.005,.005),vec3(.66,.035,.022),tone),amber=mix(vec3(.36,.1,.012),vec3(.92,.4,.06),tone);
          diffuseColor.rgb=mix(diffuseColor.rgb,amber*cloth,smoothstep(.2,.6,mk.g)*.92);
          diffuseColor.rgb=mix(diffuseColor.rgb,red*cloth,smoothstep(.2,.6,mk.r)*.94);
          roughnessFactor=mix(roughnessFactor,.46,mOn*.8);
        }`,
      )
      .replace(
        "#include <normal_fragment_maps>",
        THREE.ShaderChunk.normal_fragment_maps.replace(
          "mapN.xy *= normalScale;",
          `mapN.xy*=normalScale*(1.-uClay);
        if(mOn>.01){// each muscle bulges, its bundles a little too
          vec2 px=1.6/vec2(textureSize(uWork,0));
          mapN.xy=mix(mapN.xy,mapN.xy*.35+clamp(vec2(rise(vSk-vec2(px.x,0.))-rise(vSk+vec2(px.x,0.)),rise(vSk-vec2(0.,px.y))-rise(vSk+vec2(0.,px.y)))*1.5,-.75,.75),mOn);
          mapN.z=sqrt(max(.1,1.-dot(mapN.xy,mapN.xy)));
        }`,
        ),
      )
      // Light travels a little way through skin: a soft, reddish edge to the shade.
      .replace(
        "#include <lights_physical_pars_fragment>",
        THREE.ShaderChunk.lights_physical_pars_fragment.replace(
          "reflectedLight.directDiffuse += irradiance * BRDF_Lambert",
          `
        float ndl=dot(geometryNormal,directLight.direction);
        vec3 wr=vec3(.22,.07,.04)*(1.-.7*uClay),soft=mix(vec3(dotNL),max(vec3(0.),(ndl+wr)/(1.+wr)),.8)*directLight.color;
        reflectedLight.directDiffuse+=soft*BRDF_Lambert`,
        ),
      )
      .replace(
        "#include <opaque_fragment>",
        "outgoingLight=clamp(outgoingLight,vec3(0.),diffuseColor.rgb*2.2+.35);\n#include <opaque_fragment>",
      );
  };
  return mat;
}
const gear = {
  /** A gzipped file, unpacked. */
  async bytes(url) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${url}: ${res.status}`);
    const buf = await res.arrayBuffer(),
      top = new Uint8Array(buf, 0, 2);
    // Some servers unpack it on the way.
    return top[0] === 0x1f && top[1] === 0x8b
      ? new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer()
      : buf;
  },
  /** A picture as a texture. */
  image,
  /** The dots of a square picture: `n` wide, four numbers each. */
  async pixels(url) {
    const map = await image(url),
      c = document.createElement("canvas"),
      c2 = c.getContext("2d", { willReadFrequently: true });
    c.width = c.height = map.image.width;
    c2.drawImage(map.image, 0, 0);
    map.dispose();
    return { n: c.width, data: c2.getImageData(0, 0, c.width, c.width).data };
  },
  dress,
  renderer: (canvas) =>
    new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" }),
  /** The walls of the room the body and the metal reflect. */
  sky: () =>
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      vertexShader:
        "varying vec3 p;void main(){p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
      fragmentShader:
        "varying vec3 p;void main(){float y=normalize(p).y;gl_FragColor=vec4(mix(vec3(.2,.19,.18),mix(vec3(.42,.42,.43),vec3(.9,.93,1.),smoothstep(0.,1.,y)),smoothstep(-.35,.1,y)),1.);}",
    }),
  /** Darker where the body folds or touches something: drawn first to a picture of its own. */
  folds(renderer, scene, camera) {
    let comp = null,
      W = 0,
      H = 0;
    return {
      draw(w, h) {
        if (!comp) {
          comp = new EffectComposer(
            renderer,
            new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: 4 }),
          );
          const ao = new GTAOPass(scene, camera, w, h);
          ao.updateGtaoMaterial({
            radius: 14,
            distanceExponent: 1.2,
            thickness: 6,
            scale: 1.15,
            samples: 12,
            distanceFallOff: 1,
            screenSpaceRadius: false,
          });
          ao.updatePdMaterial({
            lumaPhi: 10,
            depthPhi: 2,
            normalPhi: 3,
            radius: 5,
            radiusExponent: 1.5,
            rings: 2,
            samples: 12,
          });
          ao.blendIntensity = 0.85;
          for (const pass of [new RenderPass(scene, camera), ao, new OutputPass()]) comp.addPass(pass);
          comp.setPixelRatio(1);
        }
        if (W !== w || H !== h) comp.setSize((W = w), (H = h));
        comp.render();
      },
      dispose() {
        comp?.dispose();
        for (const pass of comp?.passes || []) pass.dispose();
      },
    };
  },
  glow,
};

export const studio = (canvas, who, o) => open(canvas, who, { ...o, gear });
