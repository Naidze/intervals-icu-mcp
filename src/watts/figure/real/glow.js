// The Glow look: the athlete as a figure of light on a dark floor. Bright where the body turns away from you, dark where
// it faces you, thin lines between the muscles. The working muscles keep their red and orange. Its own materials and its
// own way of drawing: the figure, its reflection in the floor, and a soft light around both.
import * as THREE from "three";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";

const dot = (...c) => {
  const t = new THREE.DataTexture(new Uint8Array([...c, 255]), 1, 1);
  t.needsUpdate = true;
  return t;
};
const NONE = dot(0, 0, 0),
  FLAT = dot(128, 128, 255);

const vertex = `
  #include <common>
  #include <skinning_pars_vertex>
  uniform sampler2D uWork;uniform float uFlex;
  varying vec3 vN,vP;varying vec2 vSk;varying float vHigh;
  void main(){
    vec3 transformed=position,objectNormal=normal;
    vSk=uv;
    vec2 w=texture2D(uWork,uv).rg;
    transformed+=normal*(w.x*.5+w.y*.2)*uFlex;
    #include <skinbase_vertex>
    #include <skinnormal_vertex>
    #include <skinning_vertex>
    vec4 at=modelMatrix*vec4(transformed,1.);
    vHigh=abs(at.y);
    at=viewMatrix*at;
    vP=at.xyz;
    vN=normalMatrix*objectNormal;
    gl_Position=projectionMatrix*at;
  }`;
const fragment = `
  uniform sampler2D uWork,uRelief;uniform vec3 uHue,uHot;uniform float uFlex,uThing,uMirror,uDeep,uDim;
  varying vec3 vN,vP;varying vec2 vSk;varying float vHigh;
  void main(){
    vec3 n=normalize(vN),v=normalize(-vP);
    if(dot(n,v)<0.)n=-n;
    vec4 mk=texture2D(uWork,vSk);
    float crease=0.,line=0.,bend=0.;
    if(uThing<.5){
      vec3 m=texture2D(uRelief,vSk).xyz*2.-1.;
      vec3 a=dFdx(vP),b=dFdy(vP);vec2 s=dFdx(vSk),t=dFdy(vSk);
      vec3 p=cross(b,n),q=cross(n,a),T=p*s.x+q*t.x,B=p*s.y+q*t.y;
      float k=inversesqrt(max(max(dot(T,T),dot(B,B)),1e-20));
      crease=smoothstep(.12,.75,length(m.xy));
      vec2 px=2.5/vec2(textureSize(uWork,0));
      vec2 g=vec2(texture2D(uWork,vSk+vec2(px.x,0.)).a-texture2D(uWork,vSk-vec2(px.x,0.)).a,texture2D(uWork,vSk+vec2(0.,px.y)).a-texture2D(uWork,vSk-vec2(0.,px.y)).a);
      line=smoothstep(.1,.55,length(g));
      m.xy=m.xy*1.5-g*.75;
      n=normalize(T*k*m.x+B*k*m.y+n*max(.35,m.z));
    }else bend=clamp(length(fwidth(n))*1.6,0.,1.);
    float away=1.-clamp(dot(n,v),0.,1.),rim=pow(away,2.4),edge=pow(away,6.),top=max(0.,dot(n,normalize(vec3(.35,.9,.25))));
    vec3 c=uHue*(.03+mix(.2,.1,uThing)*away*away+.07*top*top+rim*1.5+crease*.22+line*.05+bend*.5)+uHot*(edge*2.2+rim*(.35+top*.7)+crease*away*.25);
    c*=mix(1.,.5*uDim,uThing);
    // The muscles that work: red the main ones, orange those that help, brighter the harder they work.
    float main=smoothstep(.2,.6,mk.r),help=smoothstep(.2,.6,mk.g),fibre=.12+.88*smoothstep(.15,.9,mk.b);
    float lit=(.4+.75*uFlex)*fibre*(.75+.5*top)+rim*.7;
    c=mix(c,vec3(1.,.025,.01)*lit*1.7,main*.94);
    c=mix(c,vec3(1.,.27,.01)*lit*1.25,help*.9);
    c*=mix(1.,exp(-vHigh/uDeep),uMirror);
    gl_FragColor=vec4(c,1.);
  }`;
const flat = "varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}";

export function glow(renderer, scene, camera, look) {
  const all = {
    uHue: { value: new THREE.Color() },
    uHot: { value: new THREE.Color() },
    uFlex: look.flex,
    uMirror: { value: 0 },
    uDeep: { value: 40 },
  };
  const make = (own, side = THREE.FrontSide) =>
    new THREE.ShaderMaterial({
      uniforms: {
        ...all,
        uWork: { value: NONE },
        uRelief: { value: FLAT },
        uThing: { value: 0 },
        uDim: { value: 1 },
        ...own,
      },
      vertexShader: vertex,
      fragmentShader: fragment,
      side,
    });
  const thing = make({ uThing: { value: 1 } }, THREE.DoubleSide);
  const wall = make({ uThing: { value: 1 }, uDim: { value: 0.3 } }, THREE.DoubleSide);
  const target = (samples = 0, depthBuffer = false) =>
    new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples, depthBuffer });
  const full = target(4, true),
    mirror = target(0, true),
    a = target(),
    b = target(),
    c = target(),
    d = target(),
    e = target(),
    f = target();
  // A soft blur along one direction, nine looks.
  const blur = new THREE.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: { t: { value: null }, d: { value: new THREE.Vector2() } },
    vertexShader: flat,
    fragmentShader: `
    uniform sampler2D t;uniform vec2 d;varying vec2 vUv;
    void main(){vec4 s=texture2D(t,vUv)*.2;for(int i=1;i<5;i++){float w=i==1?.17:i==2?.12:i==3?.07:.04;s+=(texture2D(t,vUv+d*float(i))+texture2D(t,vUv-d*float(i)))*w;}gl_FragColor=s;}`,
  });
  const last = new THREE.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    uniforms: {
      body: { value: full.texture },
      near: { value: b.texture },
      far: { value: d.texture },
      below: { value: f.texture },
      uHue: all.uHue,
      page: { value: new THREE.Color() },
      paint: { value: new THREE.Color() },
      soft: { value: 0 },
      wet: { value: 1 },
      foot: { value: 0.2 },
    },
    vertexShader: flat,
    fragmentShader: `
    uniform sampler2D body,near,far,below;uniform vec3 uHue,page,paint;uniform float soft,wet,foot;varying vec2 vUv;
    float grain(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
    void main(){
      vec4 s=texture2D(body,vUv);
      vec2 o=(vUv-vec2(.5,foot))*vec2(1.5,vUv.y>foot?1.5:4.2);
      vec3 room=-log(1.-page)/1.35+uHue*.014*exp(-dot(o,o)*7.);
      vec3 c=room+texture2D(below,vUv).rgb*wet;
      c=c*(1.-s.a)+s.rgb;
      c+=(texture2D(near,vUv).rgb*.34+texture2D(far,vUv).rgb*.42)*(1.-.75*s.a);
      c=1.-exp(-c*1.35);
      c=mix(c*12.92,1.055*pow(max(c,vec3(0.)),vec3(1./2.4))-.055,step(.0031308,c));
      vec2 m=smoothstep(vec2(0.),vec2(.1,.14),min(vUv,1.-vUv));
      c=mix(c,paint,(1.-m.x*m.y)*soft*(1.-s.a));
      gl_FragColor=vec4(c+(grain(gl_FragCoord.xy)-.5)/255.,1.);
    }`,
  });
  const quad = new FullScreenQuad(blur);
  const smear = (from, to, x, y) => {
    quad.material = blur;
    blur.uniforms.t.value = from.texture;
    blur.uniforms.d.value.set(x, y);
    renderer.setRenderTarget(to);
    quad.render(renderer);
  };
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
  const black = new THREE.Color(0),
    was = new THREE.Color();
  return {
    thing,
    wall,
    /** One part of the body in light; `work`: which muscles work, `relief()`: its relief, once that has loaded. */
    part: (work, relief) => {
      const m = make({ uWork: work });
      m.userData.relief = relief;
      m.onBeforeRender = () => {
        m.uniforms.uRelief.value = relief() || FLAT;
      };
      return m;
    },
    hue: ([color, hot]) => {
      all.uHue.value.set(color);
      all.uHot.value.set(hot);
    },
    /** The page it stands on, when that's dark: the edges melt into it. Otherwise (null) it's a dark panel. */
    page: (color) => {
      last.uniforms.soft.value = color ? 1 : 0;
      last.uniforms.page.value.set(color || "#040506");
      last.uniforms.paint.value.setStyle(color || "#040506", THREE.LinearSRGBColorSpace);
    },
    draw(w, h, pitch, deep) {
      size(w, h);
      all.uDeep.value = deep;
      const alpha = renderer.getClearAlpha();
      renderer.getClearColor(was);
      renderer.setClearColor(black, 0);
      // The reflection: the same scene upside down under the floor.
      const wet = 0.5 * Math.pow(Math.max(0, 1 - Math.sin(Math.max(0, pitch))), 1.5);
      last.uniforms.wet.value = wet;
      last.uniforms.foot.value = new THREE.Vector3(0, 0, 0).project(camera).y * 0.5 + 0.5;
      if (wet > 0.02) {
        all.uMirror.value = 1;
        scene.scale.y = -1;
        renderer.setRenderTarget(mirror);
        renderer.clear();
        renderer.render(scene, camera);
        scene.scale.y = 1;
        all.uMirror.value = 0;
        smear(mirror, e, 0, 2.6 / (h >> 2));
        smear(e, f, 0.5 / (w >> 2), 1.2 / (h >> 2));
      }
      renderer.setRenderTarget(full);
      renderer.clear();
      renderer.render(scene, camera);
      smear(full, a, 1 / (w >> 2), 0);
      smear(a, b, 0, 1 / (h >> 2));
      smear(b, c, 1 / (w >> 4), 0);
      smear(c, d, 0, 1 / (h >> 4));
      renderer.setRenderTarget(null);
      quad.material = last;
      quad.render(renderer);
      renderer.setClearColor(was, alpha);
    },
  };
}
