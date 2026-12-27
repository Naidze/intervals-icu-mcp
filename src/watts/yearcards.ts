// What each card of "Your 2026" says (year.tsx): one idea a card, in the order they're told. yearstory.ts draws them.

import type { DayGraph, Totals, YearStats } from "./yearstats.js";
import type { YearType } from "./yeartype.js";

export interface YearCard {
  id: "weeks" | "distance" | "days" | "clock" | "steady" | "best" | "fitness" | "before" | "type" | "summary";
  /** Its colours (LOOK in yearstory.ts). */
  look: "night" | "blue" | "yellow" | "violet" | "teal" | "orange" | "plum" | "green";
  kicker: string;
  /** A number counts up from 0 as the card opens; words fade in. */
  big: number | string;
  /** In front of the number. */
  plus?: boolean;
  /** Follows the big number. */
  unit: string;
  head: string;
  /** At most two lines (three on the rider type). */
  rows: [string, string][];
  /** A line under the picture on how to read it. */
  note?: string;
  /** What its picture is drawn from; its shape depends on the card. */
  data: any;
}

const num = (v: number) => Math.round(v).toLocaleString("en-GB");
const one = (v: number) => Math.round(v * 10) / 10;
const dm = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" });
const month = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { month: "long", timeZone: "UTC" });
const hm = (s: number) => {
  const m = Math.round(s / 60);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}`;
};
const times = (v: number) => (v >= 10 ? String(Math.round(v)) : v.toFixed(1).replace(/\.0$/, ""));
const many = (n: number, one: string, more = one + "s") => `${num(n)} ${n === 1 ? one : more}`;

// The Tour de France is about 3,400 km, Paris-Roubaix about 260 km, a marathon 42.2 km.
function like(y: YearStats): string {
  if (y.runKm > y.rideKm) return `That's ${times(y.km / 42.2)} marathons.`;
  const tours = y.km / 3400;
  return tours >= 1 ? `The length of ${times(tours)} ${times(tours) === "1" ? "Tour" : "Tours"} de France.` : y.km < 260 ? `That's ${Math.round((y.km / 260) * 100)}% of a Paris-Roubaix.` : `Like riding Paris-Roubaix ${times(y.km / 260)} times.`;
}

const MEASURES: { k: keyof Totals; name: string; unit: string; tail: string; min: number }[] = [
  { k: "hours", name: "Hours", unit: "h", tail: "hours", min: 1 },
  { k: "km", name: "Distance", unit: "km", tail: "km", min: 50 },
  { k: "days", name: "Days with training", unit: "", tail: "training days", min: 1 },
  { k: "climb", name: "Climbed", unit: "m", tail: "m climbed", min: 500 },
];
function beforeCard(y: YearStats): YearCard | null {
  const was = y.before;
  if (!was) return null;
  const on = MEASURES.filter((m) => Math.max(y[m.k], was[m.k]) >= m.min);
  // What grew the most gives the headline. When nothing did, the two years just stand side by side.
  const up = on.filter((m) => Math.round(y[m.k] - was[m.k]) >= 1 && was[m.k] > 0).sort((a, b) => y[b.k] / was[b.k] - y[a.k] / was[a.k])[0];
  const same = y.soFar ? " on the same day" : "";
  return {
    id: "before", look: "plum", kicker: `You against ${y.year - 1}`,
    big: up ? Math.round(y[up.k] - was[up.k]) : Math.round(y.hours), plus: !!up, unit: up ? up.tail : "hours",
    head: up ? `more than you had${same || " by the end"} in ${y.year - 1}.` : `after ${num(was.hours)}${same} in ${y.year - 1}. Every year has its own story.`,
    rows: [], data: { years: [y.year, y.year - 1], bars: on.map((m) => [m.name, Math.round(y[m.k]), Math.round(was[m.k]), m.unit]) },
  };
}

function fitnessCard(y: YearStats): YearCard | null {
  if (y.fit.length < 8) return null;
  const a = y.fit[0], z = y.fit[y.fit.length - 1], peak = y.fit.reduce((m, f) => (f.ctl > m.ctl ? f : m));
  const gain = Math.round(z.ctl) - Math.round(a.ctl), from = month(a.start), to = month(z.start);
  return {
    id: "fitness", look: "orange", kicker: "Your fitness",
    ...(gain >= 3 && from !== to
      ? { big: gain, plus: true, unit: "fitness", head: `From ${Math.round(a.ctl)} in ${from} to ${Math.round(z.ctl)} in ${to}.` }
      : { big: Math.round(peak.ctl), unit: "fitness", head: `At your best, in the week of ${dm(peak.start)}.` }),
    rows: y.ftp && y.ftp.last > y.ftp.first ? [["FTP", `${num(y.ftp.first)} → ${num(y.ftp.last)} W`]] : [],
    note: "Fitness is the training you've built up over about six weeks.",
    data: { v: y.fit.map((f) => f.ctl), from: from.slice(0, 3), to: to.slice(0, 3) },
  };
}

/** graph: the best day's power or heart rate, when there is one. */
export function yearCards(y: YearStats, type: YearType, graph: DayGraph | null = null): YearCard[] {
  const out: YearCard[] = [], so = y.soFar ? " so far" : "";
  const weeks = y.weeks.map((w) => [w.ride, w.run, w.other].map(one));
  const legend = ["Rides", "Runs", "Everything else"].filter((_, i) => weeks.some((w) => w[i]));
  out.push({
    id: "weeks", look: "night", kicker: `Your ${y.year}${so}`, big: Math.max(1, Math.round(y.hours)), unit: Math.round(y.hours) > 1 ? "hours" : "hour",
    head: `of training, in ${many(y.sessions, "session")}. Your biggest week had ${times(y.bigWeek.hours)} hours.`, rows: [], note: "Each bar is one of your weeks.", data: { weeks, legend },
  });
  if (y.km >= 50) {
    const rows: [string, string][] = [];
    if (y.longRide && y.longRide.km >= 5 && y.rideKm >= y.runKm) rows.push(["Longest ride", `${num(y.longRide.km)} km`]);
    else if (y.longRun && y.longRun.km >= 2) rows.push(["Longest run", `${y.longRun.km.toFixed(1)} km`]);
    if (y.climb >= 500) rows.push(["Climbed", `${num(y.climb)} m`]);
    out.push({ id: "distance", look: "blue", kicker: "The distance", big: Math.round(y.km), unit: "km", head: like(y), rows, data: y.weeks.map((w) => one(w.ride + w.run)) });
  }
  out.push({
    id: "days", look: "yellow", kicker: "You showed up", big: y.days, unit: y.days === 1 ? "day" : "days", head: `with training in them.`,
    rows: [], note: "Every dot is a day, with January in the middle. The bigger it is, the longer you trained.", data: y.dayHours.map(one),
  });
  if (y.clock) {
    const h = y.clock.top;
    out.push({
      id: "clock", look: "violet", kicker: "Your hour", big: `${String(h).padStart(2, "0")}:00`, unit: "",
      head: `The hour you start in most often. And ${y.topDay} is your biggest day.`, rows: [], note: "How often you started in each hour of the day.", data: y.clock.hours,
    });
  }
  if (y.steady) {
    const s = y.steady;
    out.push({
      id: "steady", look: "teal", kicker: "Your steadiest stretch", big: s.weeks, unit: "weeks in a row",
      head: `${s.days === 1 ? "with training in every one" : `with training on ${s.days} days or more`}, from ${dm(s.start < `${y.year}-01-01` ? `${y.year}-01-01` : s.start)} to ${dm(s.end)}.`,
      rows: [], note: "Each bar is a week, as tall as its days with training.", data: y.weeks.map((w) => [w.days, w.start >= s.start && w.start <= s.end ? 1 : 0]),
    });
  }
  if (y.best && graph) {
    const b = y.best, power = graph.kind === "power";
    out.push({
      id: "best", look: "night", kicker: "Your biggest day", big: dm(b.date), unit: "",
      head: `${hm(b.time)}${b.km >= 1 ? ` and ${b.km < 100 ? times(b.km) : num(b.km)} km` : ""}${b.load ? `. No other ${b.kind === "other" ? "session" : b.kind} took more out of you.` : "."}`,
      rows: [...(b.load ? [["Training load", num(b.load)] as [string, string]] : []), ...(power && b.np ? [["Normalized power", `${b.np} W`] as [string, string]] : b.hr ? [["Average heart rate", `${b.hr} bpm`] as [string, string]] : [])],
      note: `Your real ${power ? "power" : "heart rate"} that day, start to finish.`, data: graph,
    });
  }
  const fitness = fitnessCard(y), before = beforeCard(y);
  if (fitness) out.push(fitness);
  if (before) out.push(before);
  const ring = y.weeks.map((w) => one(w.ride + w.run + w.other));
  out.push({ id: "type", look: "night", kicker: `In ${y.year} you were`, big: type.name, unit: "", head: type.line, rows: type.facts, data: { ring, glyph: type.glyph } });
  const gain = y.fit.length >= 8 ? Math.round(y.fit[y.fit.length - 1].ctl) - Math.round(y.fit[0].ctl) : 0;
  const cells: [string, string][] = [["Hours", num(Math.max(1, y.hours))], ...(y.km >= 50 ? [["Distance", `${num(y.km)} km`] as [string, string]] : []), ["Days with training", num(y.days)]];
  if (y.climb >= 500) cells.push(["Climbed", `${num(y.climb)} m`]);
  if (y.streak >= 3) cells.push(["Weeks in a row", String(y.streak)]);
  if (gain >= 3) cells.push(["Fitness gained", `+${gain}`]);
  cells.push(["Sessions", num(y.sessions)]);
  out.push({ id: "summary", look: "green", kicker: `My ${y.year}${so}`, big: type.name, unit: "", head: "", rows: cells.slice(0, cells.length >= 6 ? 6 : 4), data: { ring, glyph: type.glyph } });
  return out;
}

/** A card in words, for screen readers. */
export const cardText = (c: YearCard) => [`${c.kicker}:`, typeof c.big === "number" ? `${c.plus ? "+" : ""}${num(c.big)} ${c.unit}` : c.big + (c.head && c.id !== "best" ? "." : ","), c.head, ...c.rows.map(([k, v]) => `${k}: ${v}.`), ...(c.id === "before" ? c.data.bars.map(([k, a, b, u]: any[]) => `${k}: ${num(a)} ${u}, ${num(b)} ${u} the year before.`) : [])].filter(Boolean).join(" ").replace(/ +([.,])/g, "$1");
