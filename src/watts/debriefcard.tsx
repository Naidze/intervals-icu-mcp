// The ride debrief on a finished ride (debrief.ts works it out): numbered moments that match the pins on the graph,
// the reps one by one, the last ride like it, and one tip. No card around it, so it fits inside any page's own.

import type { Day, Env, Plan } from "../types.js";
import type { DebriefLines } from "./apptypes.js";
import {
  compareRides,
  earlierLike,
  likeness,
  rideDebrief,
  setSizes,
  type Compare,
  type Debrief as DebriefT,
} from "./debrief.js";
import { allSessions } from "./planweeks.js";
import { powerBests, powerCurves } from "./powerbests.js";
import { withTimeout } from "./timeout.js";
import { workoutById } from "./workouts.js";

/** sets: how many reps each set has (setSizes), when the workout has more than one. */
export type DebriefData = { highlights?: string[]; d: DebriefT; cmp: Compare | null; sets?: number[] } | null;

/** The debrief of the day's finished ride and the ride to compare it with. Reads at most three earlier traces. */
export async function loadDebrief(
  env: Env,
  plan: Plan | null,
  date: Day,
  trace: any,
  owner?: any,
): Promise<DebriefData> {
  const s = plan && allSessions(plan).find((x) => x.date === date && x.status === "done");
  const d = s ? rideDebrief(s, trace) : null;
  if (!s || !d) return null;
  const sets = setSizes(workoutById(s.workoutId)?.steps, d.reps),
    id = s.actual?.ride?.id;
  const highlights = owner && id ? rideHighlights(env, owner, date, String(id)).catch(() => []) : [];
  for (const before of earlierLike(plan, s).slice(0, 3)) {
    const t = await env.USERS.get<any>("watts:ride:" + before.date, "json").catch(() => null);
    const was = rideDebrief({ ...before, status: "done" }, t);
    const cmp = was && compareRides(d, was, before, likeness(s.workoutId, before.workoutId) === 3);
    if (cmp) return { d, cmp, sets, highlights: await highlights };
  }
  return { d, cmp: null, sets, highlights: await highlights };
}

// Cache separately from the trace so previously scored rides can get highlights too.
export async function rideHighlights(env: Env, owner: any, date: Day, id: string) {
  const key = `watts:best:${date}:${id}`;
  const cached = await env.USERS.get<string[]>(key, "json");
  if (cached) return cached;
  const data = await withTimeout(powerCurves(owner, date), 1800, "data");
  const best = powerBests(data, date, id);
  const lines = best?.highlights || [];
  // A fresh upload may still be missing from the power curves: then it's asked again in a minute.
  const known = !!data?.curves?.some((c: any) => String(c.id) === id);
  await env.USERS.put(key, JSON.stringify(lines), { expirationTtl: known ? 86400 * 30 : 60 }).catch(() => null);
  return lines;
}

/** What a ride was the best for in a long time, so it's the first thing seen after it. */
export const Bests = ({ of }: { of?: string[] }) =>
  of?.length ? (
    <ul class="bests">
      {of.map((line) => {
        const [what, watts] = line.split(" · ");
        return (
          <li>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d={TROPHY} />
            </svg>
            <b>{what}</b>
            <span>{watts}</span>
          </li>
        );
      })}
    </ul>
  ) : null;
const TROPHY =
  "M8 4h8v6a4 4 0 0 1-8 0zM8 6H4.5v1A3.5 3.5 0 0 0 8 10.5M16 6h3.5v1a3.5 3.5 0 0 1-3.5 3.5M12 14v4M8.5 20h7M10 18h4";

/** Pins for the ride graph (PowerGraph pins), numbered like the moments. */
export const debriefPins = (data: DebriefData) =>
  (data?.d.moments || []).map((m, i) => ({ seg: m.seg, at: m.at, n: i + 1, tone: m.tone }));

const day = (d: Day) =>
  new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });

/** How many reps the debrief lists one by one (none for a single effort). */
export const repCount = (data: DebriefData) => (data && data.d.reps.length > 1 ? data.d.reps.length : 0);
function repLines({ d, sets = [] }: NonNullable<DebriefData>): DebriefLines["reps"] {
  if (d.reps.length < 2) return null;
  const target = d.reps[0].target;
  // Bars run from 60% of the target, so a few watts more or less can be seen; the tick marks the target.
  const lo = target * 0.6,
    hi = Math.max(target * 1.08, ...d.reps.map((r) => r.power));
  const x = (w: number) => Math.max(0.02, Math.min(1, (w - lo) / (hi - lo)));
  const tone = (w: number) => (w >= target * 0.96 ? "good" : w >= target * 0.9 ? "ok" : "watch");
  const avg = (v: number[]) => Math.round(v.reduce((a, b) => a + b, 0) / v.length);
  // The line over each set, by the index of its first rep.
  const heads = new Map<number, { name: string; power: string; more: string }>();
  let from = 0;
  sets.forEach((n, i) => {
    const reps = d.reps.slice(from, from + n);
    heads.set(from, {
      name: `Set ${i + 1}`,
      power: `${avg(reps.map((r) => r.power))} W`,
      more: reps.every((r) => r.hr) ? `${avg(reps.map((r) => r.hr!))} bpm` : "",
    });
    from += n;
  });
  return {
    target: `target ${target} W`,
    hint: `${d.reps.length} reps, target ${target} W`,
    mark: x(target),
    rows: d.reps.map((r, i) => ({
      ...(heads.has(i) ? { set: heads.get(i) } : {}),
      name: String(i + 1),
      bar: x(r.power),
      tone: tone(r.power),
      power: `${r.power} W`,
      more: r.done ? `${Math.round(r.done / 60)} of ${Math.round(r.d / 60)} min` : r.hr ? `${r.hr} bpm` : "",
    })),
  };
}
/** The debrief in words and figures, for the page and the phone app (workoutdata.ts). */
export const debriefLines = (data: NonNullable<DebriefData>, date: Day): DebriefLines => {
  const { d, cmp, highlights } = data;
  return {
    highlights,
    moments: d.moments.map(({ tone, title, text }) => ({ tone, title, text })),
    reps: repLines(data),
    last: cmp && {
      title: `Against ${cmp.same ? "the last time you did it" : "your last ride like it"}`,
      text: `${cmp.same ? "" : `${cmp.name}, `}${day(cmp.date)}`,
      rows: cmp.rows.map(([name, value, better]) => ({ name, value, better: !!better })),
    },
    tip: d.tip,
    ask: askText(date),
  };
};
export function Reps({ data }: { data: NonNullable<DebriefData> }) {
  const r = repLines(data);
  return (
    r && (
      <>
        <h3 class="dbreps-h">
          Rep by rep <span>{r.target}</span>
        </h3>
        <ol class="dbreps">
          {r.rows.map((x) => (
            <>
              {x.set ? (
                <li class="dbset">
                  <b>{x.set.name}</b>
                  <strong>{x.set.power}</strong>
                  <em>{x.set.more}</em>
                </li>
              ) : null}
              <li>
                <span>{x.name}</span>
                <i aria-hidden="true">
                  <b class={x.tone} style={`width:${(x.bar * 100).toFixed(1)}%`}></b>
                  <u style={`left:${(r.mark * 100).toFixed(1)}%`}></u>
                </i>
                <strong>{x.power}</strong>
                <em>{x.more}</em>
              </li>
            </>
          ))}
        </ol>
      </>
    )
  );
}

/** The coach page with a question about this ride filled in. */
const askText = (date: Day) =>
  `Let's talk about my ride on ${day(date)}. What went well, and what should I do differently next time?`;
export const askHref = (base: string, date: Day) => `${base}/coach?ask=${encodeURIComponent(askText(date))}`;

// short: the moments, the ride before and the tip; the day page has the reps and Ask in rows of their own.
export function Debrief({
  base,
  date,
  data,
  short = false,
}: {
  base?: string;
  date: Day;
  data: DebriefData;
  short?: boolean;
}) {
  if (!data) return null;
  const { moments, last, tip } = debriefLines(data, date);
  return (
    <section class="debrief" aria-label="Ride debrief">
      <Bests of={data.highlights} />
      <ol class="dbmoments">
        {moments.map((m, i) => (
          <li>
            <i class={m.tone} aria-hidden="true">
              {i + 1}
            </i>
            <div>
              <b>{m.title}</b>
              <span>{m.text}</span>
            </div>
          </li>
        ))}
      </ol>
      {short ? null : <Reps data={data} />}
      {last ? (
        <>
          <h3>
            {last.title} <span>{last.text}</span>
          </h3>
          <dl class="dbcmp">
            {last.rows.map((x) => (
              <div>
                <dt>{x.name}</dt>
                <dd class={x.better ? "good" : ""}>{x.value}</dd>
              </div>
            ))}
          </dl>
        </>
      ) : null}
      <p class="dbtip">{tip}</p>
      {base != null && !short ? (
        <div class="cardfoot">
          <span>Want to go deeper? Your coach has these numbers.</span>
          <a class="btn ghost small" href={askHref(base, date)}>
            Ask
          </a>
        </div>
      ) : null}
    </section>
  );
}
