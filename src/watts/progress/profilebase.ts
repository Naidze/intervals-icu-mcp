// What the two sides of the athlete profile share: cycling (profile.ts) and running (runprofile.ts).

import type { Day } from "../../types.js";

export const PROFILE_DAYS = 182; // bests of the last half year
export const RECENT_DAYS = 42;
export const MIN_TESTED = 3; // abilities with a real effort, before anything is called weak or strong

/** What both sports' profiles have in common. */
export interface AbilityBase {
  id: string;
  sport?: "run";
  name: string;
  span: string;
  about: string; // inside a sentence: "your weak spot, ..."
  use: string; // what it's for on the road
  test: string; // how to get a real number for it
  cat: string; // the library's workouts that train it
}
export type Tone = "strong" | "even" | "weak" | "untested";
export interface PointBase {
  label: string;
  day: Day;
  tested: boolean;
  rel: number; // 1 = the athlete's own middle
}
export interface ProfileBase<A = AbilityBase & { rel: number | null; tone: Tone }, P = PointBase> {
  edge: number; // this far from the middle counts as strong or weak
  count: number; // rides or runs read
  points: P[];
  abilities: A[];
  ready: boolean; // enough all-out efforts to compare
  weak: A | null; // the weakest one, when it stands out
  strong: A | null;
}
export const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
export const median = (v: number[]) => {
  const s = [...v].sort((a, b) => a - b),
    m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** The ability that stands out most in this direction. */
export const pick = <A extends { rel: number | null; tone: Tone }>(list: A[], tone: "weak" | "strong"): A | null =>
  list.filter((a) => a.tone === tone).sort((a, b) => (tone === "weak" ? a.rel! - b.rel! : b.rel! - a.rel!))[0] || null;
