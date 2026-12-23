// The studio the realistic athlete stands in: lights, floor, equipment and camera. Bundled on its own into
// athlete.js (scripts/build-figure.mjs) and loaded by client.js where there's an athlete that moves.
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { athlete, look } from "./athlete.js";
import { finer } from "./finer.js";
import { distance, FOV } from "./frame.js";
import { props } from "./props.js";

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const RAD = Math.PI / 180;

/** `file(name)`: the address of a file in public/watts-next/athlete; `jointsAt`, `moves`: body.ts and poses.ts. */
export async function studio(canvas, who, { file, jointsAt, moves }) {
  // The files first: nothing is taken from the canvas until they're here, so the simple figure can still have it.
  const people = {}, person = (w) => (people[w] ||= athlete(w, file, jointsAt));
  let me = await person(who);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(FOV, 1, 20, 3000);
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.42;
  const key = new THREE.DirectionalLight("#fff1e2", 2.7), rim = new THREE.DirectionalLight("#cfe0ff", 1.5), fill = new THREE.DirectionalLight("#ffffff", 0.35);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { near: 50, far: 800 });
  key.shadow.normalBias = 0.7;
  key.shadow.bias = -0.0006;
  key.shadow.radius = 3;
  const floor = new THREE.Mesh(new THREE.CircleGeometry(400, 64).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: 0.34 }));
  floor.receiveShadow = true;
  scene.add(key, key.target, rim, fill, floor);
  // Where a foot or a hand touches, the floor is darkest.
  const soft = document.createElement("canvas");
  soft.width = soft.height = 64;
  const c2 = soft.getContext("2d"), gr = c2.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, "rgba(0,0,0,.6)");
  gr.addColorStop(0.5, "rgba(0,0,0,.25)");
  gr.addColorStop(1, "rgba(0,0,0,0)");
  c2.fillStyle = gr;
  c2.fillRect(0, 0, 64, 64);
  const spot = new THREE.CanvasTexture(soft), under = ["foot.R", "foot.L", "wrist.R", "wrist.L"].map((n) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: spot, transparent: true, depthWrite: false }));
    m.userData = { bone: n, tip: n.replace("foot", "toe2-1").replace("wrist", "finger3-1") };
    scene.add(m);
    return m;
  });

  // Lines on the floor that pass by under someone who walks (poses.ts: `walk`, `went`).
  const GAP = 40, LONG = 6 * GAP, WIDE = 110;
  const drawn = (w, h, f) => { const c = document.createElement("canvas"); c.width = w; c.height = h; f(c.getContext("2d")); return new THREE.CanvasTexture(c); };
  const line = drawn(64, 4, (c) => { c.fillStyle = "#fff"; c.fillRect(30, 0, 4, 4); });
  line.wrapS = THREE.RepeatWrapping;
  line.repeat.x = LONG / GAP;
  line.anisotropy = 4;
  const fade = drawn(128, 64, (c) => {
    c.setTransform(1, 0, 0, 0.5, 0, 0);
    const g = c.createRadialGradient(64, 64, 14, 64, 64, 63);
    g.addColorStop(0, "#fff");
    g.addColorStop(1, "#000");
    c.fillStyle = g;
    c.fillRect(0, 0, 128, 128);
  });
  const path = new THREE.Mesh(new THREE.PlaneGeometry(LONG, WIDE).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: line, alphaMap: fade, transparent: true, depthWrite: false }));
  path.position.y = 0.05;
  scene.add(path);
  // How far the floor has passed at each moment of a round: as far as the standing foot went back. A whole number of lines.
  let passed = null, rounds = 0, before = 0;
  const STEPS = 120, passes = () => {
    if (x.went) return Array.from({ length: STEPS + 1 }, (_, i) => x.went(i / STEPS) / GAP);
    const far = [0];
    let a = jointsAt(x, 0);
    for (let i = 1; i <= STEPS; i++) {
      const b = jointsAt(x, i / STEPS);
      far.push(far[i - 1] + Math.max(0, ...["near", "far"].map((s) => a[s].ankle[0] - b[s].ankle[0])));
      a = b;
    }
    const lines = Math.max(1, Math.round(far[STEPS] / GAP));
    return far.map((d) => (d / far[STEPS]) * lines);
  };

  let lines = true, id = "", x = null, kit = null, last = null, wall = "";
  const api = { renderer, scene, camera, get scale() { return me.scale; } };
  const set = () => {
    if (kit) { scene.remove(kit.group); kit.dispose(); }
    kit = props(x, me.scale);
    kit.wall.emissive.copy(kit.wall.color.set(wall));
    scene.add(kit.group);
    me.paint(x);
    const goes = Boolean(x.walk || x.went);
    path.visible = goes && lines;
    passed = goes ? passes() : null;
    rounds = before = 0;
    path.scale.setScalar(me.scale);
  };
  scene.add(me.group);
  api.wear = async (w) => {
    const p = await person(w);
    if (p === me) return;
    scene.remove(me.group);
    scene.add((me = p).group);
    if (x) set();
  };
  /** The body at a moment (0-1) of an exercise. */
  api.at = (next, ph, muscles) => {
    if (next !== id) {
      id = next;
      x = { ...moves[id], id };
      set();
    }
    me.bare(muscles);
    // How hard the muscles work right now: most at the far end of the movement.
    const work = x.hold ? 0.8 : 0.5 - 0.5 * Math.cos(2 * Math.PI * ph);
    look.flex.value = 0.25 + 0.75 * work;
    look.fold.value = work;
    last = me.pose(x, ph, finer(x, ph, work));
    last.foot = { R: V(), L: V() };
    for (const s of ["R", "L"]) last.foot[s].copy(me.B["toe2-1." + s].at).applyMatrix4(last.M);
    // How far it has come, over all the rounds: a ball keeps rolling.
    if (ph < before - 0.5) rounds++;
    before = ph;
    last.went = x.went ? rounds * x.went(1) + x.went(ph) : 0;
    kit.update(last);
    if (passed) {
      const i = Math.min(STEPS - 1, Math.floor(ph * STEPS)), u = ph * STEPS - i;
      line.offset.x = (passed[i] + (passed[i + 1] - passed[i]) * u) % 1;
    }
    for (const m of under) {
      const a = me.B[m.userData.bone].at.clone().applyMatrix4(last.M), b = me.B[m.userData.tip].at.clone().applyMatrix4(last.M), hand = m.userData.bone[0] === "w";
      const near = 1 - Math.min(1, Math.max(0, Math.min(a.y, b.y) - (hand ? 3 : 5)) / 9);
      m.visible = near > 0.02;
      m.material.opacity = near * (hand ? 0.8 : 1);
      m.position.set((a.x + b.x) / 2, 0.1, (a.z + b.z) / 2);
      m.scale.set(hand ? 24 : 44, 1, hand ? 14 : 20);
      m.rotation.y = -Math.atan2(b.z - a.z, b.x - a.x);
    }
    return last;
  };
  /** Draws it. `cam`: { yaw (0 = seen from the athlete's right, 1.57 = from the front), pitch, at, w, h } in body.ts sizes. */
  api.draw = (cam, w, h) => {
    if (canvas.width !== w || canvas.height !== h) renderer.setSize(w, h, false);
    camera.aspect = w / h;
    const { yaw, pitch } = cam, S = me.scale, mid = V(...cam.at).multiplyScalar(S);
    const far = distance(cam, camera.aspect, S);
    camera.position.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(far).add(mid);
    camera.lookAt(mid);
    camera.updateProjectionMatrix();
    // The lights come along part of the way, so the side you look at is never dark.
    const a = yaw + 0.75, b = yaw + Math.PI - 0.5, r = Math.max(95, cam.w * 0.62 * S, cam.h * 0.62 * S);
    key.target.position.copy(mid);
    key.position.set(Math.sin(a) * 190, 300, Math.cos(a) * 190).add(mid);
    rim.position.set(Math.sin(b) * 200, 190, Math.cos(b) * 200);
    fill.position.set(Math.sin(yaw - 0.9) * 200, 60, Math.cos(yaw - 0.9) * 200);
    const c = key.shadow.camera;
    if (c.right !== r) { Object.assign(c, { left: -r, right: r, top: r, bottom: -r }); c.updateProjectionMatrix(); }
    kit?.group.userData.view?.(yaw);
    renderer.render(scene, camera);
  };
  api.dark = (d, paint = d ? "#4a5050" : "#cfd3d1") => {
    wall = paint;
    floor.material.opacity = d ? 0.6 : 0.3;
    path.material.color.set(d ? "#8a9391" : "#7d8683");
    path.material.opacity = d ? 0.45 : 0.5;
    renderer.toneMappingExposure = d ? 0.8 : 0.86;
    rim.intensity = d ? 2.2 : 1.3;
    look.clayColor.value.set(d ? "#8b9291" : "#b4bab9");
    if (kit) kit.wall.emissive.copy(kit.wall.color.set(wall));
  };
  /** Pictures go without the lines on the floor. */
  api.noLines = () => { lines = false; };
  /** For slow phones: no moving shadow, only the soft spots under hands and feet. */
  api.simple = () => { key.castShadow = false; };
  api.me = () => me;
  api.dark(false);
  return api;
}
