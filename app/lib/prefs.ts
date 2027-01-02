// Small things kept on this phone: how the library is laid out, the follow-along's switches and where you are in it.
import { File, Paths } from "expo-file-system";
import type { BarTabs, FollowData, Look } from "../../src/watts/phone/apptypes";
import type { State } from "./follow";

export type View = "list" | "grid" | "dense";
interface Prefs {
  view: View;
  follow: { awake: boolean; sound: boolean };
  /** The pages with a tab at the bottom (lib/tabs.ts). */
  tabs: BarTabs;
  /** How the moving athlete looks (lib/look.ts). */
  look: Look;
  /** Apple Health is connected on this phone. */
  health: { on: boolean };
  /** The session under way, and when it was last seen running. */
  under: { d: FollowData; save: string; st: State; seen: number };
}
const file = (name: keyof Prefs) => new File(Paths.document, name + ".json");
export function pref<K extends keyof Prefs>(name: K): Prefs[K] | null {
  try {
    const f = file(name);
    return f.exists ? JSON.parse(f.textSync()) : null;
  } catch {
    return null;
  }
}
export function setPref<K extends keyof Prefs>(name: K, what: Prefs[K] | null) {
  try {
    if (what) file(name).write(JSON.stringify(what));
    else if (file(name).exists) file(name).delete();
  } catch {} // no room: it's only for next time
}
