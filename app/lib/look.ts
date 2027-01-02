// How the moving athlete looks, dressed, plain grey or as a figure of light: the rider's own pick, the same as on the
// website (Settings, 3D athlete). Kept on the phone too, so he's there as he was at once.
import { useSyncExternalStore } from "react";
import type { Look } from "../../src/watts/phone/apptypes";
import { pref, setPref } from "./prefs";

export const LOOKS: readonly (readonly [Look, string])[] = [
  ["athlete", "Athlete"],
  ["muscles", "Muscles"],
  ["glow", "Glow"],
];
const known = (v: unknown): v is Look => LOOKS.some(([id]) => id === v);

let now: Look = "athlete";
const told = new Set<() => void>(),
  kept = pref("look");
if (known(kept)) now = kept;
/** null: back to the one everyone starts with. keep: for the next time the app opens too. */
export function setLook(to: Look | null, keep = true) {
  const next = known(to) ? to : "athlete";
  if (next === now) return;
  now = next;
  if (keep) setPref("look", to && next);
  told.forEach((f) => f());
}
export const useLook = () =>
  useSyncExternalStore(
    (f) => (told.add(f), () => void told.delete(f)),
    () => now,
    () => now,
  );
