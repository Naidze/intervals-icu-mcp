// One athlete for the whole app. Getting him ready takes a phone seconds (files, skin, the graphics chip's programs), so he
// stays for a while when a page closes, and the next page's canvas gets him as he is. Only the page in front draws.
import { Platform } from "react-native";
import type { RNCanvasContext } from "react-native-webgpu";
import { jointsAt } from "../../src/watts/figure/body";
import { MOVES } from "../../src/watts/figure/poses";
import { filesFor } from "./files";
import { studio } from "./gpu";

export interface Guest {
  context: RNCanvasContext;
  who: "man" | "woman";
  /** In front (again): others may have changed how he looks. */
  front: (kept: Kept) => void;
}
export interface Kept {
  s: any;
  /** Pixels to a point, and how long to wait between two pictures (ms). */
  sharp: number;
  gap: number;
  /** The phone can't keep up: leaves something more out. */
  lighter: (glow: boolean) => void;
}

/** Android phones start lighter: without the darker folds, a bit less sharp, a smaller shadow. Many have a slow graphics chip. */
export const LIGHT_START = Platform.OS === "android";
/** How many things this phone had to leave out so far: a new athlete starts that way. */
const left = { real: 0, glow: 0 };
const STAYS = 60_000;

const guests: Guest[] = [],
  set = new Set<RNCanvasContext>();
let kept: Promise<Kept> | null = null,
  close = () => {},
  timer: ReturnType<typeof setTimeout> | undefined,
  how: GPUCanvasConfiguration | null = null;
const top = () => guests.at(-1);
export const inFront = (g: Guest) => top() === g;

// What the drawing code takes for its canvas: the one in front, which gets the size that was asked for last.
const size = { width: 1, height: 1 };
const context = {
  configure(o: GPUCanvasConfiguration) {
    how = o;
    set.clear();
  },
  unconfigure() {},
  getCurrentTexture() {
    const c = top()!.context;
    if (!set.has(c)) {
      c.configure(how as any);
      set.add(c);
    }
    Object.assign(c.canvas, { width: size.width, height: size.height });
    return c.getCurrentTexture();
  },
};
const canvas = Object.assign(size, {
  style: {},
  addEventListener() {},
  removeEventListener() {},
  getContext: () => context,
});

async function make(who: Guest["who"]): Promise<Kept> {
  const adapter = await navigator.gpu.requestAdapter({ powerPreference: "high-performance" });
  if (!adapter) throw new Error("This phone has no WebGPU");
  const device = await adapter.requestDevice(),
    mine = kept;
  // Gone (the phone took it back): the next page starts anew.
  device.lost?.then(() => {
    if (kept === mine) kept = null;
  });
  const s = await studio(canvas as any, who, {
    files: filesFor(device),
    file: (name: string) => name,
    jointsAt,
    moves: MOVES,
    context,
    device,
    ...(LIGHT_START && { shadow: 1024 }),
  });
  close = () => {
    kept = null;
    s.renderer.dispose();
    device.destroy();
  };
  const k: Kept = { s, sharp: LIGHT_START ? 1.5 : 2, gap: 0, lighter: () => {} };
  if (LIGHT_START) s.plain();
  // What a phone that can't keep up leaves out, one after the other. The Glow look has no folds or shadows: it's only drawn less sharp.
  const less = (to: number) => () => {
    k.sharp = Math.min(k.sharp, to);
  };
  // 30 pictures a second at an even pace look better than a jumpy 40, and the rest of the app stays quick.
  const calm = () => {
    k.gap = 28;
  };
  const steps = LIGHT_START
    ? { real: [s.simple, less(1.25), less(1), calm, less(0.75)], glow: [less(1.25), less(1), calm, less(0.75)] }
    : { real: [s.plain, s.simple], glow: [less(1.5), less(1)] };
  const did = { real: 0, glow: 0 };
  k.lighter = (glow) => {
    const n = glow ? "glow" : "real";
    steps[n][did[n]++]?.();
    left[n] = Math.max(left[n], Math.min(did[n], steps[n].length));
  };
  if (LIGHT_START) for (const n of ["real", "glow"] as const) while (did[n] < left[n]) k.lighter(n === "glow");
  return k;
}

/** This page shows the athlete from now on. Its `front` is called once he's there, and whenever it's in front again. */
export async function enter(g: Guest) {
  clearTimeout(timer);
  guests.push(g);
  kept ||= make(g.who);
  const mine = kept;
  try {
    const k = await mine;
    if (inFront(g)) g.front(k);
  } catch (e) {
    if (kept === mine) kept = null;
    throw e;
  }
}
export function leave(g: Guest) {
  const was = inFront(g);
  if (!guests.includes(g)) return;
  guests.splice(guests.indexOf(g), 1);
  set.delete(g.context);
  const next = top(),
    now = kept;
  if (next) {
    if (was)
      now?.then(
        (k) => {
          if (inFront(next)) next.front(k);
        },
        () => {},
      );
  } else
    timer = setTimeout(
      () =>
        now?.then(
          () => {
            if (!top() && kept === now) close();
          },
          () => {},
        ),
      STAYS,
    );
}
