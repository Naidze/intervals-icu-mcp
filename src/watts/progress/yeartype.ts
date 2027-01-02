// The rider type at the end of "Your 2026" (year.tsx): "The Early Commuter", "The Weekend Climber", "The Long Run Lover".
//
// Each type looks at one habit and says how far past the bar for it this rider is (1 = just over). The one furthest past
// its bar wins, so it's what sets them apart, not what they did most. Nobody is left without one: under 20 sessions is
// The Fresh Start, and someone past no bar is named after their sport. When they train goes in front where it stands out
// and the name stays short. Riders without power, and runners, are judged on heart rate zones.

import { isCommute, isRun } from "../plan/adapt.js";
import { isLift, isRide, sessionsIn, startHour, type YearStats } from "./yearstats.js";

export interface YearType {
  id: string;
  name: string;
  line: string;
  /** What it was worked out from: [label, value], at most three. */
  facts: [string, string][];
  /** The sign in the middle (GLYPHS in yearstory.ts). */
  glyph: string;
}

interface Found {
  id: string;
  /** The words after "The"; one word can take a time of day in front. */
  noun: string;
  /** In front of a one-word noun when no time of day stands out. */
  plain?: string;
  line: string;
  facts: [string, string][];
  glyph: string;
  past: number;
}

const FRESH = 20;
const pct = (v: number) => `${Math.round(v * 100)}%`;
const n0 = (v: number) => Math.round(v).toLocaleString("en-GB");
const total = (l: any[], k: (a: any) => number) => l.reduce((t, a) => t + (k(a) || 0), 0);

// Seconds in each zone over many sessions, as shares. Power has seven zones with sweet spot (SS) counted beside them.
function powerShares(rides: any[]) {
  const z = new Array(8).fill(0);
  let ss = 0;
  for (const a of rides)
    if (a.device_watts !== false && Array.isArray(a.icu_zone_times))
      for (const x of a.icu_zone_times) {
        const n = /^Z(\d+)$/.exec(x?.id || "");
        if (n) z[Math.min(7, Number(n[1]))] += Number(x.secs) || 0;
        else if (x?.id === "SS") ss += Number(x.secs) || 0;
      }
  const all = total(z, (v) => v);
  return all < 20 * 3600 ? null : { z: z.map((v) => v / all), ss: ss / all };
}
// Easy and hard shares of the heart rate time, whichever set of zones the rider uses (3, 5 or 7).
function heartShares(acts: any[]) {
  let easy = 0,
    hard = 0,
    all = 0;
  for (const a of acts) {
    const h: number[] = Array.isArray(a.icu_hr_zone_times) ? a.icu_hr_zone_times.map((v: any) => Number(v) || 0) : [];
    if (h.length < 3) continue;
    h.forEach((v, i) => {
      all += v;
      if (h.length === 3 ? i === 0 : i < 2) easy += v;
      if (h.length === 3 ? i === 2 : i > 2) hard += v;
    });
  }
  return all < 15 * 3600 ? null : { easy: easy / all, hard: hard / all };
}

export function yearType(list: any, y: YearStats, today: string, watts = true): YearType {
  const acts = sessionsIn(list, `${y.year}-01-01`, today < `${y.year}-12-31` ? today : `${y.year}-12-31`);
  const rides = acts.filter(isRide),
    runs = acts.filter(isRun),
    lifts = acts.filter(isLift);
  const hours = (l: any[]) => total(l, (a) => a.h),
    all = hours(acts);
  const rh = hours(rides),
    nh = hours(runs),
    main = rh + nh < all * 0.25 ? "other" : rh >= nh ? "ride" : "run";
  const count = (l: any[], f: (a: any) => boolean) => l.filter(f).length;
  const found: Found[] = [];
  const add = (past: number, f: Omit<Found, "past">) => past >= 1 && found.push({ ...f, past: Math.min(past, 2.5) });

  if (acts.length < FRESH)
    return {
      id: "fresh",
      name: "The Fresh Start",
      line: "Every habit begins with a handful of sessions, and yours are in the bank.",
      facts: [
        ["Sessions", String(acts.length)],
        ["Favourite day", y.topDay],
      ],
      glyph: "sprout",
    };

  if (main === "ride") {
    const n = rides.length,
      out = rides.filter((a) => !a.trainer && a.type !== "VirtualRide");
    if (y.commutes >= 20)
      add(y.commutes / n / 0.3, {
        id: "commuter",
        noun: "Commuter",
        plain: "Everyday",
        line: "While others sat in traffic, you were already training.",
        facts: [
          ["Rides to work and back", n0(y.commutes)],
          ["Of all your rides", pct(y.commutes / n)],
        ],
        glyph: "bag",
      });
    const outKm = total(out, (a) => a.dist),
      up = total(out, (a) => Number(a.total_elevation_gain));
    if (up >= 5000 && outKm)
      add(up / outKm / 12, {
        id: "climber",
        noun: "Climber",
        plain: "Tireless",
        line: "Flat roads are what you ride to get to the hills.",
        facts: [
          ["Climbed", `${n0(up)} m`],
          ["For every 10 km", `${n0((up / outKm) * 10)} m up`],
        ],
        glyph: "peak",
      });
    const long = count(rides, (a) => a.h >= 3);
    if (long >= 6)
      add(long / n / 0.12, {
        id: "long",
        noun: "Long Hauler",
        line: "You're only just warm when others are putting the kettle on.",
        facts: [
          ["Rides over 3 hours", n0(long)],
          ["Longest", `${n0(y.longRide!.km)} km`],
        ],
        glyph: "road",
      });
    const inside = n - out.length;
    if (inside >= 20)
      add(inside / n / 0.5, {
        id: "indoor",
        noun: "Trainer Hero",
        line: "Rain, wind, dark: none of it reached you.",
        facts: [
          ["Indoor rides", n0(inside)],
          ["Of all your rides", pct(inside / n)],
        ],
        glyph: "home",
      });
    const p = watts ? powerShares(rides) : null;
    if (p) {
      add(p.ss / 0.15, {
        id: "sweetspot",
        noun: "Sweet Spot Specialist",
        line: "Hard enough to count, easy enough to come back for more.",
        facts: [["Time in sweet spot", pct(p.ss)]],
        glyph: "target",
      });
      add(p.z[4] / 0.15, {
        id: "threshold",
        noun: "Threshold Machine",
        line: "Right on the edge is where you feel at home.",
        facts: [["Time at threshold", pct(p.z[4])]],
        glyph: "gauge",
      });
      add((p.z[6] + p.z[7]) / 0.06, {
        id: "attacker",
        noun: "Attacker",
        plain: "Fearless",
        line: "Every ride has a moment you can't leave alone.",
        facts: [["Time in zones 6 and 7", pct(p.z[6] + p.z[7])]],
        glyph: "bolt",
      });
      add(p.z[2] / 0.5, {
        id: "engine",
        noun: "Endurance Engine",
        line: "Steady hours, one after another. That's how big engines get built.",
        facts: [["Time in zone 2", pct(p.z[2])]],
        glyph: "pulse",
      });
    }
  }
  if (main === "run") {
    const n = runs.length,
      long = count(runs, (a) => a.h >= 1.5),
      inside = count(runs, (a) => a.trainer || a.type === "VirtualRun");
    const out = runs.filter((a) => !a.trainer && a.type !== "VirtualRun"),
      outKm = total(out, (a) => a.dist),
      up = total(out, (a) => Number(a.total_elevation_gain));
    if (up >= 2000 && outKm)
      add(up / outKm / 15, {
        id: "hills",
        noun: "Hill Runner",
        line: "If there's a way over the top, you take it.",
        facts: [
          ["Climbed", `${n0(up)} m`],
          ["For every 10 km", `${n0((up / outKm) * 10)} m up`],
        ],
        glyph: "peak",
      });
    if (long >= 6)
      add(long / n / 0.15, {
        id: "longrun",
        noun: "Long Run Lover",
        line: "The best part starts when the first hour is done.",
        facts: [
          ["Runs over 90 minutes", n0(long)],
          ["Longest", `${y.longRun!.km.toFixed(1)} km`],
        ],
        glyph: "road",
      });
    if (inside >= 20)
      add(inside / n / 0.5, {
        id: "treadmill",
        noun: "Treadmill Hero",
        line: "Rain, wind, dark: none of it reached you.",
        facts: [
          ["Treadmill runs", n0(inside)],
          ["Of all your runs", pct(inside / n)],
        ],
        glyph: "home",
      });
  }
  // By heart rate: runners, and riders with no power to go by.
  const h =
    main === "run" ? heartShares(runs) : main === "ride" && !(watts && powerShares(rides)) ? heartShares(rides) : null;
  if (h) {
    const it = main === "run" ? "runs" : "rides";
    add(h.easy / 0.78, {
      id: "easy",
      noun: main === "run" ? "Easy Miler" : "Endurance Engine",
      line: `You keep your easy ${it} easy, and that's the hardest skill there is.`,
      facts: [["Time at an easy heart rate", pct(h.easy)]],
      glyph: "pulse",
    });
    add(h.hard / 0.3, {
      id: "hard",
      noun: main === "run" ? "Tempo Chaser" : "Full Gas Rider",
      line: "You came to work hard, and your heart rate says you did.",
      facts: [["Time at a hard heart rate", pct(h.hard)]],
      glyph: "bolt",
    });
  }
  if (all) {
    add(Math.min(rh, nh) / all / 0.25, {
      id: "double",
      noun: "Double Act",
      line: "Why choose between the bike and the running shoes?",
      facts: [
        ["Cycling", `${n0(rh)} h`],
        ["Running", `${n0(nh)} h`],
      ],
      glyph: "rings",
    });
    add(hours(lifts) / all / 0.4, {
      id: "strength",
      noun: "Iron Regular",
      line: "The weights know you by name.",
      facts: [
        ["Strength sessions", n0(lifts.length)],
        ["Of all your hours", pct(hours(lifts) / all)],
      ],
      glyph: "bell",
    });
    const wide = y.sports.filter(([, v]) => v / all >= 0.05).length;
    if (wide >= 4)
      add(wide / 3.5, {
        id: "allround",
        noun: "All-Rounder",
        plain: "Restless",
        line: "One sport was never going to be enough.",
        facts: [
          ["Sports you kept up", String(wide)],
          ["Most hours in", y.sports[0][0]],
        ],
        glyph: "star",
      });
  }
  if (y.steady && y.steady.days >= 3)
    add(y.steady.weeks / 45, {
      id: "metronome",
      noun: "Metronome",
      plain: "Reliable",
      line: "Week in, week out. That's the part most people find hardest.",
      facts: [
        ["Weeks in a row", String(y.steady.weeks)],
        ["Days in each, at least", String(y.steady.days)],
      ],
      glyph: "metro",
    });

  const own: Record<string, Omit<Found, "past">> = {
    ride: {
      id: "ride",
      noun: "Rider",
      plain: "Steady",
      line: "A bit of everything, and always back on the bike.",
      facts: [
        ["Rides", n0(rides.length)],
        ["On the bike", `${n0(rh)} h`],
      ],
      glyph: "wheel",
    },
    run: {
      id: "run",
      noun: "Runner",
      plain: "Steady",
      line: "A bit of everything, and always back in your running shoes.",
      facts: [
        ["Runs", n0(runs.length)],
        ["On your feet", `${n0(nh)} h`],
      ],
      glyph: "run",
    },
    other: {
      id: "other",
      noun: "Athlete",
      plain: "Steady",
      line: "You found your own way to keep moving, and kept at it.",
      facts: [
        ["Sessions", n0(acts.length)],
        ["Most hours in", y.sports[0][0]],
      ],
      glyph: "star",
    },
  };
  const best = found.reduce((m: Omit<Found, "past"> & { past: number }, f) => (f.past > m.past ? f : m), {
    ...own[main],
    past: 0,
  });

  // When they train: before 9 in the morning, from 6 in the evening, or at the weekend. A commuter's ways home are
  // all in the evening, so only their mornings count.
  const commuter = best.id === "commuter",
    begun = (commuter ? rides.filter(isCommute) : acts).map(startHour).filter((v): v is number => v != null);
  const share = (f: (v: number) => boolean) => (begun.length >= FRESH ? begun.filter(f).length / begun.length : 0);
  const early = share((v) => v >= 3 && v < 9),
    late = share((v) => v >= 18),
    ends = total(acts, (a) => ([0, 6].includes(new Date(a.day + "T12:00:00Z").getUTCDay()) ? a.h : 0)) / all;
  const whens: [string, number, [string, string]][] = [
    ["Early", early / 0.4, [commuter ? "Commutes begun before 9:00" : "Begun before 9:00", pct(early)]],
  ];
  if (!commuter)
    whens.push(
      ["Evening", late / 0.5, ["Begun after 18:00", pct(late)]],
      ["Weekend", ends / 0.6, ["Hours at the weekend", pct(ends)]],
    );
  const when = whens.filter((w) => w[1] >= 1).sort((a, b) => b[1] - a[1])[0];
  const front = best.plain ? (when ? when[0] : best.plain) : "";
  const facts = [...best.facts, ...(when ? [when[2]] : [["Favourite day", y.topDay] as [string, string]])];
  return {
    id: best.id,
    name: `The ${front ? front + " " : ""}${best.noun}`,
    line: best.line,
    facts: facts.slice(0, 3),
    glyph: best.glyph,
  };
}
