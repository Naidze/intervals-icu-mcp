// The ride debrief on a finished ride (debrief.ts works it out): numbered moments that match the pins on the graph,
// the reps one by one, the last ride like it, and one tip. No card around it, so it fits inside any page's own.

import type { Day, Env, Plan } from "../types.js";
import { compareRides, earlierLike, likeness, rideDebrief, type Compare, type Debrief as DebriefT, type Rep } from "./debrief.js";
import { allSessions } from "./planweeks.js";

export type DebriefData = { d: DebriefT; cmp: Compare | null } | null;

/** The debrief of the day's finished ride and the ride to compare it with. Reads at most three earlier traces, writes nothing. */
export async function loadDebrief(env: Env, plan: Plan | null, date: Day, trace: any): Promise<DebriefData> {
  const s = plan && allSessions(plan).find((x) => x.date === date && x.status === "done");
  const d = s ? rideDebrief(s, trace) : null;
  if (!s || !d) return null;
  for (const before of earlierLike(plan, s).slice(0, 3)) {
    const t = await env.USERS.get<any>("watts:ride:" + before.date, "json").catch(() => null);
    const was = rideDebrief({ ...before, status: "done" }, t);
    const cmp = was && compareRides(d, was, before, likeness(s.workoutId, before.workoutId) === 3);
    if (cmp) return { d, cmp };
  }
  return { d, cmp: null };
}

/** Pins for the ride graph (PowerGraph pins), numbered like the moments. */
export const debriefPins = (data: DebriefData) => (data?.d.moments || []).map((m, i) => ({ seg: m.seg, at: m.at, n: i + 1, tone: m.tone }));

const day = (d: Day) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

// Many short reps are shown in groups ("Reps 1–5") with their average, so the list stays at a glance.
const MAX_ROWS = 6;
function rows(reps: Rep[]) {
  const size = Math.ceil(reps.length / (reps.length > MAX_ROWS + 2 ? 5 : reps.length));
  const avg = (v: number[]) => Math.round(v.reduce((a, b) => a + b, 0) / v.length);
  const out = [];
  for (let i = 0; i < reps.length; i += size) {
    const g = reps.slice(i, i + size);
    out.push({
      name: g.length > 1 ? `${i + 1}–${i + g.length}` : String(i + 1),
      power: avg(g.map((r) => r.power)),
      hr: g.every((r) => r.hr) ? avg(g.map((r) => r.hr!)) : null,
      done: g.length === 1 && g[0].done ? `${Math.round(g[0].done / 60)} of ${Math.round(g[0].d / 60)} min` : "",
    });
  }
  return out;
}

/** How many reps the debrief lists one by one (none for a single effort). */
export const repCount = (data: DebriefData) => (data && data.d.reps.length > 1 ? data.d.reps.length : 0);
export function Reps({ d }: { d: DebriefT }) {
  if (d.reps.length < 2) return null;
  const list = rows(d.reps), target = d.reps[0].target;
  // Bars run from 60% of the target, so a few watts more or less can be seen; the tick marks the target.
  const lo = target * 0.6, hi = Math.max(target * 1.08, ...list.map((r) => r.power));
  const x = (w: number) => Math.max(2, Math.min(100, ((w - lo) / (hi - lo)) * 100));
  const tone = (w: number) => (w >= target * 0.96 ? "good" : w >= target * 0.9 ? "ok" : "watch");
  return (
    <>
      <h3 class="dbreps-h">
        Rep by rep <span>target {target} W</span>
      </h3>
      <ol class="dbreps">
        {list.map((r) => (
          <li>
            <span>{r.name}</span>
            <i aria-hidden="true">
              <b class={tone(r.power)} style={`width:${x(r.power).toFixed(1)}%`}></b>
              <u style={`left:${x(target).toFixed(1)}%`}></u>
            </i>
            <strong>{r.power} W</strong>
            <em>{r.done || (r.hr ? `${r.hr} bpm` : "")}</em>
          </li>
        ))}
      </ol>
    </>
  );
}

/** The coach page with a question about this ride filled in. */
export const askHref = (base: string, date: Day) => `${base}/coach?ask=${encodeURIComponent(`Let's talk about my ride on ${day(date)}. What went well, and what should I do differently next time?`)}`;

// short: the moments, the ride before and the tip; the day page has the reps and Ask in rows of their own.
export function Debrief({ base, date, data, short = false }: { base?: string; date: Day; data: DebriefData; short?: boolean }) {
  if (!data) return null;
  const { d, cmp } = data;
  return (
    <section class="debrief" aria-label="Ride debrief">
      <ol class="dbmoments">
        {d.moments.map((m, i) => (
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
      {short ? null : <Reps d={d} />}
      {cmp ? (
        <>
          <h3>
            Against {cmp.same ? "the last time you did it" : "your last ride like it"}{" "}
            <span>
              {cmp.same ? "" : `${cmp.name}, `}
              {day(cmp.date)}
            </span>
          </h3>
          <dl class="dbcmp">
            {cmp.rows.map(([k, v, better]) => (
              <div>
                <dt>{k}</dt>
                <dd class={better ? "good" : ""}>{v}</dd>
              </div>
            ))}
          </dl>
        </>
      ) : null}
      <p class="dbtip">{d.tip}</p>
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
