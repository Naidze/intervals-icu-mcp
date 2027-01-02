// Today, the plan and the coach chat as they last were, so the app opens with something and shows it without a connection.
import { File, Paths } from "expo-file-system";
import type { ChatData, PlanData, TodayData } from "../../src/watts/phone/apptypes";

interface Kept {
  today: TodayData;
  plan: PlanData;
  coach: ChatData;
}
const NAMES = ["today", "plan", "coach"] as const;
const file = (name: keyof Kept) => new File(Paths.cache, name + ".json");
export function keep<K extends keyof Kept>(name: K, what: Kept[K]) {
  try {
    file(name).write(JSON.stringify(what));
  } catch {} // no room: it's only a copy
}
export function kept<K extends keyof Kept>(name: K): Kept[K] | null {
  try {
    const f = file(name);
    const was: Kept[K] | null = f.exists ? JSON.parse(f.textSync()) : null,
      d = new Date();
    // Yesterday's workout would only mislead.
    const today = [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, "0")).join("-");
    return was?.date === today ? was : null;
  } catch {
    return null;
  }
}
export function forget() {
  for (const name of NAMES)
    try {
      file(name).delete();
    } catch {}
}
