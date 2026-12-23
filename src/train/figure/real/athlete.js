// The realistic athlete: one human body (MakeHuman, public domain) on a skeleton. Any exercise from poses.ts can drive it:
// the poses give where hips, hands and feet are, and this file works out every bone from that.
// The files (public/watts-next/athlete/) come from scripts/athlete/, see its README.
// Scene: x forward, y up (the floor at 0), z to the athlete's right, in centimetres.
import * as THREE from "three";
import { holds } from "./holds.js";
import { BALLS, LYING, middle, onBall, sizeOf } from "./ball.js";
import { ROLLS, onFloor, onRoller } from "./roller.js";
import { ROLLER_R } from "../rolls.ts";

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const arr = (a) => V(a[0], a[1], a[2]);
const step = (a, b, x) => { const u = Math.max(0, Math.min(1, (x - a) / (b - a))); return u * u * (3 - 2 * u); };
const RAD = Math.PI / 180, ONE = V(1, 1, 1);
// The middle of what the upper arm, the forearm and the thigh turn round their own length, on the right side.
const MID = { u: 55 * RAD, f: 40 * RAD, t: 111 * RAD };
// What rests on the floor or a seat: the body settles on it, whatever the size of the person. `leg`: the kneeling shin
// comes along; `arm`: they lean on a forearm. Seats: how high, in poses.ts centimetres.
const RESTS = Object.fromEntries([
  ..."deadbug gluteb bridge gmarch hamwalk floorpress crunch situp situppress russian legraise hollow superman hamst fig4 knee butterfly seattwist lyingtwist cobra clam sideleg".split(" ").concat(LYING).map((id) => [id, {}]),
  ..."kneepush birddog openrot adductor child lats nordic hipflex anklerock pigeon abwheel".split(" ").map((id) => [id, { leg: 1 }]),
  ..."plank sideplank".split(" ").map((id) => [id, { arm: 1 }]), ["copenhagen", { arm: 1, foot: 43 }],
  ["benchpress", { seat: 41.9 }], ["latpull", { seat: 39 }], ["cablerow", { seat: 32.5 }], ["legext", { seat: 42.5 }], ["legcurl", { seat: 42.5 }],
]);

// How far a free ankle points or pulls up before it gives way (degrees from a right angle), and what a foot can stand on.
const POINT = 20, PULL = -15, ON = /^(box|bench|press|row|pad|bar-up$)/;

// Dumbbells that hang beside the legs.
const BESIDE = new Set(["dbsplit", "row", "farmer"]);
// How far a shoulder drops when the arm hangs down, and rises when it reaches up (degrees at the collarbone).
const DROP = 11, RISE = 24;

// ---------- the file: gzipped, a JSON header, then plain number arrays ----------
async function read(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  let buf = await res.arrayBuffer();
  // Some servers unpack it on the way.
  if (new Uint8Array(buf, 0, 2)[0] === 0x1f && new Uint8Array(buf, 0, 2)[1] === 0x8b) buf = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
  const n = new DataView(buf).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n)));
  const kinds = { q: Uint16Array, u1: Uint8Array, i1: Int8Array, u2: Uint16Array, u4: Uint32Array, f4: Float32Array };
  const get = (d) => {
    const a = new kinds[d.t](buf.slice(4 + n + d.o, 4 + n + d.o + d.n * kinds[d.t].BYTES_PER_ELEMENT));
    if (d.t !== "q") return a;
    const f = new Float32Array(a.length);
    for (let i = 0; i < a.length; i++) f[i] = d.lo[i % d.s] + (a[i] / 65535) * d.sc[i % d.s];
    return f;
  };
  return { head, get };
}

// ---------- materials ----------
export const look = { main: new THREE.Color("#b51d12"), help: new THREE.Color("#d9822b"), glow: { value: 1 }, clay: { value: 0 }, deep: { value: new THREE.Vector2() }, clayColor: { value: new THREE.Color("#a9afae") }, flex: { value: 0 }, fold: { value: 0 } };
const NOISE = `
float h3(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float ns(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z);}
vec3 bump(vec3 n,vec3 v,float h){vec3 a=dFdx(v),b=dFdy(v),r1=cross(b,n),r2=cross(n,a);float d=dot(a,r1);vec3 g=sign(d)*(dFdx(h)*r1+dFdy(h)*r2);return normalize(abs(d)*n-g);}`;
// The shirt ends a little higher than in the file, over the waist of the shorts: it hung under the seat in a deep bend.
// Where a thigh presses into the belly (uDeep: how much, right and left), the shirt gives way instead of coming out below.
const HEM = 105.2;
// Muscles light up in the material itself and swell a little as they work. kind: skin, top, shorts.
function dress(mat, kind, work) {
  mat.customProgramCacheKey = () => kind; // three would take the top and the shorts for one program
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uMain: { value: look.main }, uHelp: { value: look.help }, uGlow: look.glow, uFlex: look.flex, uFold: look.fold, uClay: look.clay, uClayC: look.clayColor, uDeep: look.deep, uWork: work });
    s.vertexShader = s.vertexShader
      .replace("#include <common>", `#include <common>\nvarying vec2 vSk;varying vec3 vRest;uniform float uFlex;uniform sampler2D uWork;${kind !== "skin" ? "attribute float hem;varying float vHem;" : ""}`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>\nvSk=uv;vRest=position;vec2 work=texture2D(uWork,uv).rg;${kind !== "skin" ? "vHem=hem;" : ""}transformed+=objectNormal*(work.x*.55+work.y*.2)*uFlex;`);
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", `#include <common>\nvarying vec2 vSk;varying vec3 vRest;uniform sampler2D uWork;uniform vec3 uMain,uHelp;uniform float uGlow,uFold,uClay;uniform vec2 uDeep;uniform vec3 uClayC;${kind !== "skin" ? "varying float vHem;" : ""}${NOISE}`)
      .replace("#include <map_fragment>", `#include <map_fragment>
        ${kind !== "skin" ? `float edge=${kind === "top" ? `min(vHem,vRest.y-${HEM}-mix(uDeep.y,uDeep.x,smoothstep(-2.,2.,vRest.z))*smoothstep(-1.,7.,vRest.x)*15.)` : "vHem"};if(edge<0.)discard;float seam=smoothstep(1.9,1.75,edge)*.12+smoothstep(.22,.08,abs(edge-1.85))*.22;diffuseColor.rgb*=1.-seam;` : ""}
        vec4 vWork=texture2D(uWork,vSk);
        // The Muscles look: everything in one plain grey, only the muscles in colour.
        diffuseColor.rgb=mix(diffuseColor.rgb,uClayC*(.8+.25*vWork.b),uClay);{// the muscle under it shows through, with its fibres
        float lum=dot(diffuseColor.rgb,vec3(.3,.6,.1)),fib=.45+.95*vWork.b;
        diffuseColor.rgb=mix(diffuseColor.rgb,uHelp*(.55+.55*lum)*fib,vWork.g*uGlow*${kind === "skin" ? ".6" : ".8"});
        diffuseColor.rgb=mix(diffuseColor.rgb,uMain*(.62+.45*lum)*fib,vWork.r*uGlow*${kind === "skin" ? ".66" : ".86"});}`)
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
        ${kind === "skin"
          ? `normal=bump(normal,-vViewPosition,(ns(vRest*9.)+.5*ns(vRest*21.))*.006);`
          : `{float a=ns(vRest*vec3(.09,.2,.09)+3.),b=ns(vRest*vec3(.13,.3,.13)+a*2.5);
             float r=b*b*(3.-2.*b);float crease=${kind === "top" ? "smoothstep(26.,8.,vHem)" : "smoothstep(2.,14.,vHem)"};
             float knit=sin(vRest.y*26.)*sin((vRest.x+vRest.z)*26.);
             normal=bump(normal,-vViewPosition,r*(.35+1.1*crease*(.4+.6*uFold))+knit*.0012);}`}`)
      .replace("#include <lights_fragment_end>", `#include <lights_fragment_end>
        ${kind === "skin" ? `
        #if NUM_DIR_LIGHTS>0
        {float nl=dot(normal,directionalLights[0].direction);// light that travels a little way through the skin
        reflectedLight.directDiffuse+=directionalLights[0].color*diffuseColor.rgb*vec3(.10,.022,.01)*smoothstep(-.45,.05,nl)*smoothstep(.6,.05,nl);}
        #endif` : ""}`);
  };
  return mat;
}

// The shoes and eyes turn grey with the rest.
const plain = (mat) => {
  mat.customProgramCacheKey = () => "plain";
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uClay: look.clay, uClayC: look.clayColor });
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nuniform float uClay;uniform vec3 uClayC;").replace("#include <map_fragment>", "#include <map_fragment>\ndiffuseColor.rgb=mix(diffuseColor.rgb,uClayC,uClay);");
  };
  return mat;
};

const loader = new THREE.TextureLoader();

/** `file(name)`: the address of a file; `jointsAt`: body.ts. */
export async function athlete(who, file, jointsAt) {
  const tex = (f) => loader.loadAsync(file(f)).then((t) => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; });
  const [{ head, get }, skin, hair, brows, lashes, eyes, shoes, map] = await Promise.all([
    read(file(`${who}.bin.gz`)), ...["skin-" + who, "hair-" + who, "brows-" + who, "lashes-" + who, "eyes", "shoes", "muscles-" + who].map((f) => tex(f + ".webp"))]);
  const lift = -head.floor, B = {}, list = head.bones.map((b, i) => (B[b.n] = { i, n: b.n, p: b.p, h: arr(b.h).setY(b.h[1] + lift), t: arr(b.t).setY(b.t[1] + lift), R: new THREE.Quaternion(), at: V() }));
  const group = new THREE.Group();
  const bones = list.map(() => { const b = new THREE.Bone(); b.matrixAutoUpdate = false; group.add(b); return b; });
  const skeleton = new THREE.Skeleton(bones, list.map((b) => new THREE.Matrix4().makeTranslation(-b.h.x, -b.h.y, -b.h.z)));
  const cv = document.createElement("canvas"), c2 = cv.getContext("2d", { willReadFrequently: true });
  cv.width = cv.height = map.image.width;
  c2.drawImage(map.image, 0, 0);
  const ids = c2.getImageData(0, 0, cv.width, cv.width).data, work = { value: null };
  const woman = who === "woman";
  const std = (o) => new THREE.MeshStandardMaterial(o), phy = (o) => new THREE.MeshPhysicalMaterial(o);
  const card = (map, o = {}) => std({ map, alphaTest: 0.42, alphaToCoverage: true, side: THREE.DoubleSide, roughness: 0.62, ...o });
  const mats = {
    body: dress(phy({ map: skin, roughness: 0.52, specularIntensity: 0.55, sheen: 0.25, sheenRoughness: 0.5, sheenColor: new THREE.Color("#ffb79a") }), "skin", work),
    top: dress(phy({ color: "#1f8a63", roughness: 0.86, sheen: 0.5, sheenRoughness: 0.6, sheenColor: new THREE.Color("#8fd8bb"), side: THREE.DoubleSide }), "top", work),
    shorts: dress(phy({ color: "#26314a", roughness: 0.8, sheen: 0.45, sheenRoughness: 0.55, sheenColor: new THREE.Color("#8fa0c8"), side: THREE.DoubleSide }), "shorts", work),
    shoes: plain(std({ map: shoes, roughness: 0.6 })),
    hair: card(hair, { color: woman ? "#c79a78" : "#d8b79c", alphaTest: 0.6, roughness: 0.6 }),
    brows: std({ map: brows, transparent: true, depthWrite: false, opacity: 0.85, side: THREE.DoubleSide, roughness: 0.8, color: woman ? "#8a6a58" : "#8d7466" }),
    lashes: std({ map: lashes, transparent: true, depthWrite: false, opacity: 0.8, side: THREE.DoubleSide, color: "#2a1f1a" }),
    eyes: plain(phy({ map: eyes, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05 })),
  };
  const parts = {}, hairy = [];
  for (const [name, d] of Object.entries(head.parts)) {
    const g = new THREE.BufferGeometry(), p = get(d.p);
    for (let i = 1; i < p.length; i += 3) p[i] += lift;
    g.setAttribute("position", new THREE.BufferAttribute(p, 3));
    g.setAttribute("normal", new THREE.BufferAttribute(get(d.n), 3, true));
    g.setAttribute("skinIndex", new THREE.BufferAttribute(get(d.b), 4));
    g.setAttribute("skinWeight", new THREE.BufferAttribute(get(d.w), 4, true));
    if (d.u) g.setAttribute("uv", new THREE.BufferAttribute(get(d.u), 2));
    if (d.h) g.setAttribute("hem", new THREE.BufferAttribute(get(d.h), 1));
    g.setIndex(new THREE.BufferAttribute(get(d.i), 1));
    const m = new THREE.SkinnedMesh(g, mats[name]);
    m.bind(skeleton, new THREE.Matrix4());
    m.frustumCulled = false;
    m.castShadow = name !== "brows" && name !== "lashes" && name !== "eyes";
    m.receiveShadow = m.castShadow;
    if (d.h) { // the shadow follows the hem too
      m.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
      m.customDepthMaterial.onBeforeCompile = (s) => {
        s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute float hem;varying float vHem;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvHem=hem;");
        s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vHem;").replace("#include <map_fragment>", "#include <map_fragment>\nif(vHem<0.)discard;");
      };
    }
    group.add(m);
    parts[name] = m;
    if (name === "hair") { // the loose ends, drawn softly over the solid hair
      const soft = new THREE.SkinnedMesh(g, card(hair, { color: mats.hair.color, alphaTest: 0.02, alphaToCoverage: false, transparent: true, depthWrite: false, roughness: 0.6 }));
      soft.bind(skeleton, new THREE.Matrix4());
      soft.frustumCulled = false;
      group.add(soft);
      hairy.push(soft);
    }
    if (["hair", "brows", "lashes"].includes(name)) hairy.push(m);
  }
  // Points on the skin and clothes that can rest on something, moved by hand to see how low they are.
  const touch = { body: [], arm: [], seat: [], hip: [], leg: [], fore: [], low: [] };
  for (const name of ["body", "top", "shorts", "shoes"]) {
    const g = parts[name].geometry, p = g.attributes.position, b = g.attributes.skinIndex, w = g.attributes.skinWeight, h = g.attributes.hem;
    for (let i = 0; i < p.count; i += 3) {
      if (h && h.getX(i) < 0) continue;
      const on = list[b.getX(i)].n, kind = /^(upperarm02|lowerarm)/.test(on) ? "arm" : /^(spine|root|pelvis|upperleg|lowerleg01|shoulder|clavicle|upperarm01)/.test(on) ? "body" : "", fine = /^(lowerleg|upperleg)/.test(on) ? "leg" : /^(root|pelvis)/.test(on) ? "hip" : "", tip = name === "shoes" || /^lowerleg/.test(on) ? "low" : /^(lowerarm|wrist|finger|metacarpal)/.test(on) ? "fore" : "";
      if (!fine && !tip && (!kind || i % 9)) continue;
      const at = { v: V().fromBufferAttribute(p, i), k: [0, 1, 2, 3].map((k) => [b.getComponent(i, k), w.getComponent(i, k)]).filter(([, q]) => q > 0.02) };
      if (tip) touch[tip].push(at);
      if (fine) touch[fine].push(at);
      if (!kind || i % 9) continue;
      touch[kind].push(at);
      if (kind === "body" && !/^(lowerleg|upperleg02)/.test(on)) touch.seat.push(at);
    }
  }
  const tmp = V(), sum = V();
  const each = (kind, M, f) => {
    for (const { v, k } of touch[kind]) {
      sum.set(0, 0, 0);
      let all = 0;
      for (const [i, w] of k) { sum.addScaledVector(tmp.copy(v).sub(list[i].h).applyQuaternion(list[i].R).add(list[i].at), w); all += w; }
      f(sum.divideScalar(all).applyMatrix4(M));
    }
  };
  const lowest = (kind, M) => { let low = 1e9; each(kind, M, (p) => { low = Math.min(low, p.y); }); return low; };
  /** Which muscles light up: the map says which muscle a spot belongs to (red) and how strong it shows (green). */
  const paint = (x) => {
    const id = [0, ...head.muscles.map((m) => (x.m.includes(m) ? 1 : x.s.includes(m) ? 2 : 0))], n = map.image.width, d = new Uint8Array(n * n * 4);
    for (let i = 0; i < n * n; i++) {
      const w = id[Math.round(ids[i * 4] / 12)];
      const o = ((n - 1 - Math.floor(i / n)) * n + (i % n)) * 4;
      if (w) d[o + w - 1] = ids[i * 4 + 1];
      d[o + 2] = ids[i * 4 + 2];
    }
    work.value?.dispose();
    const t = (work.value = new THREE.DataTexture(d, n, n));
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearFilter;
    t.needsUpdate = true;
  };

  // ---------- the skeleton ----------
  // A turn that takes the rest directions (d0, w0) to the wanted ones (d, w).
  const basis = (d, w) => { const x = d.clone().normalize(), z = V().crossVectors(x, w).normalize(), y = V().crossVectors(z, x); return new THREE.Matrix4().makeBasis(x, y, z); };
  const turn = (d0, w0, d, w) => new THREE.Quaternion().setFromRotationMatrix(basis(d, w).multiply(basis(d0, w0).transpose()));
  const dir = (a, b) => V().subVectors(b, a).normalize();
  const perp = (v, d) => v.clone().addScaledVector(d, -v.dot(d)).normalize();
  const spinOf = (from, to, axis) => { const a = perp(from, axis), b = perp(to, axis); return Math.atan2(V().crossVectors(a, b).dot(axis), a.dot(b)); };
  const about = (axis, g) => new THREE.Quaternion().setFromAxisAngle(axis, g);
  const place = (n, q) => { const b = B[n], p = list[b.p]; b.R.copy(q); if (p) b.at.copy(b.h).sub(p.h).applyQuaternion(p.R).add(p.at); return b; };
  // Two bones to a target; the joint bends towards `pole`.
  const ik = (a, to, l1, l2, pole) => {
    const v = V().subVectors(to, a), d = Math.max(Math.abs(l1 - l2) + 1, Math.min(v.length(), l1 + l2 - 0.15)), u = v.normalize(), w = perp(pole, u);
    const p = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - p * p));
    return { mid: a.clone().addScaledVector(u, p).addScaledVector(w, h), end: a.clone().addScaledVector(u, d), w };
  };
  const rest = {};
  for (const s of ["R", "L"]) {
    const z = s === "R" ? 1 : -1, h = B["upperleg01." + s].h, k = B["lowerleg01." + s].h, a = B["foot." + s].h;
    const S = B["upperarm01." + s].h, E = B["lowerarm01." + s].h, W = B["wrist." + s].h, f = (i, j) => B[`finger${i}-${j}.${s}`].h;
    const hand = dir(W, f(3, 1)), across = dir(f(2, 1), f(5, 1)), palm = perp(V().crossVectors(hand, across), hand);
    if (palm.dot(V(0, -1, -z * 0.6)) < 0) palm.negate();
    const n = dir(S, W), bend = perp(V().subVectors(E, S), n);
    rest[s] = { z, th: dir(h, k), sh: dir(k, a), l1: h.distanceTo(k), l2: k.distanceTo(a), up: dir(S, E), fo: dir(E, W), a1: S.distanceTo(E), a2: E.distanceTo(W), bend, hand, palm, toe: perp(dir(a, B["toe2-1." + s].h).setY(0), V(0, 1, 0)), ankle: a };
  }
  const hip0 = V().addVectors(B["upperleg01.R"].h, B["upperleg01.L"].h).multiplyScalar(0.5);
  const legs = rest.R.l1 + rest.R.l2, scale = legs / 82, ankleY = B["foot.R"].h.y;
  const Z = V(0, 0, 1), Y = V(0, 1, 0);
  Object.defineProperty(B, "scale", { value: scale });

  // Turns are kept within half a round of what a joint really does, so none jumps from +180 to -180 degrees.
  const wrap = (g, mid) => g - 2 * Math.PI * Math.round((g - mid) / (2 * Math.PI));

  // How much further forward a bar or dumbbells across (`thick`: from the middle out) have to be to pass in front of the legs.
  const LEG = [["hip", "knee", 9.4, 6.6], ["knee", "ankle", 6.6, 4.8]];
  const ahead = ({ grip, side }, thick) => {
    const bar = grip.R.clone().add(grip.L).multiplyScalar(0.5), from = bar.x, p = V();
    for (let moved = true; moved && bar.x - from < 40; ) {
      moved = false;
      for (const s of ["R", "L"])
        for (const [a, b, r1, r2] of LEG)
          for (let i = 0; i <= 12; i++) {
            const r = (r1 + ((r2 - r1) * i) / 12 + thick) * scale, over = Math.sqrt(Math.max(0, r * r - (p.copy(side[s][a]).lerp(side[s][b], i / 12).y - bar.y) ** 2));
            if (over && bar.x < p.x + over - 0.05) { bar.x = p.x + over; moved = true; }
          }
    }
    return bar.x - from;
  };
  // And how much further out a dumbbell that points ahead has to be to pass beside the leg.
  const aside = ({ grip, side }, s) => {
    const g = grip[s], z = rest[s].z, p = V();
    let out = 0;
    for (const [a, b, r1, r2] of LEG)
      for (let i = 0; i <= 12; i++) {
        p.copy(side[s][a]).lerp(side[s][b], i / 12);
        const r = (r1 - 1 + ((r2 - r1) * i) / 12 + 5.6) * scale, over = r * r - (p.y - g.y) ** 2 - Math.max(0, Math.abs(p.x - g.x) - 12.4 * scale) ** 2;
        if (over > 0) out = Math.max(out, z * (p.z - g.z) + Math.sqrt(over));
      }
    return Math.min(out, 9 * scale);
  };

  /** The body at a moment (0-1) of an exercise. `fit`: finer points of one exercise (stance, hands, gaze). */
  function pose(x, ph, fit = {}) {
    const on = RESTS[x.id] || ROLLS[x.id] || BALLS[x.id], lift = V(), more = { lean: 0, tip: 0, feet: 0, arms: 0 };
    let out = solve(x, ph, fit, lift, on, more);
    if (on?.lift)
      for (let n = 0; n < 7; n++) {
        const gap = ([to, part]) => { const go = (f) => each(part, out.M, f); return to === "floor" ? onFloor(go) : onRoller(go, x.id, x.prop, out.p.o, ROLLER_R, scale); };
        const d = gap(on.lift);
        lift.addScaledVector(out.up, d);
        if (on.turn) { out = solve(x, ph, fit, lift, on, more); const [way, to, part, far] = on.turn, e = gap([to, part]); more[way] += Math.max(-0.2, Math.min(0.2, e / (far * scale))); if (Math.abs(d) + Math.abs(e) < 0.2) break; } else if (Math.abs(d) < 0.1) break;
        out = solve(x, ph, fit, lift, on, more);
      }
    if (on?.steps)
      for (let n = 0, all = 1; all > 0.2 && n < 8; n++) {
        all = 0;
        for (const [way, to, part] of on.steps) {
          if (way === "long") { // the hips go away from the feet until the legs are straight
            const leg = out.side.R.hip.clone().sub(out.side.R.ankle), d = Math.min(3, legs * 0.998 - leg.length());
            lift.add(leg.setLength(d));
            all += Math.abs(d);
            out = solve(x, ph, fit, lift, on, more);
            continue;
          }
          const go = (f) => each(part, out.M, f), d = to === "floor" ? onFloor(go) : onBall(go, middle(out.p, x.prop, scale), sizeOf(x.prop) * scale, way === "push");
          way === "lift" ? lift.addScaledVector(out.up, d) : way === "push" ? (lift.x += d) : (more[way] += d);
          all += Math.abs(d);
          out = solve(x, ph, fit, lift, on, more);
        }
      }
    for (let n = 0; on && !on.lift && !on.steps && n < (on.foot ? 7 : 3); n++) {
      const d = (on.seat || 0) * scale - 0.6 - lowest(on.arm ? "arm" : on.seat ? "seat" : "body", out.M);
      // A foot up on something (`foot`: how high its ankle is then): the whole body tips until it lies there.
      const v = on.foot ? V().subVectors(out.side.R.ankle, out.hips).length() : 0, e = v && out.side.R.ankle.clone().applyMatrix4(out.M).y - on.foot * scale;
      if (Math.abs(d) < 0.15 && Math.abs(e) < 0.15) break;
      lift.addScaledVector(out.up, d);
      if (v) more.tip += e / v;
      out = solve(x, ph, fit, lift, on, more);
    }
    // A bar or dumbbells in the hands go past the legs, not through them.
    const across = x.prop === "bar-h" ? 1.5 : x.id === "dbrdl" ? 5.6 : 0;
    if (across || BESIDE.has(x.id))
      for (let n = 0; n < 3; n++) {
        const d = across ? ahead(out, across) : 0, [r, l] = across ? [0, 0] : [aside(out, "R"), aside(out, "L")];
        if (Math.max(d, r, l) < 0.2) break;
        more.bar = (more.bar || 0) + d;
        more.out = { R: (more.out?.R || 0) + r, L: (more.out?.L || 0) + l };
        out = solve(x, ph, fit, lift, on, more);
      }
    // Not while the back bends the other way: then the belly is stretched, not folded.
    const flat = 1 - step(0, 15, fit.arch || 0), bend = (s) => flat * step(95 * RAD, 125 * RAD, Math.acos(Math.max(-1, Math.min(1, out.side[s].th.dot(V(0, -1, 0).applyQuaternion(B.root.R))))));
    look.deep.value.set(woman ? 0 : bend("R"), woman ? 0 : bend("L"));
    list.forEach((b, i) => { bones[i].matrix.compose(b.at, b.R, ONE); bones[i].matrixWorldNeedsUpdate = true; });
    group.matrixWorldNeedsUpdate = true;
    return out;
  }
  function solve(x, ph, fit, lift, on, more = { lean: 0, tip: 0 }) {
    const j = jointsAt(x, ph, woman), p = j.pose, lean = -p.t * RAD + more.lean, tw = -j.tw;
    const world = (a) => V(a[0] * scale, ankleY + (a[1] - 7.5) * scale, a[2] * scale);
    const T = about(Z, lean), hips = world(j.hips).add(lift);
    const M = group.matrix, arch = (fit.arch || 0) * RAD, gaze = fit.gaze ?? 0.8, shrug = [fit.shrug || 0].flat(), chest = B.spine01.R;
    group.matrixAutoUpdate = false;
    // A shoulder drops as its arm comes down to the side, and rises as it goes up over the head.
    const hangs = (s) => { const o = s === "R" ? j.near : j.far, a = arr(o.elbow).sub(arr(o.shoulder)).normalize(), down = a.dot(world(j.hips).sub(world(j.neck)).normalize()); return DROP * step(0.45, 0.95, down) - RISE * step(0, 0.9, -down); };
    // Trunk: the pelvis leans, the spine takes the turn and a small curve.
    const trunk = () => {
      const root = B.root;
      root.R.copy(T);
      root.at.copy(root.h).sub(hip0).applyQuaternion(T).add(hips);
      ["spine05", "spine04", "spine03", "spine02", "spine01"].forEach((n, i) => place(n, about(Z, lean + arch * (i + 1) / 5).multiply(about(Y, (tw * (i + 1)) / 5))));
      for (const s of ["R", "L"]) {
        place("clavicle." + s, chest.clone().multiply(about(V(1, 0, 0), rest[s].z * (fit.shrug ? shrug[s === "R" ? 0 : 1] ?? shrug[0] : hangs(s)) * RAD)));
        place("shoulder01." + s, B["clavicle." + s].R);
        place("upperarm01." + s, chest);
      }
      // Lying or side-on: the whole body turned, then tipped (as body.ts does).
      M.identity();
      if (x.axis) {
        const c = world([0, 171.5 - x.axis[0], 0]), up = x.axis[1] * scale;
        M.makeTranslation(hips.x, up, 0)
          .multiply(new THREE.Matrix4().makeRotationZ((p.tilt || 0) * RAD + more.tip))
          .multiply(new THREE.Matrix4().makeRotationX(-(p.roll || 0) * RAD))
          .multiply(new THREE.Matrix4().makeTranslation(-hips.x, -c.y, 0));
      }
    };
    const neck = () => ["neck01", "neck02", "neck03", "head"].forEach((n, i) => place(n, about(Z, lean + arch + ((fit.look == null ? (lean + arch) * gaze : fit.look * RAD) - lean - arch) * (i + 1) / 4).multiply(about(Y, tw * (1 - 0.05 * i)))));
    trunk();
    neck(); // before the hands, for those that hold the head
    // Hands that carry the body: it comes along until they reach.
    const plan = holds({ x, ph, j, p, B, rest, scale, world, chest, hips, M, ik, trunk, fit, more, ahead: more.bar || 0, aside: more.out || { R: 0, L: 0 } });
    neck();
    const up = plan.up, out = { chest, hips, side: {}, grip: plan.grip, j, p, M, plan, up };
    for (const s of fit.cross ? ["L", "R"] : ["R", "L"]) {
      const r = rest[s], o = s === "R" ? j.near : j.far, z = r.z;
      // ---- leg ----
      place("pelvis." + s, T);
      const hip = place("upperleg01." + s, T).at.clone(), fix = fit.leg, sole = (fix ? 6 - fix[1] : o.a - 20) * RAD;
      const ankle = world(o.ankle).add(plan.legs).addScaledVector(lift, (on?.legs != null ? on.legs.includes(s) : on?.leg && o.a > 100) ? 1 : 0).addScaledVector(plan.up, more.feet || 0), bow = V(...o.knee.map((v, i) => v - (o.hip[i] + o.ankle[i]) / 2));
      let toe = V(1, 0, 0), pole = perp(bow.length() > 1.5 ? bow : V(1, 0, 0), dir(hip, ankle));
      if (fit.stance) ankle.z = z * fit.stance * scale;
      if (fit.toes) toe = V(Math.cos(fit.toes * RAD), 0, z * Math.sin(fit.toes * RAD));
      if (fix) { // a leg machine: the thigh lies still and the shin swings round the knee
        const [th, sh] = fix.map((g, i) => V(Math.sin(g * RAD), -Math.cos(g * RAD), 0).multiplyScalar(i ? r.l2 : r.l1));
        ankle.copy(hip).add(th).add(sh);
        pole = perp(th.sub(sh), dir(hip, ankle));
      }
      const lies = s === "R" && fit.cross;
      if (lies) { // the ankle rests across the other thigh, the knee out to the side
        const { hip: h, th, sh } = out.side.L;
        ankle.copy(h).addScaledVector(th, lies[0] * r.l1).addScaledVector(perp(sh, th), -lies[1] * scale).add(V(0, 0, -lies[2] * scale));
        pole = V(0, 0.1, 1);
      }
      // The leg straight out to the side: the foot goes as far as it reaches.
      if (fit.wide === s) ankle.z = hip.z + z * Math.sqrt(Math.max(0, ((r.l1 + r.l2) * 0.997) ** 2 - (ankle.x - hip.x) ** 2 - (ankle.y - hip.y) ** 2));
      if (fit.knees) pole = V(Math.cos(fit.knees * RAD), 0, z * Math.sin(fit.knees * RAD));
      // No toe goes through the floor: the ankle comes up instead.
      const flat = turn(r.toe, Y, toe, Y), tip = V().crossVectors(toe, Y).normalize(), qA = about(tip, -sole).multiply(flat);
      const qB = about(tip, -sole * (1 - 0.8 * step(0.05, 0.45, sole) * (1 - step(1, 2.6, sole)))).multiply(flat), ft = B["foot." + s], tt = B["toe2-1." + s];
      const ends = [[9, -0.6, 0], [2, -2.4, 0], [9, 2.6, 0], [3, 0, 5], [3, 0, -5]].map(([a, b, c]) => tt.h.clone().sub(ft.h).applyQuaternion(qA).add(V(a * 0.9, b, c).applyQuaternion(qB)));
      const deep = Math.min(...ends.map((e) => e.add(ankle).applyMatrix4(M).y));
      const follows = lies || fit.follow?.includes(s); // a foot on its side just follows the shin
      if (deep < 0 && (!follows || fit.point)) ankle.addScaledVector(up, -deep);
      const leg = ik(hip, ankle, r.l1, r.l2, pole), th = dir(hip, leg.mid), sh = dir(leg.mid, leg.end), line = dir(hip, leg.end);
      const fw = perp(pole, line), side = V().crossVectors(line, fw), side0 = V().crossVectors(r.th, V(1, 0, 0)).normalize();
      const qT = turn(r.th, side0, th, side), qS = turn(r.sh, side0, sh, side);
      // The top of the thigh turns only halfway with the knee.
      const still = new THREE.Quaternion().setFromUnitVectors(r.th.clone().applyQuaternion(T), th).multiply(T), g = wrap(spinOf(side0.clone().applyQuaternion(still), side, th), z * MID.t);
      place("upperleg01." + s, about(th, g * 0.5).multiply(still));
      place("upperleg02." + s, qT);
      place("lowerleg01." + s, qS);
      place("lowerleg02." + s, qS);
      // A foot in the air hangs loosely from the shin instead of keeping the angle it had to the floor.
      const air = ON.test(x.prop || "") ? 0 : step(1.5 * scale, 13 * scale, Math.min(...ends.map((e) => e.applyMatrix4(M).y))), ahead = r.toe.clone().applyQuaternion(qA);
      // Its angle to the shin: 0 square, 90 pointing straight on, more would be bent over backwards.
      const front = perp(fw, sh), square = Math.atan2(ahead.dot(sh), ahead.dot(front)) / RAD, flex = square < -90 ? square + 360 : square;
      const give = (over, most) => over - most * (1 - Math.exp(-over / most)), over = flex > POINT ? give(flex - POINT, 18) : flex < PULL ? -give(PULL - flex, 12) : 0;
      if (follows) { // `point`: how far it points, once it's off the floor
        const to = about(V().crossVectors(perp(fw, sh), sh).normalize(), (fit.point || 0) * RAD).multiply(qS), n = fit.point ? air : 1;
        qA.slerp(to, n);
        qB.slerp(to, n);
      }
      const loose = follows ? new THREE.Quaternion() : about(V().crossVectors(front, sh).normalize(), -over * air * step(0.3, 0.8, Math.hypot(ahead.dot(sh), ahead.dot(front))) * RAD);
      place("foot." + s, qA.premultiply(loose));
      place("toe2-1." + s, qB.premultiply(loose).slerp(qA, air)); // on tiptoe the toes stay flat
      // ---- arm ----
      const sp = B["upperarm01." + s].at.clone(), { to, el, hd, pm, k = 1, curl } = plan.side[s];
      const arm = ik(sp, to, r.a1, r.a2, el), upper = dir(sp, arm.mid), fo = dir(arm.mid, arm.end), ln = dir(sp, arm.end), w = perp(el, ln);
      // The elbow's hinge: across the plane the arm bends in, also when it's straight.
      const h0 = V().crossVectors(r.up, r.fo).normalize(), h = V().crossVectors(w, ln).normalize();
      const qU = turn(r.up, h0, upper, h), qF = turn(r.fo, h0, fo, h);
      const sw = new THREE.Quaternion().setFromUnitVectors(r.up.clone().applyQuaternion(chest), upper).multiply(chest), gu = wrap(spinOf(h0.clone().applyQuaternion(sw), h, upper), z * MID.u);
      place("upperarm01." + s, about(upper, gu * 0.45).multiply(sw));
      place("upperarm02." + s, qU);
      // The hand's own turn, split into what the forearm does (round its length) and what the wrist bends.
      let qH = qF.clone(), twist = 0;
      if (hd) {
        const rel = turn(r.hand, r.palm, hd, pm).multiply(qF.clone().invert());
        twist = wrap(2 * Math.atan2(rel.x * fo.x + rel.y * fo.y + rel.z * fo.z, rel.w), z * MID.f);
        const bent = rel.multiply(about(fo, -twist));
        if (bent.w < 0) bent.set(-bent.x, -bent.y, -bent.z, -bent.w);
        qH = new THREE.Quaternion().slerp(bent, k).multiply(about(fo, k * twist)).multiply(qF);
      }
      const gf = k * twist;
      place("lowerarm01." + s, about(fo, gf * 0.3).multiply(qF));
      place("lowerarm02." + s, about(fo, gf * 0.75).multiply(qF));
      place("wrist." + s, qH);
      // Fingers bend round the axis across the palm.
      const ax = V().crossVectors(r.hand, r.palm).normalize();
      for (let i = 1; i <= 5; i++) {
        let q = qH.clone();
        for (let k = 1; k <= 3; k++) {
          const c = curl[i - 1] * RAD * (i === 1 ? 0.6 : [0.75, 1, 0.7][k - 1]), f = dir(B[`finger${i}-${k}.${s}`].h, B[`finger${i}-${k}.${s}`].t);
          q = q.multiply(about(i === 1 ? V().crossVectors(f, r.palm).normalize() : ax, c));
          place(`finger${i}-${k}.${s}`, q);
        }
      }
      out.side[s] = { wrist: arm.end, knee: leg.mid, ankle: leg.end, elbow: arm.mid, shoulder: sp, hip, th, sh, fo, gu, gf, gt: g, miss: arm.end.distanceTo(to) };
    }
    return out;
  }
  const bare = (on) => { look.clay.value = on ? 1 : 0; for (const m of hairy) m.visible = !on; };
  return { group, pose, paint, bare, parts, B, scale, tris: Object.values(parts).reduce((n, m) => n + m.geometry.index.count / 3, 0) };
}
