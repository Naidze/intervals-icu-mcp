// Nights out of what Apple Health has: how long you slept, your HRV while asleep, your resting heart rate. No React and
// nothing of the phone in here, so test-app.mjs can try it.

/** [which app or watch saved it, from, to (ms), value]. */
export type Sample = [source: string, from: number, to: number, value: number];
export interface Raw {
  sleep: Sample[];
  hrv: Sample[];
  resting: Sample[];
}
export interface Night {
  s?: number;
  h?: number;
  r?: number;
}
export const DAYS = 28;
const HOUR = 36e5,
  DAY = 24 * HOUR;
// Apple's numbers for asleep: not said how, core, deep, REM. The others are lying in bed (0) and awake (2).
const ASLEEP = new Set([1, 3, 4, 5]);
/** Awake this long or longer: another sleep, such as a nap. */
const APART = 2 * HOUR;
/** Shorter than this isn't a night. */
const SHORT = 2 * HOUR;

/** A day on this phone, "2026-12-28". */
const dayOf = (ms: number) => {
  const d = new Date(ms);
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, "0")).join("-");
};
/** All of Apple's own watches and phones count as one; other apps each for themselves. */
const maker = (source: string) => (source.startsWith("com.apple.health") ? "apple" : source);

/** One night can be saved by several apps, and adding them up would count it twice: only the one with the most days
 *  this week, or in all, is used. */
function oneMaker(all: Sample[], now: number): Sample[] {
  const days = new Map<string, [Set<string>, Set<string>]>();
  for (const [source, , to] of all) {
    const of = days.get(maker(source)) || [new Set(), new Set()];
    if (to > now - 7 * DAY) of[0].add(dayOf(to));
    of[1].add(dayOf(to));
    days.set(maker(source), of);
  }
  const best = [...days].sort(([, a], [, b]) => b[0].size - a[0].size || b[1].size - a[1].size)[0]?.[0];
  return all.filter(([source]) => maker(source) === best);
}

/** The times asleep, without overlaps. */
function asleep(sleep: Sample[]) {
  const out: [number, number][] = [];
  for (const [, from, to] of sleep.filter((x) => ASLEEP.has(x[3]) && x[2] > x[1]).sort((a, b) => a[1] - b[1])) {
    const last = out.at(-1);
    if (last && from <= last[1]) last[1] = Math.max(last[1], to);
    else out.push([from, to]);
  }
  return out;
}

const mean = (l: number[]) => l.reduce((a, b) => a + b, 0) / l.length;
export function nightsOf(raw: Raw, now: number): Record<string, Night> {
  const out: Record<string, Night> = {},
    at = (day: string) => (out[day] ||= {});
  // A day's night is its longest sleep, by the day it ended on; what ends after 6 pm belongs to the next.
  const sleeps: { from: number; to: number; ms: number }[] = [];
  for (const [from, to] of asleep(oneMaker(raw.sleep, now))) {
    const last = sleeps.at(-1);
    if (last && from - last.to < APART) ((last.to = to), (last.ms += to - from));
    else sleeps.push({ from, to, ms: to - from });
  }
  const main = new Map<string, (typeof sleeps)[number]>();
  for (const x of sleeps) {
    const day = dayOf(x.to + 6 * HOUR);
    if (x.ms >= SHORT && x.ms > (main.get(day)?.ms || 0)) main.set(day, x);
  }
  const hrv = oneMaker(raw.hrv, now);
  for (const [day, x] of main) {
    at(day).s = Math.round(x.ms / 1000);
    // HRV during the day says more about what you were doing than about how you recovered.
    const mine = hrv.filter(([, from]) => from >= x.from && from <= x.to).map((y) => y[3]);
    if (mine.length) at(day).h = Math.round(mean(mine) * 10) / 10;
  }
  // It's worked out again through the day: the last one counts.
  for (const [, from, , value] of [...oneMaker(raw.resting, now)].sort((a, b) => a[2] - b[2]))
    at(dayOf(from)).r = Math.round(value);
  const first = dayOf(now - DAYS * DAY);
  return Object.fromEntries(
    Object.entries(out)
      .filter(([d]) => d >= first)
      .sort(([a], [b]) => (a < b ? -1 : 1)),
  );
}
