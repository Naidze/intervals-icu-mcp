// The realistic athlete doing an exercise, turned with a finger. The drawing itself is gpu.js; the movements, the body and
// the studio are the website's.
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, AppState, Image, PixelRatio, StyleSheet, Text, View, type ViewStyle } from "react-native";
import { Canvas, type CanvasRef, requestAnimationFrame } from "react-native-webgpu";
import { bounds } from "../../src/watts/figure/body";
import { MOVES, roundOf } from "../../src/watts/figure/poses";
import type { Look } from "../../src/watts/phone/apptypes";
import { LIGHT, pixels } from "../../src/watts/figure/real/frame.js";
import places from "../../src/watts/figure/real/places.json";
import type { Theme } from "../theme";
import { Sideways } from "../ui/sideways";
import { still } from "../ui/stills";
import BOXES from "./boxes.json";
import { enter, type Guest, inFront, type Kept, leave, LIGHT_START } from "./keep";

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
/** So many frames are timed at once, and with fewer a second it's drawn more simply. */
const LOOK_EVERY = LIGHT_START ? 24 : 60,
  ENOUGH = LIGHT_START ? 45 : 28;

/** How much room each movement takes, worked out beforehand (app/tools/boxes.mjs): a phone needs up to a second for one. */
const boxes: Record<string, ReturnType<typeof bounds>> = Object.fromEntries(
  Object.entries(BOXES).map(([id, [x, y, z, w, h, d]]) => [id, { at: [x, y, z], w, h, d }]),
);
/** Sees the whole movement from any side (camera() in client.js). */
const cameraFor = (id: string, yaw: number, pitch: number) => {
  const b = (boxes[id] ||= bounds(MOVES[id])),
    wide = Math.max(b.w, b.d);
  return {
    yaw,
    pitch,
    at: b.at,
    w: wide * 1.04,
    h: Math.max(b.h, b.h * Math.cos(pitch) + wide * Math.sin(pitch)) * 1.04,
  };
};
const viewOf = (id: string) => (MOVES[id].view || [0.5, 0.16]) as [number, number];

export function Athlete({
  id,
  who,
  look,
  speed,
  view,
  theme,
  onPace,
  style,
  mirror = false,
  keepTurn = false,
  onTurn,
}: Props) {
  const canvas = useRef<CanvasRef>(null),
    [state, setState] = useState<"loading" | "ready" | "failed">("loading"),
    [box, setBox] = useState<{ w: number; h: number } | null>(null);
  // What the drawing loop reads: it runs on its own, outside React.
  const now = useRef({
    id,
    who,
    look,
    dark: theme.dark,
    page: theme.bg,
    speed,
    onPace,
    onTurn,
    side: 1,
    dirty: true,
  }).current;
  const turn = useRef({
    yaw: viewOf(id)[0],
    pitch: viewOf(id)[1],
    vel: 0,
    held: false,
    touched: false,
    to: null as [number, number] | null,
  }).current;
  const held = useRef<Kept | null>(null),
    dress = useRef(async () => {});
  if (now.id !== id && !(keepTurn && turn.touched))
    Object.assign(turn, { yaw: viewOf(id)[0], pitch: viewOf(id)[1], vel: 0, touched: false, to: null });
  Object.assign(now, {
    id,
    who,
    look,
    dark: theme.dark,
    page: theme.bg,
    speed,
    onPace,
    onTurn,
    side: mirror ? -1 : 1,
    dirty: true,
  });

  useEffect(() => {
    const from = Date.now(),
      context = canvas.current?.getContext("webgpu"),
      failed = (e: unknown) => {
        console.error("3D athlete:", e);
        if (on) setState("failed");
      };
    let on = true,
      turnOf = 0,
      looks = false;
    if (!context) return failed(new Error("Nothing to draw on"));
    // As this page wants him. Until he is, nothing is drawn.
    dress.current = async () => {
      const mine = ++turnOf,
        k = held.current,
        still = () => on && mine === turnOf && inFront(me);
      if (!k || !inFront(me)) return;
      k.s.dark(now.dark);
      await k.s.wear(now.who);
      if (now.look !== "muscles" && still()) await k.s.clothes();
      if (!still()) return;
      k.s.glow(now.look === "glow" ? LIGHT : null, now.dark ? now.page : null);
      looks = now.dirty = true;
    };
    const me: Guest = {
      context,
      who: now.who,
      front: (k) => {
        held.current = k;
        looks = false;
        dress.current().catch(failed);
      },
    };
    let last = 0,
      t = 0,
      was = "",
      shown = false,
      frames = 0,
      spent = 0;
    const loop = (time: number) => {
      if (!on) return;
      requestAnimationFrame(loop);
      const k = held.current;
      if (!k || !looks || !inFront(me) || time - last < k.gap) return;
      const dt = Math.min(0.1, (time - last) / 1000),
        cv = context.canvas as any;
      last = time;
      if (was !== now.id) [was, t] = [now.id, (MOVES[now.id].at ?? 0.5) * roundOf(MOVES[now.id])];
      t += dt * now.speed;
      if (!turn.held && Math.abs(turn.vel) > 0.0004) {
        turn.yaw += turn.vel;
        turn.vel *= 0.93;
        now.dirty = true;
      }
      if (turn.to) {
        const [yaw, pitch] = turn.to,
          k = 1 - Math.pow(0.88, dt * 60);
        turn.yaw += (yaw - turn.yaw) * k;
        turn.pitch += (pitch - turn.pitch) * k;
        if (Math.abs(yaw - turn.yaw) + Math.abs(pitch - turn.pitch) < 0.002) turn.to = null;
        now.dirty = true;
      }
      if (!now.speed && !now.dirty) return;
      now.dirty = false;
      // Two pixels to a point are sharp enough, also on a phone that has three.
      const dots = Math.min(k.sharp, PixelRatio.get()),
        w = Math.round(cv.clientWidth * dots),
        h = Math.round(cv.clientHeight * dots);
      if (!w || !h) return;
      k.s.at(now.id, (t / roundOf(MOVES[now.id])) % 1, now.look === "muscles");
      k.s.draw(cameraFor(now.id, turn.yaw, turn.pitch), w, h);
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
      if (frames / spent < (k.gap ? 24 : ENOUGH)) k.lighter(now.look === "glow");
      frames = spent = 0;
    };
    enter(me).catch(failed);
    requestAnimationFrame(loop);
    return () => {
      on = false;
      held.current = null;
      leave(me);
    };
  }, []);

  useEffect(() => {
    dress.current().catch((e) => console.error("3D athlete:", e));
  }, [who, look, theme]);
  useEffect(() => {
    if (!view) return;
    const full = 2 * Math.PI;
    Object.assign(turn, { to: [view[0] + Math.round((turn.yaw - view[0]) / full) * full, view[1]], vel: 0 });
  }, [view]);
  // Back from another app: the picture may be gone.
  useEffect(() => {
    const sub = AppState.addEventListener("change", () => {
      now.dirty = true;
    });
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
  const picture = state === "ready" ? null : still(id, who),
    place = PLACES[who][id] as number[] | undefined;
  const k = box && place ? pixels(cameraFor(id, ...viewOf(id)), box.w, box.h, PLACES[who].scale) : 0;
  const spot =
    box && place
      ? { left: box.w / 2 + place[0] * k, top: box.h / 2 + place[1] * k, width: place[2] * k, height: place[3] * k }
      : null;
  return (
    <Sideways
      style={[
        style,
        look === "glow" && !theme.dark && { backgroundColor: "#040506" },
        mirror && { transform: [{ scaleX: -1 }] },
      ]}
      onLayout={(e) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
      accessible
      accessibilityRole="image"
      accessibilityLabel={`3D ${who} doing the exercise. Drag to turn.`}
      onHold={hold}
      onDrag={(_, dx, dy) => move(dx, dy)}
      onGone={() => {
        turn.held = false;
      }}
    >
      <Canvas ref={canvas} style={StyleSheet.absoluteFill} />
      {state !== "ready" && (
        <View style={[StyleSheet.absoluteFill, styles.wait]} pointerEvents="none">
          {picture ? (
            <Image
              source={picture}
              style={[spot ? { position: "absolute", ...spot } : styles.still, state === "loading" && styles.faint]}
              resizeMode={spot ? "stretch" : "contain"}
              accessible={false}
            />
          ) : null}
          {state === "loading" && <ActivityIndicator color={theme.accent} size="large" />}
        </View>
      )}
      {state === "failed" && (
        <Text style={[styles.failed, { color: theme.err }, mirror && { transform: [{ scaleX: -1 }] }]}>
          The 3D athlete can't be shown on this phone.
        </Text>
      )}
    </Sideways>
  );
}

const styles = StyleSheet.create({
  wait: { alignItems: "center", justifyContent: "center", gap: 24 },
  still: { width: "80%", height: "88%" },
  faint: { opacity: 0.55 },
  failed: { position: "absolute", left: 16, bottom: 0, fontSize: 13 },
});
