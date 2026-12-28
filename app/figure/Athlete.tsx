// The realistic athlete doing an exercise, turned with a finger. The drawing itself is gpu.js; the movements, the body and
// the studio are the website's.
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, AppState, Image, PanResponder, PixelRatio, StyleSheet, Text, View, type ViewStyle } from "react-native";
import { Canvas, type CanvasRef, requestAnimationFrame } from "react-native-webgpu";
import { bounds, jointsAt } from "../../src/watts/figure/body";
import { MOVES, roundOf } from "../../src/watts/figure/poses";
import type { Theme } from "../theme";
import { still } from "../ui/stills";
import { filesFor } from "./files";
import { studio } from "./gpu";

export type Who = "man" | "woman";
export type Look = "athlete" | "muscles";
interface Props {
  id: string;
  who: Who;
  look: Look;
  /** 0 stands still. */
  speed: number;
  /** Turns to here when it's another one: [round, up]. */
  view?: readonly [number, number] | null;
  theme: Theme;
  /** Frames a second, about once a second while it moves. */
  onPace?: (fps: number) => void;
  style?: ViewStyle;
}

const boxes: Record<string, ReturnType<typeof bounds>> = {};
/** Sees the whole movement from any side (camera() in client.js). */
const cameraFor = (id: string, yaw: number, pitch: number) => {
  const b = (boxes[id] ||= bounds(MOVES[id])), wide = Math.max(b.w, b.d);
  return { yaw, pitch, at: b.at, w: wide * 1.04, h: Math.max(b.h, b.h * Math.cos(pitch) + wide * Math.sin(pitch)) * 1.04 };
};
const viewOf = (id: string) => (MOVES[id].view || [0.5, 0.16]) as [number, number];

export function Athlete({ id, who, look, speed, view, theme, onPace, style }: Props) {
  const canvas = useRef<CanvasRef>(null), [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  // What the drawing loop reads: it runs on its own, outside React.
  const now = useRef({ id, who, look, speed, onPace, dirty: true }).current;
  const turn = useRef({ yaw: viewOf(id)[0], pitch: viewOf(id)[1], vel: 0, held: false, to: null as [number, number] | null }).current;
  const scene = useRef<any>(null);
  if (now.id !== id) [turn.yaw, turn.pitch, turn.vel] = [...viewOf(id), 0];
  Object.assign(now, { id, look, speed, onPace, dirty: true });

  useEffect(() => {
    let on = true;
    const from = Date.now();
    (async () => {
      const adapter = await navigator.gpu.requestAdapter({ powerPreference: "high-performance" });
      if (!adapter) throw new Error("This phone has no WebGPU");
      const device = await adapter.requestDevice(), context = canvas.current?.getContext("webgpu");
      if (!on) return device.destroy();
      if (!context) throw new Error("Nothing to draw on");
      const cv = context.canvas as any, s = await studio(cv, now.who, { files: filesFor(device), file: (name: string) => name, jointsAt, moves: MOVES, context, device });
      if (!on) return device.destroy();
      scene.current = { s, device };
      s.dark(theme.dark);
      if (now.look === "athlete") await s.clothes();
      if (!on) return;
      let last = 0, t = 0, was = "", shown = false, frames = 0, spent = 0, slow = 0;
      const loop = (time: number) => {
        if (!on) return;
        requestAnimationFrame(loop);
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
        const k = Math.min(2, PixelRatio.get()), w = Math.round(cv.clientWidth * k), h = Math.round(cv.clientHeight * k);
        if (!w || !h) return;
        s.at(now.id, (t / roundOf(MOVES[now.id])) % 1, now.look === "muscles");
        s.draw(cameraFor(now.id, turn.yaw, turn.pitch), w, h);
        context.present();
        // The first picture takes a few seconds: the graphics chip gets its programs.
        if (!shown) {
          shown = true;
          setState("ready");
          console.info(`3D athlete: ready after ${Date.now() - from} ms`);
        }
        // A phone that can't keep up draws no darker folds, then no moving shadow.
        if (!now.speed) return;
        spent += dt;
        if (++frames < 60) return;
        now.onPace?.(Math.round(frames / spent));
        if (frames / spent < 28 && slow < 2) slow++ ? s.simple() : s.plain();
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
    s.wear(who).then(() => (look === "athlete" ? s.clothes() : null)).then(() => { now.dirty = true; }).catch((e: unknown) => console.error("3D athlete:", e));
  }, [who, look, state]);
  useEffect(() => {
    scene.current?.s.dark(theme.dark);
    now.dirty = true;
  }, [theme.dark, state]);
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
  const pan = useRef(PanResponder.create({
    // A finger that goes up or down scrolls the page.
    onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 4 && Math.abs(g.dx) > Math.abs(g.dy),
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: (_, g) => { Object.assign(drag, { x: g.dx, y: g.dy }); Object.assign(turn, { held: true, vel: 0, to: null }); },
    onPanResponderMove: (_, g) => {
      turn.vel = -(g.dx - drag.x) * 0.0095;
      turn.yaw += turn.vel;
      turn.pitch = Math.max(-0.12, Math.min(1.45, turn.pitch + (g.dy - drag.y) * 0.007));
      Object.assign(drag, { x: g.dx, y: g.dy });
      now.dirty = true;
    },
    onPanResponderRelease: () => { turn.held = false; },
    onPanResponderTerminate: () => { turn.held = false; },
  })).current;

  const picture = state === "ready" ? null : still(id, who);
  return (
    <View style={style} accessible accessibilityRole="image" accessibilityLabel={`3D ${who} doing the exercise. Drag to turn.`} {...pan.panHandlers}>
      <Canvas ref={canvas} style={StyleSheet.absoluteFill} />
      {state !== "ready" && (
        <View style={[StyleSheet.absoluteFill, styles.wait]} pointerEvents="none">
          {picture ? <Image source={picture} style={[styles.still, state === "loading" && styles.faint]} resizeMode="contain" accessible={false} /> : null}
          {state === "loading" && <ActivityIndicator color={theme.accent} size="large" />}
        </View>
      )}
      {state === "failed" && <Text style={[styles.failed, { color: theme.err }]}>The 3D athlete can't be shown on this phone.</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  wait: { alignItems: "center", justifyContent: "center", gap: 24 },
  still: { width: "80%", height: "88%" },
  faint: { opacity: 0.55 },
  failed: { position: "absolute", left: 16, bottom: 0, fontSize: 13 },
});
