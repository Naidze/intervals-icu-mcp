import { addDays } from "../util.js";
import type { Env, Plan } from "../types.js";
import { getCheckin } from "./checkin.js";
import type { Comparison } from "./readiness-history.js";
import { weights } from "./readiness-v2.js";

type Factor = keyof typeof weights;
const names = {
  sleep: "Last night",
  history: "Recent sleep",
  hrv: "HRV",
  battery: "Body Battery",
  recovery: "Workout recovery",
  load: "Training load",
  stress: "Stress",
};
const limits: Record<string, string> = {
  combined: "Low HRV, low battery and high stress",
  recovery: "Low HRV and prolonged recovery",
  poorNight: "Low HRV, poor sleep and little recharge",
  sick: "Illness or injury",
};

// Descriptive bands only. The existing rest/ease/go decisions still change at 45 and 65.
export function readinessLevel(n: number) {
  return n < 25 ? "Very low" : n < 45 ? "Low" : n < 55 ? "Fair" : n < 65 ? "Moderate" : n < 85 ? "High" : "Very high";
}

export function breakdown(r: { model?: string; shadow?: Comparison["shadow"] } | null) {
  if (!r?.model) return null;
  const s = r.shadow;
  if (!s) return { name: "V1 in use", hint: "V2 unavailable", notes: ["Waiting for enough overnight data to calculate V2."] };
  const keys = Object.keys(weights) as Factor[];
  const present = keys.filter((k) => s.parts[k] != null);
  const total = present.reduce((n, k) => n + weights[k], 0);
  const base = present.reduce((n, k) => n + weights[k] * s.parts[k]!, 0) / total;
  const notes = [
    r.model === "fallback"
      ? "V1 sets today’s score. V2 has too little data to guide training."
      : s.confidence === "medium"
        ? "Some overnight or recent measurements are incomplete."
        : "All seven factors and the overnight and stress history checks are available.",
    ...present.map((k) => `${names[k]} · ${s.parts[k]}/100 × ${Math.round((100 * weights[k]) / total)}% weight`),
    ...(s.missing.length ? ["Excluded from the average · " + s.missing.map((k) => names[k]).join(", ")] : []),
    `Weighted average ${base.toFixed(1)}${s.adjustment ? " · check-in " + (s.adjustment > 0 ? "+" : "") + s.adjustment : ""}`,
    ...Object.entries(s.caps).map(([k, v]) => `${limits[k]} · maximum ${v}`),
    `V2 score ${s.score}/100 · ${readinessLevel(s.score)}`,
  ];
  return {
    name: r.model === "fallback" ? "V2 estimate · V1 in use" : "How V2 scored today",
    hint: s.confidence + " confidence",
    notes,
  };
}

export const watchKey = (day: string) => "watts:comparison:watch:" + day;
export const watchNote =
  "Enter this morning’s Garmin Training Readiness from your watch (1–100). Leave blank to clear it. This only affects your comparison.";
export const watchError = "Enter a whole number from 1 to 100 for today.";
export async function saveWatch(env: Env, today: string, day: unknown, value: unknown) {
  if (day !== today || typeof value !== "string" || !/^(?:[1-9]\d?|100)?$/.test(value.trim())) return false;
  if (value.trim()) await env.USERS.put(watchKey(today), value.trim(), { expirationTtl: 60 * 86400 });
  else await env.USERS.delete(watchKey(today));
  return true;
}

type Row = { date: string; pair: Comparison | null; watch: number | null; check: Awaited<ReturnType<typeof getCheckin>> };
export async function review(env: Env, owner: boolean, plan: Plan | null, today: string) {
  if (!owner || !plan || (env.USERS as any).scope) return null;
  // D1 batches parallel reads. Only fetch check-ins for days with a pair.
  const rows = await Promise.all(
    Array.from({ length: 60 }, async (_, i) => {
      const date = addDays(today, i - 59);
      const [pair, watch] = await Promise.all([
        env.USERS.get<Comparison>("watts:comparison:" + date, "json"),
        env.USERS.get<number>(watchKey(date), "json"),
      ]);
      return { date, pair, watch, check: pair ? await getCheckin(env, date) : null };
    }),
  );
  return summarize(rows, plan);
}

const series = [
  { name: "V1", paint: "z2", cls: "l-ctl", value: (r: Row) => r.pair?.score },
  { name: "V2", paint: "accent", cls: "act", value: (r: Row) => r.pair?.shadow.score },
  { name: "Garmin", paint: "z5", cls: "l-atl", value: (r: Row) => r.watch },
] as const;

export function trend(rows: Row[]) {
  const x = (i: number) => i / (rows.length - 1);
  const lines = series.flatMap(({ name, paint, cls, value }) => {
    const pieces: [number, number][][] = [];
    let sum = 0,
      count = 0;
    rows.forEach((row, i) => {
      const n = value(row);
      if (n == null) return;
      if (!i || value(rows[i - 1]) == null) pieces.push([]);
      pieces[pieces.length - 1].push([x(i), n / 100]);
      sum += n;
      count++;
    });
    return count ? [{ name, paint, cls, pieces, mean: Math.round(sum / count), count }] : [];
  });
  const hover = rows.map((row, i) => ({
    x: x(i),
    t: row.date,
    r: series.map((s) => [s.name, String(s.value(row) ?? "–"), s.cls]),
  }));
  return {
    name: rows.length + " days",
    from: rows[0].date,
    to: rows[rows.length - 1].date,
    lines,
    hover,
    averages: lines.map((l) => l.name + " " + l.mean + " (" + l.count + ")").join(" · "),
  };
}

export function summarize(rows: Row[], plan: Plan) {
  const pairs = rows.filter((r): r is Row & { pair: Comparison } => !!r.pair);
  const eligible = pairs.filter((r) => r.pair.shadow.confidence !== "low");
  const sessions = plan.weeks.flatMap((w) => w.sessions);
  const notes = [
    `${pairs.length} paired mornings in 60 days · ${eligible.length} with medium or high confidence. Aim for 30–60 paired mornings. Only medium and high confidence pairs count toward validation.`,
    "Charts use the first scores before exercise, including low confidence. Counts in parentheses show how many days contributed to each average. Garmin scores come from Settings → Owner.",
  ];
  // Exclude check-ins already used to calculate the pair, including legacy rows of unknown provenance.
  const later = eligible.filter((r) => r.pair.usedCheckin === false && r.check?.feel);
  const poor = later.filter((r) => r.check!.feel! <= 2);
  if (later.length)
    notes.push(
      `${poor.length} of ${later.length} later check-ins rated 1–2/5. Go recommendations on those days · V1 ${poor.filter((r) => r.pair.band === "go").length} · V2 ${poor.filter((r) => r.pair.shadow.score >= 65).length}.`,
    );
  const matched = eligible.filter((r) => r.watch != null);
  if (matched.length) {
    const gap = (v2: boolean) =>
      (matched.reduce((n, r) => n + Math.abs(r.watch! - (v2 ? r.pair.shadow.score : r.pair.score)), 0) / matched.length).toFixed(
        1,
      );
    notes.push(
      `Mean absolute gap from Garmin over ${matched.length} matched mornings · V1 ${gap(false)} points · V2 ${gap(true)} points. Agreement alone doesn’t establish accuracy.`,
    );
  }
  const scored = eligible.flatMap((r) =>
    sessions
      .filter((s) => s.date === r.date && s.status === "done" && s.actual?.score != null)
      .map((s) => ({ pair: r.pair, score: s.actual!.score! })),
  );
  if (scored.length) {
    const groups = ["V1", "V2"].map((model) => {
      const go = scored.filter((x) => (model === "V1" ? x.pair.band === "go" : x.pair.shadow.score >= 65));
      return (
        model +
        " Go · " +
        (go.length
          ? (go.reduce((n, x) => n + x.score, 0) / go.length).toFixed(1) + "/10 (" + go.length + ")"
          : "no scored sessions")
      );
    });
    notes.push(
      "Average workout execution on Go days in the current plan · " +
        groups.join(" · ") +
        ". Workout difficulty and plan changes can affect this result.",
    );
  }
  const outcomes = pairs.reverse().map(({ date, pair, watch, check }) => {
    const workouts = sessions
      .filter((s) => s.date === date && s.status !== "planned")
      .map((s) =>
        [
          s.status,
          s.actual?.score != null && "execution " + s.actual.score.toFixed(1) + "/10",
          s.actual?.rpe && "RPE " + s.actual.rpe,
        ]
          .filter(Boolean)
          .join(" · "),
      );
    return {
      date,
      text: [
        `V1 ${pair.score} · V2 ${pair.shadow.score} (${pair.shadow.confidence})`,
        watch != null && "Garmin " + watch,
        check?.feel && "Feel " + check.feel + "/5",
        check?.sick && "Sick or injured",
        ...workouts,
      ]
        .filter(Boolean)
        .join(" · "),
    };
  });
  return { notes, outcomes, charts: [7, 28].map((n) => trend(rows.slice(-n))).filter((c) => c.lines.length) };
}
export type Review = Awaited<ReturnType<typeof review>>;
