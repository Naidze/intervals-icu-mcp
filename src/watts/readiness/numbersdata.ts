// Readiness, Progress and the athlete profile as data, for the phone app (api.ts). The words, rows and places in the graphs
// are the pages' own (readypage.tsx, progresspage.tsx, weight.tsx, profilepage.tsx); here they become blocks the app draws
// one under the other, so a new row or graph reaches every phone without a new version of the app.

import { usesGarmin } from "../account/account.js";
import type { Block, ChartData, MetricData, PageData, Paint } from "../phone/apptypes.js";
import { BUSY_NIGHT, nightOffer, readyTier, TSS_WORDS } from "../ui/cards.js";
import { shortDay, dayLabel, daysBetween } from "../days.js";
import { GARMIN_PART } from "../garmin/garmincredit.js";
import {
  FLASH,
  abilityLines,
  BUSY_FOCUS,
  curveFrame,
  curveOf,
  headline,
  howItWorks,
  profileRow,
  raceLines,
  RACES_NOTE,
  TONE,
  type FocusPart,
  type openProfile,
  type ProfileLine,
} from "../progress/profilepage.js";
import type { Tone } from "../progress/profilebase.js";
import { fitTop, MAKE_PLAN, numberRows, type Fit, type ProgressParts, type WeekBar } from "../progress/progresspage.js";
import {
  BB_LABEL,
  BB_LATE,
  BB_NOTE,
  BB_SPAN,
  bbFrame,
  bbKeyEnd,
  bbKinds,
  bbStats,
  debtFrame,
  hm,
  icuAbout,
  icuRows,
  lineFrame,
  linePieces,
  offersGarmin,
  readyTop,
  SCORE_HEAD,
  snapRows,
  sparkLines,
  SRC,
  sleepWeek,
  smoothPoints,
  STAGE_NAMES,
  STAGES,
  STRESS_LABEL,
  stressFrame,
  USE_GARMIN,
  waitWords,
  weekX,
  type LineOpts,
  type ReadyRow,
} from "./readypage.js";
import { STAT_PAINT } from "../today/todaydata.js";
import type { DebtTrend } from "./sleep-debt.js";
import { bodyIn, noBodyRows } from "./wear.js";
import { trendPieces, weighHover, weightAxes, weightParts } from "../progress/weight.js";
import { yearRows } from "../progress/year.js";
import { addDays } from "../../util.js";
import type { Day, Env, Plan } from "../../types.js";

const r4 = (x: number) => Math.round(x * 1e4) / 1e4;
const xy = (p: { x: number; y: number }): [number, number] => [r4(p.x), r4(p.y)];

// The website's classes for swatches and lines, as the app's colours. pf-none has no swatch.
const PAINT: Record<string, Paint> = {
  act: "accent",
  run: "z2",
  plan: "line",
  "l-ctl": "z2",
  "l-atl": "z5",
  "l-form": "z3",
  "l-wkg": "z2",
  "l-wtr": "accent",
  "l-wfat": "z4",
  "pf-strong": "z3",
  "pf-even": "z2",
  "pf-weak": "z5",
  "pf-untested": "muted",
  "s-deep": "deep",
  "s-light": "light",
  "s-rem": "rem",
  "s-awake": "awake",
  ...STAT_PAINT,
  debts: "z2",
  sleepband: "z2",
  actband: "z3",
  stressband: "z5",
  restband: "z1",
};
const paint = (cls: string): Paint | undefined => PAINT[cls] || (/^z[1-7]$/.test(cls) ? (cls as Paint) : undefined);
interface Hov {
  x: number;
  until?: number;
  t: string;
  r: (string | number)[][];
}
const points = (of: Hov[]): ChartData["points"] =>
  of.map((p) => ({
    x: r4(p.x),
    ...(p.until != null ? { until: r4(p.until) } : {}),
    title: p.t,
    rows: p.r.map(([name, value, cls]) => ({
      name: String(name),
      value: String(value),
      ...(paint(String(cls)) ? { paint: paint(String(cls)) } : {}),
    })),
  }));
const chart = (c: ChartData): Block => ({ kind: "chart", chart: c });
const small = (text: string): Block => ({ kind: "small", text });
const ends = (from: string, to: string): ChartData["under"] => [
  { x: 0, text: from },
  { x: 1, text: to },
];

// ---- readiness ----

function bodyBattery(bb: any): Block[] {
  const f = bbFrame(bb);
  const TINT: Record<string, number> = { sleepband: 0.12, actband: 0.16, stressband: 0.16, restband: 0.18 };
  const graph = chart({
    label: BB_LABEL,
    height: 190,
    wide: true,
    head: { text: BB_LABEL },
    boxes: f.events.map((e) => ({
      x0: r4(e.x0),
      x1: r4(e.x1),
      y0: 0,
      y1: 1,
      paint: PAINT[e.band],
      alpha: TINT[e.band],
    })),
    lines: [
      {
        pieces: [
          smoothPoints(
            bb.points,
            (m) => m / BB_SPAN,
            (v) => v * 0.0084,
          ).map(([x, y]): [number, number] => [r4(x), r4(y)]),
        ],
        paint: "z2",
        width: 2.5,
        fill: 0.85,
      },
    ],
    tags: f.events.flatMap((e) =>
      e.label
        ? [{ x: e.label.left / 100, y: 0.965, text: e.label.text, paint: PAINT[e.band], edge: "start" as const }]
        : [],
    ),
    under: f.hours.map((h) => ({ x: r4(h.x), text: h.text })),
    points: points(f.hover),
  });
  const blocks: Block[] = [
    graph,
    {
      kind: "stats",
      of: bbStats(bb).map(([value, name, up]) => ({ value, name, ...(up ? { tone: "up" } : {}) })),
      line: true,
    },
  ];
  if (f.events.length)
    blocks.push({ kind: "lines", of: f.events.map((e) => ({ name: e.name, text: e.detail, big: e.change })) });
  if (bb.high == null) blocks.push({ kind: "note", text: BB_LATE });
  return blocks;
}
// The band as thin boxes side by side, so its slopes look smooth: a graph has no shape with a sloping top and bottom, and
// boxes are drawn by every version of the app. Four a night: the app draws none narrower than 2 points, and boxes that
// overlap show as stripes. Boxes in a row that are as high become one.
function bandBoxes(b: { x: number; lo: number; hi: number }[]) {
  const out: NonNullable<ChartData["boxes"]> = [];
  b.slice(1).forEach((q, i) => {
    const p = b[i],
      n = i && i < b.length - 2 ? Math.max(4, Math.round((q.x - p.x) * 27 * 4)) : 2; // half a night at each end
    for (let k = 0; k < n; k++) {
      const at = (k + 0.5) / n,
        y0 = r4(p.lo + (q.lo - p.lo) * at),
        y1 = r4(p.hi + (q.hi - p.hi) * at),
        x1 = r4(p.x + ((q.x - p.x) * (k + 1)) / n),
        was = out[out.length - 1];
      if (was && was.y0 === y0 && was.y1 === y1) was.x1 = x1;
      else out.push({ x0: was ? was.x1 : r4(p.x), x1, y0, y1, paint: "z3", alpha: 0.14 });
    }
  });
  return out;
}
function lineChart(rows: any[], o: LineOpts): Block {
  const f = lineFrame(rows, o),
    { band, bandLabel, label = "" } = o,
    last = rows[rows.length - 1][0];
  return chart({
    label,
    height: 120,
    ...(band ? { head: { text: bandLabel || "", paint: "z3" as const }, boxes: f.bands.flatMap(bandBoxes) } : {}),
    lines: [
      ...(f.average.length
        ? [{ pieces: f.average.map((l) => l.map(xy)), paint: "muted" as const, width: 2, dash: true }]
        : []),
      ...(o.cls === "dots"
        ? []
        : [{ pieces: linePieces(f.values).map((l) => l.map(xy)), paint: "z5" as const, width: 2.5 }]),
    ],
    dots: [
      ...(o.cls === "dots"
        ? f.values.filter((v) => v.d !== last).map((v) => ({ x: r4(v.x), y: r4(v.y), paint: "z3" as const, size: 7 }))
        : []),
      ...(f.now ? [{ x: r4(f.now.x), y: r4(f.now.y), paint: "accent" as const, size: 11, ring: true }] : []),
    ],
    under: ends(dayLabel(f.start), dayLabel(f.end)),
    points: points(f.hover),
  });
}
function sleepChart(nights: any[], to: string): Block {
  const f = sleepWeek(nights, to);
  return chart({
    label: f.label,
    height: f.scores.length ? 240 : 150,
    ...(f.scores.length ? { head: { text: SCORE_HEAD } } : {}),
    rules: f.hours.map((h) => ({ y: r4(h.y), dash: h.y > 0 })),
    boxes: f.nights.flatMap((n) =>
      n.parts.map((p) => ({
        x0: r4(n.mid - f.width / 2),
        x1: r4(n.mid + f.width / 2),
        y0: r4(p.from),
        y1: r4(p.to),
        paint: p.of as Paint,
      })),
    ),
    lines: f.curves.length
      ? [
          {
            pieces: f.curves.map((c) =>
              smoothPoints(c, weekX, (v) => v, 8).map(([x, y]): [number, number] => [r4(x), r4(y)]),
            ),
            paint: "muted",
            width: 2,
          },
        ]
      : [],
    dots: f.scores.map((s) => ({ x: r4(s.x), y: r4(s.y), paint: `z${s.zone}` as Paint, size: 9 })),
    tags: f.scores.map((s) => ({ x: r4(s.x), y: r4(s.y + 0.02), text: s.text })),
    scale: f.hours.map((h) => ({ y: r4(h.y), text: h.text })),
    under: f.nights.map((n) => ({ x: r4(n.mid), text: n.day })),
    points: points(f.nights.flatMap((n) => n.hover || [])),
  });
}
function debtChart(debt: DebtTrend, baseline: number): Block {
  const f = debtFrame(debt, baseline);
  return chart({
    label: f.label,
    height: 180,
    rules: f.hours.map((h, i) => ({ y: r4(h.y), dash: i > 0 })),
    lines: [
      {
        pieces: f.curves.map((c) => smoothPoints(c, f.x, f.y).map(([x, y]): [number, number] => [r4(x), r4(y)])),
        paint: "z2",
        width: 2.5,
        fill: 0.3,
      },
    ],
    dots: [{ x: r4(f.now.x), y: r4(f.now.y), paint: "accent", size: 11, ring: true }],
    scale: f.hours.map((h) => ({ y: r4(h.y), text: h.text })),
    under: ends(dayLabel(f.from), dayLabel(f.to)),
    points: points(f.hover),
  });
}
function stressChart(days: any[], to: string): Block {
  const f = stressFrame(days, to);
  return chart({
    label: STRESS_LABEL,
    height: 120,
    boxes: f.bars.map((b) => ({
      x0: r4(b.x),
      x1: r4(b.x + f.width),
      y0: 0,
      y1: r4(b.y),
      paint: `z${b.zone}` as Paint,
      alpha: 0.45,
    })),
    lines: [{ pieces: f.line.map((l) => l.map(xy)), paint: "ink", width: 2.2 }],
    under: ends(dayLabel(f.from), dayLabel(f.end)),
    points: points(f.hover),
  });
}
function stageBar(n: any) {
  const all = STAGES.reduce((a, k) => a + (n[k] || 0), 0) || 1;
  return STAGE_NAMES.map(([k, name]) => ({ name, value: hm(n[k]), share: r4(n[k] / all), paint: k as Paint }));
}
const readyRow = (r: ReadyRow, to: string): Block => ({
  kind: "metric",
  of: {
    id: r.id,
    name: r.name,
    text: r.sub,
    value: r.v,
    unit: r.u,
    tone: r.t as MetricData["tone"],
    ...(r.stages
      ? { parts: stageBar(r.stages).map(({ share, paint }) => ({ share, paint })) }
      : r.line?.length
        ? {
            line: r.line.map((l) => l.map(([x, y]): [number, number] => [r4(x), r4(y)])),
            paint: PAINT[r.cls || ""] || "accent",
          }
        : {}),
    inside: r.parts.map((p): Block =>
      "stages" in p
        ? { kind: "parts", of: stageBar(p.stages) }
        : "title" in p
          ? { kind: "label", text: p.title }
          : "week" in p
            ? sleepChart(p.week, to)
            : "line" in p
              ? lineChart(p.line, p.opts)
              : "stress" in p
                ? stressChart(p.stress, to)
                : "debt" in p
                  ? debtChart(p.debt, p.baseline)
                  : small(p.note),
    ),
  },
});

export function readinessData(
  ctx: { env: Env; owner?: any; athlete?: any },
  plan: Plan | null,
  snap: any,
  icu: any,
  today: Day,
  check: boolean,
): PageData {
  const { env, owner, athlete } = ctx,
    { r, asks, bb, line, title, lead, reasons } = readyTop(ctx, plan, snap, today, icu),
    key = usesGarmin(owner);
  const night = plan && r ? nightOffer(r) : null,
    rows = snap
      ? snapRows(snap, r?.night?.ignored, athlete?.sleepTarget, r?.shadow?.signals?.training ?? icu?.sleepTraining)
      : icu
        ? icuRows(icu, r?.night?.ignored, athlete?.sleepTarget, r?.shadow?.signals?.training ?? icu?.sleepTraining)
        : null,
    to = (snap || icu)?.date;
  const kinds = bb ? bbKinds(bb).map((k) => k[2]) : [];
  const noBody = (): Block[] => {
    const { rows, connect } = noBodyRows(athlete, r, key);
    return [
      ...rows.map((x): Block => ({ kind: "action", title: x.title, text: x.sub, button: x.button, open: x.path })),
      ...(connect
        ? [{ kind: "row", text: "Already wearing one?", button: "How to connect it", open: "/setup#connect" } as Block]
        : []),
    ];
  };
  return {
    state: "plan",
    message: "",
    head: {
      line,
      title,
      text: lead,
      ...(snap ? { credit: GARMIN_PART } : {}),
      ...(r && !asks ? { ring: { score: r.score, tier: readyTier(r.score) } } : {}),
    },
    blocks: [
      ...(reasons.length
        ? [{ kind: "reasons", of: reasons.map((x: any) => ({ text: x.text, good: !(x.delta < 0) })) } as Block]
        : []),
      ...(night
        ? [
            {
              kind: "row",
              text: night.text,
              button: night.button,
              send: { do: "night", ignore: night.ignore ? 1 : 0, wait: BUSY_NIGHT.join("\n") },
            } as Block,
          ]
        : []),
      ...(bb ? bodyBattery(bb) : []),
      ...(rows ? [{ kind: "heading", title: "What it's made of" } as Block, ...rows.map((x) => readyRow(x, to))] : []),
      ...(snap
        ? [
            {
              kind: "fold",
              name: "About these numbers",
              hint: "Estimates",
              inside: [
                ...(bb
                  ? [
                      small(
                        BB_NOTE.replace("Point at it", "Touch it") +
                          (kinds.length
                            ? ` Shaded: ${kinds.length > 1 ? `${kinds.slice(0, -1).join(", ")} and ${kinds[kinds.length - 1]}` : kinds[0]}${bbKeyEnd(kinds.length)}`
                            : ""),
                      ),
                    ]
                  : []),
                small(SRC),
              ],
            } as Block,
          ]
        : icu
          ? [
              ...(bodyIn(icu) ? [] : noBody()),
              {
                kind: "fold",
                name: "About these numbers",
                hint: "Intervals.icu",
                inside: [small(icuAbout(icu, key))],
              } as Block,
              ...(offersGarmin(env, owner, athlete)
                ? [
                    {
                      kind: "action",
                      title: USE_GARMIN.title,
                      text: USE_GARMIN.sub,
                      button: USE_GARMIN.button,
                      open: "/setup#garmin",
                    } as Block,
                  ]
                : []),
            ]
          : check
            ? []
            : noBody()),
    ],
    check,
    ...(check && !snap && !icu ? { wait: waitWords(key) } : {}),
  };
}

// ---- progress ----

const long = (d: string) => dayLabel(d, { weekday: "short", day: "numeric", month: "short" });
const whole = (v: number | null | undefined) => (v == null || Number.isNaN(v) ? "–" : String(Math.round(v)));
/** Fitness, fatigue and maybe form over the days. */
const fitHover = (series: Fit[], x: (d: Fit, i: number) => number, ctl: string) =>
  points(
    series.map((d, i) => ({
      x: x(d, i),
      t: long(d.id),
      r: [
        ["Fitness (CTL)", whole(d.ctl), ctl],
        ["Fatigue (ATL)", whole(d.atl), "l-atl"],
        ["Form", whole(d.form), "l-form"],
      ],
    })),
  );
function fitChart(series: Fit[]): Block {
  const first = series[0].id,
    span = Math.max(1, daysBetween(first, series[series.length - 1].id)),
    top = fitTop(series),
    x = (d: Fit) => daysBetween(first, d.id) / span;
  const line = (k: "ctl" | "atl") => [
    series.filter((d) => d[k] != null).map((d): [number, number] => [r4(x(d)), r4(d[k] / top)]),
  ];
  return chart({
    label: "Fitness and fatigue",
    height: 190,
    wide: true,
    lines: [
      { pieces: line("ctl"), paint: "accent", width: 2.6, fill: 0.75 },
      { pieces: line("atl"), paint: "z5", width: 1.6 },
    ],
    under: [
      { x: 0, text: shortDay(first) },
      { x: 0.5, text: shortDay(addDays(first, Math.round(span / 2))) },
      { x: 1, text: shortDay(series[series.length - 1].id) },
    ],
    legend: [
      { text: "Fitness", paint: "accent" },
      { text: "Fatigue", paint: "z5" },
    ],
    points: fitHover(series, x, "act"),
  });
}
function formChart(series: Fit[]): Block {
  const n = series.length;
  if (n < 2) return small("Not enough data yet.");
  const vals = series.flatMap((d) => [d.ctl, d.atl, d.form]).filter((v) => v != null && !Number.isNaN(v)),
    lo = Math.min(0, ...vals),
    hi = Math.max(10, ...vals);
  const x = (i: number) => r4(i / (n - 1)),
    y = (v: number) => r4(Math.min(1, Math.max(0, (v - lo) / (hi - lo)))); // the grid's whole numbers can lie just outside
  const line = (k: "ctl" | "atl" | "form", more: { paint: Paint; dash?: boolean }) => ({
    pieces: [
      series.flatMap((d, i): [number, number][] => (d[k] == null || Number.isNaN(d[k]) ? [] : [[x(i), y(d[k])]])),
    ],
    width: 1.6,
    ...more,
  });
  // At 0 and the top, plus the bottom when it's well below 0 (negative form).
  const grid = [0, Math.round(hi / 2), Math.round(hi), ...(lo < -(hi - lo) * 0.12 ? [Math.round(lo)] : [])],
    at = [0, Math.floor((n - 1) / 2), n - 1];
  return chart({
    label: "Fitness chart",
    height: 120,
    rules: grid.map((v) => ({ y: y(v) })),
    scale: grid.map((v) => ({ y: y(v), text: String(v) })),
    lines: [line("ctl", { paint: "z2" }), line("atl", { paint: "z5" }), line("form", { paint: "z3", dash: true })],
    under: at.map((i) => ({ x: x(i), text: shortDay(series[i].id) })),
    legend: [
      { text: "Fitness (CTL)", paint: "z2" },
      { text: "Fatigue (ATL)", paint: "z5" },
      { text: "Form", paint: "z3" },
    ],
    points: fitHover(series, (_, i) => x(i), "l-ctl"),
  });
}
/** A bar per week: what was done in front of what was planned, runs on top of rides when they're told apart. */
function weekChart(weeks: WeekBar[], label: string, split: boolean): Block {
  const n = weeks.length,
    few = n <= 6,
    every = Math.ceil(n / 6),
    max = Math.max(1, ...weeks.map((w) => Math.max(w.ride + w.run, w.plan || 0)));
  // As on the website: 4% (1.5% with many) between the weeks; what was done is narrower than what was planned.
  const gap = few ? 0.04 : 0.015,
    wide = (1 - gap * (n - 1)) / n,
    half = few ? Math.min(wide / 2, 0.165) : wide / 2,
    done = few ? Math.min(wide * 0.34, 0.116) : wide * 0.44;
  const mid = (i: number) => i * (wide + gap) + wide / 2,
    h = (v: number) => r4(v / max),
    box = (i: number, w: number, y0: number, y1: number, paint: Paint, round: number) => ({
      x0: r4(mid(i) - w),
      x1: r4(mid(i) + w),
      y0: h(y0),
      y1: h(y1),
      paint,
      round,
    });
  return chart({
    label,
    height: 120,
    boxes: weeks.flatMap((w, i) => [
      ...(w.plan ? [box(i, half, 0, w.plan, "line", 5)] : []),
      ...(split && w.run ? [box(i, done, 0, w.ride + w.run, "z2", 4)] : []),
      ...(w.ride ? [box(i, done, 0, w.ride, "accent", few ? 5 : 4)] : []),
    ]),
    under: weeks.flatMap((w, i) =>
      few
        ? [
            {
              x: r4(mid(i)),
              text: w.name,
              strong: whole(w.ride + w.run),
              ...(w.plan != null ? { more: `of ${w.plan}` } : {}),
            },
          ]
        : (n - 1 - i) % every === 0
          ? [{ x: r4(mid(i)), text: w.name }]
          : [],
    ),
    ...(split
      ? {
          legend: [
            { text: "Rides", paint: "accent" as const },
            { text: "Runs", paint: "z2" as const },
          ],
        }
      : {}),
    points: points(
      weeks.map((w, i) => ({
        x: mid(i),
        t: w.full,
        r: [
          ...(w.plan != null ? [["Planned", w.plan, "plan"]] : []),
          ...(split
            ? [
                ["Rides", whole(w.ride), "act"],
                ["Runs", whole(w.run), "run"],
              ]
            : [["Done", whole(w.ride + w.run), "act"]]),
        ],
      })),
    ),
  });
}
function weightRows(of: ProgressParts["weight"]): Block[] {
  const w = weightParts(of);
  if (!w) return [];
  const { pts, more, perKg } = w,
    first = pts[0],
    last = pts[pts.length - 1],
    f = weightAxes(pts, of.from, of.today),
    n = Math.max(1, daysBetween(first.d, last.d));
  const lo = Math.min(...pts.map((p) => p.trend)),
    hi = Math.max(...pts.map((p) => p.trend)),
    at = (p: { d: string }, v: number): [number, number] => [r4(f.x(p.d)), r4(f.y(v))];
  const inside: Block[] = more
    ? [
        chart({
          label: "Body weight",
          height: 135,
          rules: f.grid.map((v) => ({ y: r4(f.y(v)) })),
          scale: f.grid.map((v) => ({ y: r4(f.y(v)), text: String(v) })),
          dots: [
            ...pts.map((p) => ({ x: at(p, p.kg)[0], y: at(p, p.kg)[1], paint: "z2" as const, size: 5, alpha: 0.6 })),
            { x: at(last, last.trend)[0], y: at(last, last.trend)[1], paint: "accent", size: 7, ring: true },
          ],
          lines: [
            {
              pieces: trendPieces(pts)
                .filter((l) => l.length > 1)
                .map((l) => l.map((p) => at(p, p.trend))),
              paint: "accent",
              width: 1.8,
            },
          ],
          under: [
            { x: 0, text: shortDay(f.start) },
            { x: 0.5, text: shortDay(f.mid) },
            { x: 1, text: shortDay(of.today) },
          ],
          legend: [
            { text: "Weigh-in (kg)", paint: "z2" },
            { text: "Trend", paint: "accent" },
          ],
          points: points(pts.map((p) => ({ x: f.x(p.d), ...weighHover(p) }))),
        }),
        small(w.note),
      ]
    : [];
  const line = more
    ? trendPieces(pts)
        .filter((l) => l.length > 1)
        .map((l) =>
          l.map((p): [number, number] => [r4(daysBetween(first.d, p.d) / n), r4((p.trend - lo) / (hi - lo || 1))]),
        )
    : undefined;
  return [
    {
      kind: "metric",
      of: {
        id: "weight",
        name: "Weight",
        text: w.sub,
        value: w.value,
        unit: "kg",
        ...(line?.length ? { line, paint: "accent" as const } : {}),
        inside,
      },
    },
    ...(perKg
      ? [
          {
            kind: "metric",
            of: { id: "wkg", name: "Power to weight", text: perKg.sub, value: perKg.value, unit: "W/kg", inside: [] },
          } as Block,
        ]
      : []),
  ];
}

export function progressData(p: ProgressParts, snap: any, years: any, today: Day, check: boolean): PageData {
  const { series, weekly } = p,
    now = series[series.length - 1],
    { form, rest } = numberRows(series, snap, p.pace);
  const metric = (x: (typeof rest)[number]): Block => ({
    kind: "metric",
    of: {
      id: x.id,
      name: x.name,
      text: x.sub,
      value: x.v,
      unit: x.u || "",
      ...(x.tiny && x.tiny.length > 1
        ? {
            line: sparkLines(x.tiny).map((l) => l.map(([a, b]): [number, number] => [r4(a), r4(b)])),
            paint: "accent" as const,
          }
        : {}),
      inside: x.opens ? [formChart(series), small(p.formNote)] : [],
    },
  });
  const action = (x: { title: string; sub: string; button: string; path: string }): Block => ({
    kind: "action",
    title: x.title,
    text: x.sub,
    button: x.button,
    open: x.path,
  });
  return {
    state: "plan",
    message: "",
    head: {
      line: p.line,
      title: p.title,
      text: p.lead,
      ...(now ? { score: { value: whole(now.ctl), name: "Fitness" } } : {}),
    },
    blocks: [
      ...(series.length > 1 ? [fitChart(series)] : []),
      { kind: "stats", of: p.stats.map(([value, name]) => ({ value, name })), line: true },
      { kind: "heading", title: "Weekly load", more: weekly.more, about: TSS_WORDS },
      weekly.none ? { kind: "note", text: weekly.none } : weekChart(weekly.weeks, weekly.label, weekly.split),
      ...(p.notes.length ? [small(p.notes.join(" "))] : []),
      { kind: "heading", title: "Your numbers" },
      ...(snap?.vo2 ? [{ kind: "credit", text: "Data from Garmin" } as Block] : []),
      ...form.map(metric),
      ...weightRows(p.weight),
      ...rest.map(metric),
      ...(p.profile ? [action(profileRow(p.profile.run))] : []),
      ...yearRows(today, years).map(action),
      ...(p.planLess ? [action({ ...MAKE_PLAN, path: "/plan/new" })] : []),
    ],
    check,
  };
}

// ---- the athlete profile ----

const MARK: Record<Tone, Paint> = { strong: "z3", even: "z2", weak: "z5", untested: "muted" };
const mark = (tone: Tone) => ({
  text: TONE[tone],
  paint: MARK[tone],
  ...(tone === "untested" ? { hollow: true } : {}),
});
const lines = (of: ProfileLine[]): Block => ({
  kind: "lines",
  of: of.map((x) => ({
    name: x.name,
    text: x.text,
    small: x.small,
    ...(x.span ? { beside: x.span } : {}),
    ...(x.big ? { big: x.big } : {}),
    ...(x.tone ? { mark: mark(x.tone) } : {}),
  })),
});

function curveChart(of: ReturnType<typeof curveOf>): Block {
  const f = curveFrame(of),
    tested = f.dots.filter((d) => d.tone !== "untested"),
    tones: Tone[] = ["strong", "even", "weak", ...(tested.length < f.dots.length ? ["untested" as const] : [])];
  const y = (v: number) => r4(0.115 + v * 0.77); // room for the words above and below
  return chart({
    label: of.aria,
    height: 148,
    boxes: [{ x0: 0, x1: 1, y0: y(f.band[0]), y1: y(f.band[1]), paint: "soft", round: 4 }],
    lines: [
      {
        pieces: [
          [
            [0, 0.5],
            [1, 0.5],
          ],
        ],
        paint: "muted",
        width: 0.7,
        dash: true,
      },
      { pieces: [tested.map((d): [number, number] => [r4(d.x), y(d.y)])], paint: "muted", width: 1.5 },
    ],
    dots: f.dots.map((d) => ({
      x: r4(d.x),
      y: y(d.y),
      paint: MARK[d.tone],
      size: 9,
      ...(d.tone === "untested" ? { hollow: true } : { ring: "card" as const }),
    })),
    tags: [
      { x: 0, y: 1, text: "Stronger", paint: "muted", edge: "start" },
      { x: 0, y: 0, text: "Weaker", paint: "muted", edge: "start" },
    ],
    under: f.labels.map((l) => ({ x: r4(l.x), text: l.text })),
    legend: tones.map(mark),
    points: points(f.dots),
  });
}
const focusCard = (f: FocusPart): Block[] => [
  { kind: "heading", title: f.title },
  {
    kind: "card",
    inside: [
      ...(f.lead ? [{ kind: "text", text: f.lead } as Block] : []),
      ...(f.swaps.length
        ? [
            {
              kind: "swaps",
              of: f.swaps.map((s) => ({
                day: s.day,
                name: s.name,
                text: s.completion || `instead of ${s.was}`,
                open: s.path,
              })),
            } as Block,
          ]
        : []),
      ...(f.note ? [small(f.note)] : []),
      ...f.forms.map((x): Block => ({
        kind: "row",
        text: x.text,
        button: x.button,
        ...(x.id ? { main: true } : {}),
        send: { do: "focus", id: x.id, wait: BUSY_FOCUS.join("\n") },
      })),
      ...(f.link ? [{ kind: "row", text: f.link.text, button: f.link.button, open: f.link.path } as Block] : []),
    ],
  },
];
export function profileData(of: Awaited<ReturnType<typeof openProfile>>, message = ""): PageData {
  const { run, p, runner, none, focus, sub, span } = of,
    head = p && !none ? headline(p, run) : null;
  return {
    state: "plan",
    message,
    transient: !!message && Object.values(FLASH).includes(message),
    head: { line: "", title: "Athlete profile", text: sub },
    sides: [
      { name: "Cycling", on: !run, ask: { s: "ride" } },
      { name: "Running", on: run, ask: { s: "run" } },
    ],
    blocks: [
      ...(p && head
        ? [{ kind: "card", title: head.title, text: head.text, inside: [curveChart(curveOf(p, run))] } as Block]
        : [{ kind: "card", inside: [small(none)] } as Block]),
      ...(head && runner?.races.length
        ? [
            { kind: "heading", title: "Race times" } as Block,
            {
              kind: "card",
              inside: [lines(raceLines(runner.races)), ...(runner.ready ? [] : [small(RACES_NOTE)])],
            } as Block,
          ]
        : []),
      ...(focus ? focusCard(focus) : []),
      ...(p && head
        ? [
            { kind: "heading", title: span } as Block,
            { kind: "card", inside: [lines(abilityLines(p, run))] } as Block,
            {
              kind: "fold",
              name: "How this works",
              hint: "",
              card: true,
              inside: howItWorks(p, run).map(small),
            } as Block,
          ]
        : []),
    ],
    check: false,
  };
}
