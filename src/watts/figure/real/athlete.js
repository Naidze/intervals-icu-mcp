// The realistic athlete: one human body (Microsoft Rocketbox, MIT) on a skeleton. Any exercise from poses.ts can drive it:
// the poses give where hips, hands and feet are, and this file works out every bone from that.
// The files (public/watts-next/athlete/) come from scripts/athlete/, see its README.
// Scene: x forward, y up (the floor at 0), z to the athlete's right, in centimetres.
import * as THREE from "three";
import { holds } from "./holds.js";
import { BALLS, LYING, middle, onBall, sizeOf } from "./ball.js";
import { hands } from "./grasp.js";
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
// Then its joint also comes in and up (cm).
const TUCK = [5, 1];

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
    if (d.t === "d") { // whole steps, each as the difference from the one before; low bytes first, then the high ones
      const at = 4 + n + d.o, b = new Uint8Array(buf, at, d.n * 2), out = d.lo ? new Float32Array(d.n) : new Uint16Array(d.n);
      for (let k = 0, j = 0; k < d.s; k++) for (let i = k, v = 0; i < d.n; i += d.s, j++) { const g = b[j] | (b[d.n + j] << 8); v += g & 1 ? -(g + 1) / 2 : g / 2; out[i] = d.lo ? d.lo[k] + v * d.step : v; }
      return out;
    }
    const a = new kinds[d.t](buf.slice(4 + n + d.o, 4 + n + d.o + d.n * kinds[d.t].BYTES_PER_ELEMENT));
    if (d.t !== "q") return a;
    const f = new Float32Array(a.length);
    for (let i = 0; i < a.length; i++) f[i] = d.lo[i % d.s] + (a[i] / 65535) * d.sc[i % d.s];
    return f;
  };
  return { head, get };
}

// ---------- materials ----------
export const look = { clay: { value: 0 }, clayColor: { value: new THREE.Color("#b4bab9") }, flex: { value: 0 } };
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
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvSk=uv;{vec2 w=texture2D(uWork,uv).rg;transformed+=objectNormal*(w.x*.5+w.y*.2)*uFlex;}");
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", `#include <common>
        varying vec2 vSk;uniform sampler2D uWork;uniform float uClay;uniform vec3 uClayC;vec4 mk;float mOn;
        float rise(vec2 q){vec4 e=texture2D(uWork,q);return max(e.r,e.g)*.5+e.b*.42;}`)
      .replace("#include <map_fragment>", `#include <map_fragment>
        diffuseColor.rgb=mix(diffuseColor.rgb,uClayC*.72,uClay);
        mk=gl_FrontFacing?texture2D(uWork,vSk):vec4(0.);mOn=smoothstep(.2,.6,max(mk.r,mk.g));`)
      .replace("#include <roughnessmap_fragment>", `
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
        }`)
      .replace("#include <normal_fragment_maps>", THREE.ShaderChunk.normal_fragment_maps.replace("mapN.xy *= normalScale;", `mapN.xy*=normalScale*(1.-uClay);
        if(mOn>.01){// each muscle bulges, its bundles a little too
          vec2 px=1.6/vec2(textureSize(uWork,0));
          mapN.xy=mix(mapN.xy,mapN.xy*.35+clamp(vec2(rise(vSk-vec2(px.x,0.))-rise(vSk+vec2(px.x,0.)),rise(vSk-vec2(0.,px.y))-rise(vSk+vec2(0.,px.y)))*1.5,-.75,.75),mOn);
          mapN.z=sqrt(max(.1,1.-dot(mapN.xy,mapN.xy)));
        }`))
      // Light travels a little way through skin: a soft, reddish edge to the shade.
      .replace("#include <lights_physical_pars_fragment>", THREE.ShaderChunk.lights_physical_pars_fragment.replace("reflectedLight.directDiffuse += irradiance * BRDF_Lambert", `
        float ndl=dot(geometryNormal,directLight.direction);
        vec3 wr=vec3(.22,.07,.04)*(1.-.7*uClay),soft=mix(vec3(dotNL),max(vec3(0.),(ndl+wr)/(1.+wr)),.8)*directLight.color;
        reflectedLight.directDiffuse+=soft*BRDF_Lambert`))
      .replace("#include <opaque_fragment>", "outgoingLight=clamp(outgoingLight,vec3(0.),diffuseColor.rgb*2.2+.35);\n#include <opaque_fragment>");
  };
  return mat;
}
// One grey (or flat) pixel where a picture isn't there yet.
const dot = (r, g, b) => { const t = new THREE.DataTexture(new Uint8Array([r, g, b, 255]), 1, 1); t.needsUpdate = true; return t; };

const loader = new THREE.TextureLoader();

/** `file(name)`: the address of a file; `jointsAt`: body.ts. */
export async function athlete(who, file, jointsAt) {
  const image = async (f, srgb) => {
    const t = await loader.loadAsync(file(f));
    t.flipY = false;
    t.anisotropy = 8;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  // First what every look needs: the shape and the muscles.
  const [{ head, get }, ...maps] = await Promise.all([read(file(`${who}.bin.gz`)), image(`${who}-body-muscles.webp`), image(`${who}-head-muscles.webp`)]);
  const lift = -head.floor, B = {}, list = head.bones.map((b, i) => (B[b.n] = { i, n: b.n, p: b.p, h: arr(b.h).setY(b.h[1] + lift), t: arr(b.t).setY(b.t[1] + lift), R: new THREE.Quaternion(), at: V() }));
  // A shoulder cap: turns half as far as the arm, so the skin between chest and arm keeps its roundness.
  for (const s of ["R", "L"]) list.push((B["cap." + s] = { ...B["upperarm01." + s], i: list.length, n: "cap." + s, p: -1, R: new THREE.Quaternion(), at: V() }));
  const group = new THREE.Group();
  const bones = list.map(() => { const b = new THREE.Bone(); b.matrixAutoUpdate = false; group.add(b); return b; });
  const skeleton = new THREE.Skeleton(bones, list.map((b) => new THREE.Matrix4().makeTranslation(-b.h.x, -b.h.y, -b.h.z)));
  const woman = who === "woman", none = dot(0, 0, 0), flat = dot(128, 128, 255), black = dot(0, 0, 0);
  const areas = maps.map((map) => {
    const c = document.createElement("canvas"), c2 = c.getContext("2d", { willReadFrequently: true });
    c.width = c.height = map.image.width;
    c2.drawImage(map.image, 0, 0);
    map.dispose();
    return { n: c.width, ids: c2.getImageData(0, 0, c.width, c.width).data, work: { value: none } };
  });
  const cover = (k) => dress(new THREE.MeshPhysicalMaterial({ map: dot(150, 150, 150), normalMap: flat, roughnessMap: black, specularIntensity: 0.8, side: k ? THREE.FrontSide : THREE.DoubleSide }), areas[k].work);
  const mats = { body: cover(0), head: cover(1), hair: new THREE.MeshStandardMaterial({ alphaTest: 0.45, alphaToCoverage: true, side: THREE.DoubleSide, roughness: 0.95, envMapIntensity: 0.3, color: "#8a8078" }) };
  // Skin that follows both the chest and the arm follows the cap in between.
  const round = (at, much) => {
    const arm = list.map((b) => /^upperarm/.test(b.n) && b.n.at(-1)), chest = list.map((b) => /^(clavicle|spine|neck)/.test(b.n));
    for (let i = 0; i < at.length; i += 4) {
      const all = {};
      let a = 0, c = 0, s = "";
      for (let k = i; k < i + 4; k++) if (much[k]) { all[at[k]] = (all[at[k]] || 0) + much[k]; if (arm[at[k]]) { a += much[k]; s = arm[at[k]]; } else if (chest[at[k]]) c += much[k]; }
      if (!a || !c) continue;
      const t = a / (a + c);
      for (const k in all) all[k] *= arm[k] ? t : chest[k] ? 1 - t : 1;
      all[B["cap." + s].i] = 2 * t * (1 - t) * (a + c);
      const most = Object.entries(all).sort((p, q) => q[1] - p[1]).slice(0, 4), sum = most.reduce((n, [, w]) => n + w, 0);
      for (let k = 0; k < 4; k++) { at[i + k] = most[k]?.[0] ?? 0; much[i + k] = Math.round(((most[k]?.[1] ?? 0) / sum) * 255); }
    }
    return [at, much];
  };
  const parts = {};
  for (const [name, d] of Object.entries(head.parts)) {
    const g = new THREE.BufferGeometry(), p = get(d.p);
    for (let i = 1; i < p.length; i += 3) p[i] += lift;
    g.setAttribute("position", new THREE.BufferAttribute(p, 3));
    g.setAttribute("normal", new THREE.BufferAttribute(get(d.n), 3, true));
    const [at, much] = round(get(d.b), get(d.w));
    g.setAttribute("skinIndex", new THREE.BufferAttribute(at, 4));
    g.setAttribute("skinWeight", new THREE.BufferAttribute(much, 4, true));
    g.setAttribute("uv", new THREE.BufferAttribute(get(d.u), 2));
    g.setIndex(new THREE.BufferAttribute(get(d.i), 1));
    const m = new THREE.SkinnedMesh(g, mats[name]);
    m.bind(skeleton, new THREE.Matrix4());
    m.frustumCulled = false;
    m.castShadow = m.receiveShadow = true;
    m.visible = name !== "hair";
    group.add(m);
    parts[name] = m;
  }
  // Then the pictures of skin, clothes and hair. Until they're here, or without them, the athlete is the light one.
  let dressed = false, light = false;
  const show = () => { const grey = light || !dressed; look.clay.value = grey ? 1 : 0; if (parts.hair) parts.hair.visible = !grey; };
  const bare = (on) => { light = on; show(); };
  let coming = null;
  const clothes = () => (coming ||= Promise.all([...["body", "head"].map(async (n) => {
    const [map, normalMap, roughnessMap] = await Promise.all([image(`${who}-${n}.webp`, true), image(`${who}-${n}-relief.webp`), image(`${who}-${n}-shine.webp`)]);
    return () => Object.assign(mats[n], { map, normalMap, roughnessMap });
  }), ...(parts.hair ? [image(`${who}-hair.webp`, true).then((map) => () => { mats.hair.map = map; mats.hair.needsUpdate = true; })] : [])]).then((put) => { for (const f of put) f(); dressed = true; show(); }).catch((e) => { coming = null; throw e; }));
  // Points on the skin and clothes that can rest on something, moved by hand to see how low they are.
  const touch = { body: [], arm: [], seat: [], hip: [], leg: [], fore: [], low: [] };
  for (const name of ["body"]) {
    const g = parts[name].geometry, p = g.attributes.position, b = g.attributes.skinIndex, w = g.attributes.skinWeight;
    for (let i = 0; i < p.count; i += 3) {
      const on = list[b.getX(i)].n, kind = /^(upperarm02|lowerarm)/.test(on) ? "arm" : /^(spine|root|pelvis|upperleg|lowerleg01|shoulder|clavicle|upperarm01)/.test(on) ? "body" : "", fine = /^(lowerleg|upperleg)/.test(on) ? "leg" : /^(root|pelvis)/.test(on) ? "hip" : "", tip = /^(lowerleg|foot|toe)/.test(on) ? "low" : /^(lowerarm|wrist|finger|metacarpal)/.test(on) ? "fore" : "";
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
  // The soles.
  const soles = { R: [], L: [] };
  for (let i = 0, g = parts.body.geometry.attributes; i < g.position.count; i++) {
    const on = list[g.skinIndex.getX(i)].n, m = /^(foot|toe2-1)\.(.)/.exec(on);
    if (m && (m[1] !== "foot" || g.position.getY(i) < 3)) soles[m[2]].push([V().fromBufferAttribute(g.position, i), B[on]]);
  }
  const under = (s, M) => soles[s].reduce((low, [v, b]) => Math.min(low, tmp.copy(v).sub(b.h).applyQuaternion(b.R).add(b.at).applyMatrix4(M).y), 1e9);
  /** Which muscles light up: the map says which muscle a spot belongs to (red) and how strong it shows (green). */
  const paint = (x) => {
    const id = [0, ...head.muscles.map((m) => (x.m.includes(m) ? 1 : x.s.includes(m) ? 2 : 0))];
    for (const { n, ids, work } of areas) {
      const d = new Uint8Array(n * n * 4);
      for (let o = 0; o < d.length; o += 4) {
        const w = id[Math.round(ids[o] / 12)];
        if (w) d[o + w - 1] = ids[o + 1];
        d[o + 2] = ids[o + 2];
        d[o + 3] = ids[o + 1]; // every muscle, for the Glow look
      }
      // The edges of the shapes, softened.
      const e = d.slice(), row = n * 4;
      for (const c of [0, 1, 3]) for (let o = row + 4 + c; o < d.length - row - 4; o += 4) e[o] = (d[o] * 2 + d[o - 4] + d[o + 4] + d[o - row] + d[o + row]) / 6;
      if (work.value !== none) work.value.dispose();
      const t = (work.value = new THREE.DataTexture(e, n, n));
      t.magFilter = THREE.LinearFilter;
      t.minFilter = THREE.LinearMipmapLinearFilter;
      t.generateMipmaps = true;
      t.anisotropy = 4;
      t.needsUpdate = true;
    }
  };

  // ---------- the skeleton ----------
  // A turn that takes the rest directions (d0, w0) to the wanted ones (d, w).
  const basis = (d, w) => { const x = d.clone().normalize(), z = V().crossVectors(x, w).normalize(), y = V().crossVectors(z, x); return new THREE.Matrix4().makeBasis(x, y, z); };
  const turn = (d0, w0, d, w) => new THREE.Quaternion().setFromRotationMatrix(basis(d, w).multiply(basis(d0, w0).transpose()));
  const dir = (a, b) => V().subVectors(b, a).normalize();
  const perp = (v, d) => v.clone().addScaledVector(d, -v.dot(d)).normalize();
  const spinOf = (from, to, axis) => { const a = perp(from, axis), b = perp(to, axis); return Math.atan2(V().crossVectors(a, b).dot(axis), a.dot(b)); };
  const about = (axis, g) => new THREE.Quaternion().setFromAxisAngle(axis, g);
  const place = (n, q) => { const b = B[n], p = list[b.p]; b.R.copy(q); if (p) b.at.copy(b.h).sub(p.h).applyQuaternion(p.R).add(p.at); if (b.off) b.at.add(b.off); return b; };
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
  const skin = parts.body.geometry.attributes, palms = hands(B, rest, (f) => {
    for (let i = 0; i < skin.position.count; i++) for (let k = 0; k < 4; k++) if (skin.skinWeight.getComponent(i, k) > 0.55) f(V().fromBufferAttribute(skin.position, i), list[skin.skinIndex.getComponent(i, k)].n);
  });
  for (const s of ["R", "L"]) rest[s].grab = palms.hand[s];
  const hip0 = V().addVectors(B["upperleg01.R"].h, B["upperleg01.L"].h).multiplyScalar(0.5);
  const legs = rest.R.l1 + rest.R.l2, scale = legs / 82, ankleY = B["foot.R"].h.y;
  const Z = V(0, 0, 1), Y = V(0, 1, 0);
  Object.defineProperty(B, "scale", { value: scale });

  // Turns are kept within half a round of what a joint really does, so none jumps from +180 to -180 degrees.
  // The skin takes less of a turn that nears that limit, so it's the same from either side.
  const eases = (g, mid) => { const d = Math.abs(g - mid), far = 110 * RAD; return d < far ? g : mid + Math.sign(g - mid) * far * Math.max(0, (Math.PI - d) / (Math.PI - far)); };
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
    // No shoe through the floor, whatever its shape.
    for (let n = 0; n < 3; n++) {
      const low = { R: under("R", out.M), L: under("L", out.M) };
      if (Math.min(low.R, low.L) > -0.3) break;
      more.sole = { R: (more.sole?.R || 0) + Math.max(0, -low.R), L: (more.sole?.L || 0) + Math.max(0, -low.L) };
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
    list.forEach((b, i) => { bones[i].matrix.compose(b.at, b.R, ONE); bones[i].matrixWorldNeedsUpdate = true; });
    group.matrixWorldNeedsUpdate = true;
    return out;
  }
  function solve(x, ph, fit, lift, on, more = { lean: 0, tip: 0 }) {
    const j = jointsAt(x, ph, woman), p = j.pose, tw = -j.tw;
    let lean = -p.t * RAD + more.lean;
    const world = (a) => V(a[0] * scale, ankleY + (a[1] - 7.5) * scale, a[2] * scale);
    const T = about(Z, lean), hips = world(j.hips).add(lift);
    const M = group.matrix, arch = (fit.arch || 0) * RAD, gaze = fit.gaze ?? 0.8, shrug = [fit.shrug || 0].flat(), chest = B.spine01.R;
    group.matrixAutoUpdate = false;
    // A shoulder drops as its arm comes down to the side, and rises as it goes up over the head.
    const over = (s) => { const o = s === "R" ? j.near : j.far; return step(0.3, 0.95, arr(o.elbow).sub(arr(o.shoulder)).normalize().dot(world(j.neck).sub(world(j.hips)).normalize())); };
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
        // An arm over the head starts closer to the neck.
        B["upperarm01." + s].off = V(0, TUCK[1], -rest[s].z * TUCK[0]).multiplyScalar(scale * over(s)).applyQuaternion(chest);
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
    const tip = (g) => { lean += g; T.setFromAxisAngle(Z, lean); trunk(); };
    trunk();
    neck(); // before the hands, for those that hold the head
    // Hands that carry the body: it comes along until they reach.
    const plan = holds({ x, ph, j, p, B, rest, scale, world, chest, hips, M, ik, trunk, tip, fit, more, ahead: more.bar || 0, aside: more.out || { R: 0, L: 0 } });
    neck();
    const up = plan.up, out = { chest, hips, side: {}, grip: plan.grip, j, p, M, plan, up };
    for (const s of fit.cross ? ["L", "R"] : ["R", "L"]) {
      const r = rest[s], o = s === "R" ? j.near : j.far, z = r.z;
      // ---- leg ----
      place("pelvis." + s, T);
      const hip = place("upperleg01." + s, T).at.clone(), fix = fit.leg, sole = (fix ? 6 - fix[1] : o.a - 20) * RAD;
      const ankle = world(o.ankle).add(plan.legs).addScaledVector(lift, (on?.legs != null ? on.legs.includes(s) : on?.leg && o.a > 100) ? 1 : 0).addScaledVector(plan.up, (more.feet || 0) + (more.sole?.[s] || 0)), bow = V(...o.knee.map((v, i) => v - (o.hip[i] + o.ankle[i]) / 2));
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
      const lifted = step(13 * scale, 38 * scale, ankle.y);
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
        const to = about(V().crossVectors(perp(fw, sh), sh).normalize(), (fit.point || 0) * RAD).multiply(qS), n = fit.point ? lifted : 1;
        qA.slerp(to, n);
        qB.slerp(to, n);
      }
      const loose = follows ? new THREE.Quaternion() : about(V().crossVectors(front, sh).normalize(), -over * air * step(0.3, 0.8, Math.hypot(ahead.dot(sh), ahead.dot(front))) * RAD);
      place("foot." + s, qA.premultiply(loose));
      place("toe2-1." + s, qB.premultiply(loose).slerp(qA, air)); // on tiptoe the toes stay flat
      // ---- arm ----
      const sp = B["upperarm01." + s].at.clone(), { to, el, hd, pm, k = 1, curl, held, flat: open, free = 0 } = plan.side[s];
      let arm = ik(sp, to, r.a1, r.a2, el);
      // The elbow stays above the floor: the arm turns round the line from shoulder to hand until it does.
      const own = on?.arm || on?.turn?.[2] === "arm"; // the whole body settles on the forearm
      const high = (v) => v.clone().applyMatrix4(M).y - 4.6 * scale;
      const least = (f) => { let a = 0, b = 1; for (let n = 0; n < 10; n++) { const u = (a + b) / 2; high(f(u).mid) < -0.2 ? (a = u) : (b = u); } return f(b); }; // so nothing jumps
      if (high(arm.mid) < -0.2 && !held && !own) { // a free hand slides further out, which opens the elbow
        const away = to.clone().sub(sp), h = away.dot(up), flat = perp(away, up), most = Math.sqrt(Math.max(0, (r.a1 + r.a2 - 0.4) ** 2 - h * h)) - away.dot(flat);
        if (most > 0) { arm = least((u) => ik(sp, to.clone().addScaledVector(flat, u * most), r.a1, r.a2, el)); to.copy(arm.end); }
      }
      if (high(arm.mid) < -0.3 && !own) {
        const line = dir(sp, arm.end), top = perp(up, line), out = V().crossVectors(line, top);
        // How far round from straight up it points; it comes up the short way.
        const g = Math.atan2(arm.w.dot(out), arm.w.dot(top));
        const turned = (u) => ik(sp, to, r.a1, r.a2, top.clone().multiplyScalar(Math.cos(g * (1 - u))).addScaledVector(out, Math.sin(g * (1 - u))));
        arm = least(turned);
      }
      const upper = dir(sp, arm.mid), fo = dir(arm.mid, arm.end), ln = dir(sp, arm.end), w = arm.w;
      // The elbow's hinge: across the plane the arm bends in, also when it's straight.
      const h0 = V().crossVectors(r.up, r.fo).normalize(), h = V().crossVectors(w, ln).normalize();
      const qU = turn(r.up, h0, upper, h), qF = turn(r.fo, h0, fo, h);
      const sw = new THREE.Quaternion().setFromUnitVectors(r.up.clone().applyQuaternion(chest), upper).multiply(chest), gu = wrap(spinOf(h0.clone().applyQuaternion(sw), h, upper), z * MID.u);
      place("upperarm01." + s, about(upper, eases(gu, z * MID.u) * 0.8).multiply(sw));
      place("upperarm02." + s, qU);
      Object.assign(B["cap." + s], { at: B["upperarm01." + s].at }).R.copy(B["clavicle." + s].R).slerp(B["upperarm01." + s].R, 0.5);
      // The hand's own turn, split into what the forearm does (round its length) and what the wrist bends.
      // An empty hand hangs in line with the forearm, its palm to the body.
      const mine = r.palm.clone().applyQuaternion(qF), body = V(0, 0, -z).applyQuaternion(chest), sees = step(0.25, 0.7, body.clone().addScaledVector(fo, -body.dot(fo)).length());
      const calm = free * sees * wrap(spinOf(mine, body, fo), z * MID.f);
      let qH = about(fo, calm).multiply(qF), gf = calm;
      if (hd) {
        const rel = turn(r.hand, r.palm, hd, pm).multiply(qF.clone().invert());
        const twist = wrap(2 * Math.atan2(rel.x * fo.x + rel.y * fo.y + rel.z * fo.z, rel.w), z * MID.f);
        const bent = rel.multiply(about(fo, -twist));
        if (bent.w < 0) bent.set(-bent.x, -bent.y, -bent.z, -bent.w);
        gf = calm * (1 - k) + twist * k;
        qH = new THREE.Quaternion().slerp(bent, k).multiply(about(fo, gf)).multiply(qF);
      }
      place("lowerarm01." + s, about(fo, eases(gf, z * MID.f) * 0.3).multiply(qF));
      place("lowerarm02." + s, about(fo, eases(gf, z * MID.f) * 0.75).multiply(qF));
      place("wrist." + s, qH);
      // Fingers bend round the axis across the palm.
      const ax = V().crossVectors(r.hand, r.palm).normalize();
      const shut = open ? palms.flat(s) : held && palms.close(s, held.key, held.f, held.at || { to, hd, pm }, held.wide), grab = held?.w ?? 1, calmly = free && palms.ease(s), easy = free * (1 - (hd ? k : 0));
      for (let i = 1; i <= 5; i++) {
        let q = qH.clone();
        for (let k = 1; k <= 3; k++) {
          const c = curl[i - 1] * RAD * (i === 1 ? 0.6 : [0.75, 1, 0.7][k - 1]), f = dir(B[`finger${i}-${k}.${s}`].h, B[`finger${i}-${k}.${s}`].t);
          q = q.multiply(about(i === 1 ? V().crossVectors(f, r.palm).normalize() : ax, c));
          if (calmly) q = q.clone().slerp(qH.clone().multiply(calmly[i - 1][k - 1]), easy);
          place(`finger${i}-${k}.${s}`, shut ? q.clone().slerp(qH.clone().multiply(shut[i - 1][k - 1]), grab) : q);
        }
      }
      // Fingertips that would go into the floor: the wrist bends back.
      if (!held && !x.prop?.startsWith("roller")) {
        const tips = [2, 3, 4, 5].map((i) => { const b = B[`finger${i}-3.${s}`]; return b.t.clone().sub(b.h).applyQuaternion(b.R).add(b.at).sub(arm.end); });
        const wy = arm.end.clone().applyMatrix4(M).y, low = tips.map((v) => [v, wy + v.dot(up) - 0.9 * scale]).sort((a, b) => a[1] - b[1])[0];
        if (low[1] < -0.2 && wy > 0) {
          const v = low[0], l = v.length(), a0 = Math.asin(v.dot(up) / l), a1 = Math.asin(Math.max(-1, Math.min(1, (0.9 * scale - wy) / l))), back = about(V().crossVectors(v, up).normalize(), a1 - a0);
          for (const n of ["wrist", ...[1, 2, 3, 4, 5].flatMap((i) => [1, 2, 3].map((k) => `finger${i}-${k}`))]) place(n + "." + s, back.clone().multiply(B[n + "." + s].R));
        }
      }
      out.side[s] = { wrist: arm.end, knee: leg.mid, ankle: leg.end, elbow: arm.mid, shoulder: sp, hip, th, sh, fo, gu, gf, gt: g, miss: arm.end.distanceTo(to) };
    }
    return out;
  }
  /** The Glow look: other materials on the same body (glow.js). `null`: its own again. */
  let lights = null;
  const glows = (g) => {
    lights ||= g && Object.fromEntries(["body", "head"].map((n, i) => [n, g.part(areas[i].work, () => mats[n].normalMap)]));
    for (const n of ["body", "head"]) parts[n].material = g ? lights[n] : mats[n];
    if (parts.hair) parts.hair.material = g ? g.thing : mats.hair;
  };
  show();
  return { group, glows, pose, paint, bare, clothes, show, parts, B, scale, tris: Object.values(parts).reduce((n, m) => n + m.geometry.index.count / 3, 0) };
}
