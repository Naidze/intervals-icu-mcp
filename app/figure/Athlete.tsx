// The realistic athlete doing an exercise, turned with a finger. The drawing itself is gpu.js; the movements, the body and
// the studio are the website's.
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, AppState, Image, PixelRatio, Platform, StyleSheet, Text, View, type ViewStyle } from "react-native";
import { Canvas, type CanvasRef, requestAnimationFrame } from "react-native-webgpu";
import { bounds, jointsAt } from "../../src/watts/figure/body";
import { MOVES, roundOf } from "../../src/watts/figure/poses";
import type { Look } from "../../src/watts/apptypes";
import { LIGHT, pixels } from "../../src/watts/figure/real/frame.js";
import places from "../../src/watts/figure/real/places.json";
import type { Theme } from "../theme";
import { Sideways } from "../ui/sideways";
import { still } from "../ui/stills";
import { filesFor } from "./files";
import { studio } from "./gpu";

export type Who = "man" | "woman";
interface Props {
  id: string;
  who: Who;
  look: Look;
  /** 0 stands still. */
  speed: number;
  /** Turns to here when it's another one: [round, up]. */
  view?: readonly [number, number] | null;
  /** The left side works, not the right. */
  mirror?: boolean;
  /** Another exercise is seen from where the last one was turned to. */
  keepTurn?: boolean;
  /** Turned by hand for the first time. */
  onTurn?: () => void;
  theme: Theme;
  /** Frames a second, about once a second while it moves. */
  onPace?: (fps: number) => void;
  style?: ViewStyle;
}

const PLACES = places as unknown as Record<Who, { scale: number } & Record<string, number[]>>;
/** Android phones start lighter: without the darker folds, a bit less sharp, a smaller shadow. Many have a slow graphics chip. */
const LIGHT_START = Platform.OS === "android";
/** So many frames are timed at once, and with fewer a second it's drawn more simply. */
const LOOK_EVERY = LIGHT_START ? 24 : 60, ENOUGH = LIGHT_START ? 45 : 28;
/** How many things this phone had to leave out so far, so the next athlete starts that way. */
const left = { real: 0, glow: 0 };

const boxes: Record<string, ReturnType<typeof bounds>> = {};
/** Sees the whole movement from any side (camera() in client.js). */
const cameraFor = (id: string, yaw: number, pitch: number) => {
  const b = (boxes[id] ||= bounds(MOVES[id])), wide = Math.max(b.w, b.d);
  return { yaw, pitch, at: b.at, w: wide * 1.04, h: Math.max(b.h, b.h * Math.cos(pitch) + wide * Math.sin(pitch)) * 1.04 };
};
const viewOf = (id: string) => (MOVES[id].view || [0.5, 0.16]) as [number, number];

export function Athlete({ id, who, look, speed, view, theme, onPace, style, mirror = false, keepTurn = false, onTurn }: Props) {
  const canvas = useRef<CanvasRef>(null), [state, setState] = useState<"loading" | "ready" | "failed">("loading"), [box, setBox] = useState<{ w: number; h: number } | null>(null);
  // What the drawing loop reads: it runs on its own, outside React.
  const now = useRef({ id, who, look, speed, onPace, onTurn, side: 1, dirty: true }).current;
  const turn = useRef({ yaw: viewOf(id)[0], pitch: viewOf(id)[1], vel: 0, held: false, touched: false, to: null as [number, number] | null }).current;
  const scene = useRef<any>(null);
  if (now.id !== id && !(keepTurn && turn.touched)) Object.assign(turn, { yaw: viewOf(id)[0], pitch: viewOf(id)[1], vel: 0, touched: false, to: null });
  Object.assign(now, { id, look, speed, onPace, onTurn, side: mirror ? -1 : 1, dirty: true });

  useEffect(() => {
    let on = true;
    const from = Date.now();
    (async () => {
      const adapter = await navigator.gpu.requestAdapter({ powerPreference: "high-performance" });
      if (!adapter) throw new Error("This phone has no WebGPU");
      const device = await adapter.requestDevice(), context = canvas.current?.getContext("webgpu");
      if (!on) return device.destroy();
      if (!context) throw new Error("Nothing to draw on");
      const cv = context.canvas as any, s = await studio(cv, now.who, { files: filesFor(device), file: (name: string) => name, jointsAt, moves: MOVES, context, device, ...(LIGHT_START && { shadow: 1024 }) });
      if (!on) return device.destroy();
      scene.current = { s, device };
      s.dark(theme.dark);
      if (now.look !== "muscles") await s.clothes();
      if (now.look === "glow") s.glow(LIGHT, theme.dark ? theme.bg : null);
      if (!on) return;
      let last = 0, t = 0, was = "", shown = false, frames = 0, spent = 0, sharp = LIGHT_START ? 1.5 : 2;
      if (LIGHT_START) s.plain();
      // What a phone that can't keep up leaves out, one after the other. The Glow look has no folds or shadows: it's only drawn less sharp.
      const less = (to: number) => () => { sharp = Math.min(sharp, to); };
      // 30 pictures a second at an even pace look better than a jumpy 40, and the rest of the app stays quick.
      const calm = () => { gap = 28; };
      const steps = LIGHT_START ? { real: [s.simple, less(1.25), less(1), calm, less(0.75)], glow: [less(1.25), less(1), calm, less(0.75)] } : { real: [s.plain, s.simple], glow: [less(1.5), less(1)] };
      let gap = 0;
      const did = { real: 0, glow: 0 }, leave = (k: "real" | "glow") => { steps[k][did[k]++]?.(); left[k] = Math.max(left[k], Math.min(did[k], steps[k].length)); };
      const kind = now.look === "glow" ? "glow" : "real";
      if (LIGHT_START) while (did[kind] < left[kind]) leave(kind);
      const loop = (time: number) => {
        if (!on) return;
        requestAnimationFrame(loop);
        if (time - last < gap) return;
        const dt = Math.min(0.1, (time - last) / 1000);
        last = time;
        if (was !== now.id) [was, t] = [now.id, (MOVES[now.id].at ?? 0.5) * roundOf(MOVES[now.id])];
        t += dt * now.speed;
        if (!turn.held && Math.abs(turn.vel) > 0.0004) {
          turn.yaw += turn.vel;
          turn.vel *= 0.93;
          now.dirty = true;
        }
        if (turn.to) {
          const [yaw, pitch] = turn.to, k = 1 - Math.pow(0.88, dt * 60);
          turn.yaw += (yaw - turn.yaw) * k;
          turn.pitch += (pitch - turn.pitch) * k;
          if (Math.abs(yaw - turn.yaw) + Math.abs(pitch - turn.pitch) < 0.002) turn.to = null;
          now.dirty = true;
        }
        if (!now.speed && !now.dirty) return;
        now.dirty = false;
        // Two pixels to a point are sharp enough, also on a phone that has three.
        const k = Math.min(sharp, PixelRatio.get()), w = Math.round(cv.clientWidth * k), h = Math.round(cv.clientHeight * k);
        if (!w || !h) return;
        s.at(now.id, (t / roundOf(MOVES[now.id])) % 1, now.look === "muscles");
        s.draw(cameraFor(now.id, turn.yaw, turn.pitch), w, h);
        context.present();
        // The first picture takes a few seconds: the graphics chip gets its programs.
        if (!shown) {
          shown = true;
          setState("ready");
          console.info(`3D athlete: ready after ${Date.now() - from} ms`);
          return;
        }
        if (!now.speed) return;
        spent += dt;
        if (++frames < LOOK_EVERY) return;
        now.onPace?.(Math.round(frames / spent));
        if (frames / spent < (gap ? 24 : ENOUGH)) leave(now.look === "glow" ? "glow" : "real");
        frames = spent = 0;
      };
      requestAnimationFrame(loop);
    })().catch((e) => {
      console.error("3D athlete:", e);
      if (on) setState("failed");
    });
    return () => {
      on = false;
      scene.current?.s.renderer.dispose();
      scene.current?.device.destroy();
      scene.current = null;
    };
  }, []);

  useEffect(() => {
    const s = scene.current?.s;
    now.who = who;
    if (!s || state !== "ready") return;
    s.wear(who).then(() => (look === "muscles" ? null : s.clothes())).then(() => { now.dirty = true; }).catch((e: unknown) => console.error("3D athlete:", e));
  }, [who, look, state]);
  useEffect(() => {
    scene.current?.s.dark(theme.dark);
    if (state === "ready") scene.current?.s.glow(look === "glow" ? LIGHT : null, theme.dark ? theme.bg : null);
    now.dirty = true;
  }, [theme, look, state]);
  useEffect(() => {
    if (!view) return;
    const full = 2 * Math.PI;
    Object.assign(turn, { to: [view[0] + Math.round((turn.yaw - view[0]) / full) * full, view[1]], vel: 0 });
  }, [view]);
  // Back from another app: the picture may be gone.
  useEffect(() => {
    const sub = AppState.addEventListener("change", () => { now.dirty = true; });
    return () => sub.remove();
  }, []);

  const drag = useRef({ x: 0, y: 0 }).current;
  const hold = () => {
    Object.assign(drag, { x: 0, y: 0 });
    if (!turn.touched) now.onTurn?.();
    Object.assign(turn, { held: true, touched: true, vel: 0, to: null });
  };
  const move = (x: number, y: number) => {
    turn.vel = -(x - drag.x) * 0.0095 * now.side;
    turn.yaw += turn.vel;
    turn.pitch = Math.max(-0.12, Math.min(1.45, turn.pitch + (y - drag.y) * 0.007));
    Object.assign(drag, { x, y });
    now.dirty = true;
  };

  // The still picture, laid where the athlete will stand (poster() in client.js), so nothing jumps when he starts to move.
  const picture = state === "ready" ? null : still(id, who), place = PLACES[who][id] as number[] | undefined;
  const k = box && place ? pixels(cameraFor(id, ...viewOf(id)), box.w, box.h, PLACES[who].scale) : 0;
  const spot = box && place ? { left: box.w / 2 + place[0] * k, top: box.h / 2 + place[1] * k, width: place[2] * k, height: place[3] * k } : null;
  return (
    <Sideways style={[style, look === "glow" && !theme.dark && { backgroundColor: "#040506" }, mirror && { transform: [{ scaleX: -1 }] }]} onLayout={(e) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })} accessible accessibilityRole="image" accessibilityLabel={`3D ${who} doing the exercise. Drag to turn.`} onHold={hold} onDrag={(_, dx, dy) => move(dx, dy)} onGone={() => { turn.held = false; }}>
      <Canvas ref={canvas} style={StyleSheet.absoluteFill} />
      {state !== "ready" && (
        <View style={[StyleSheet.absoluteFill, styles.wait]} pointerEvents="none">
          {picture ? <Image source={picture} style={[spot ? { position: "absolute", ...spot } : styles.still, state === "loading" && styles.faint]} resizeMode={spot ? "stretch" : "contain"} accessible={false} /> : null}
          {state === "loading" && <ActivityIndicator color={theme.accent} size="large" />}
        </View>
      )}
      {state === "failed" && <Text style={[styles.failed, { color: theme.err }, mirror && { transform: [{ scaleX: -1 }] }]}>The 3D athlete can't be shown on this phone.</Text>}
    </Sideways>
  );
}

const styles = StyleSheet.create({
  wait: { alignItems: "center", justifyContent: "center", gap: 24 },
  still: { width: "80%", height: "88%" },
  faint: { opacity: 0.55 },
  failed: { position: "absolute", left: 16, bottom: 0, fontSize: 13 },
});
