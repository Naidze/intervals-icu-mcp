// Today as it last was, so the app opens with something and shows it without a connection.
import { File, Paths } from "expo-file-system";
import type { TodayData } from "../../src/watts/apptypes";

const file = () => new File(Paths.cache, "today.json");
export function keep(day: TodayData) {
  try {
    file().write(JSON.stringify(day));
  } catch {} // no room: it's only a copy
}
export function kept(): TodayData | null {
  try {
    const f = file();
    const day: TodayData | null = f.exists ? JSON.parse(f.textSync()) : null, d = new Date();
    // Yesterday's workout would only mislead.
    const today = [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, "0")).join("-");
    return day?.date === today ? day : null;
  } catch {
    return null;
  }
}
export function forget() {
  try {
    file().delete();
  } catch {}
}
