// "Your 2026": the year as a full-screen story to tap through, with cards the size of a phone story to save or share.
//
//   yearstats.ts  the numbers, from Intervals.icu's activities
//   yeartype.ts   the rider type at the end
//   yearcards.ts  what each card says
//   yearstory.ts  the script that draws and plays them
//
// The page itself is only the player and shows at once; it asks /year/<yyyy>/cards for the story. That reads this year's
// and last year's activities and the best day's graph (three requests to Intervals.icu), and saves none of it.
// Past years (/year) lists every finished year with enough training in it, from one request.

import { intervals } from "../intervals/api.js";
import { isRun } from "./adapt.js";
import { ActRow, wattsPage } from "./layout.js";
import { allSessions } from "./planweeks.js";
import { zoneIn } from "./sport.js";
import { withTimeout } from "./timeout.js";
import { cardText, yearCards } from "./yearcards.js";
import { BEFORE_FIELDS, FIELDS, MIN_SESSIONS, dayGraph, isRide, recapYear, yearStats } from "./yearstats.js";
import { YEAR_JS } from "./yearstory.js";
import { yearType } from "./yeartype.js";
import type { Env, Plan } from "../types.js";

const num = (v: number) => Math.round(v).toLocaleString("en-GB");

// ---- the story ----

/** Which year's story the rider has opened, or said no to on Today: "2026". */
export const YEAR_KEY = "watts:year";
/** The year Today should bring up, or null. A read that fails counts as seen: better no card than one that won't go. */
export async function newYear(env: Env, today: string): Promise<number | null> {
  const y = recapYear(today);
  if (!y) return null;
  return env.USERS.get(YEAR_KEY).then((v) => (Number(v) >= y ? null : y), () => null);
}
export async function sawYear(env: Env, year: number) {
  if (!(Number(await env.USERS.get(YEAR_KEY)) >= year)) await env.USERS.put(YEAR_KEY, String(year));
}

/** The card on Today (news.tsx), in December and January until the story is opened. Only with a sign of training to look
 *  back on, from what Today has already read: finished workouts on the plan, or some fitness in Intervals.icu. */
export function yearNews({ base }: { base: string }, year: number | null, plan: Plan | null, icu: any) {
  if (!year) return null;
  const done = plan ? allSessions(plan).filter((s) => s.status === "done").length : 0;
  if (done < MIN_SESSIONS && !((icu?.form?.ctl || plan?.readiness?.ctl || 0) >= 10)) return null;
  return (
    <section class="fsteps news" aria-labelledby="news-h">
      <p class="eyebrow">New</p>
      <h2 id="news-h">Your {year} is ready</h2>
      <p>Your year as a short story: your biggest day, your steadiest weeks, and what type of athlete you were.</p>
      <form method="post" action={`${base}/news`}>
        <a class="btn small" href={`${base}/year/${year}`}>
          Watch it
        </a>
        <button class="ghost small" type="submit" name="year" value="no">
          No thanks
        </button>
      </form>
    </section>
  );
}

const answer = (o: unknown) => Response.json(o, { headers: { "cache-control": "no-store" } });

/** GET /year/<yyyy>/cards: the story as { cards }, or { error } in words. */
export async function yearStory({ env, owner, athlete }: any, year: number, today: string) {
  const down = () => answer({ error: "Intervals.icu couldn't be reached. Try again in a minute." });
  if (!owner) return down();
  const last = today < `${year}-12-31` ? today : `${year}-12-31`;
  const acts = (y: number, to: string, fields: string) => withTimeout(intervals(owner.cred, `/athlete/0/activities?oldest=${y}-01-01&newest=${to}&fields=${fields}`), 20000, "activities").catch(() => null);
  const [list, before] = await Promise.all([acts(year, last, FIELDS), acts(year - 1, `${year - 1}${last.slice(4)}`, BEFORE_FIELDS)]);
  if (!Array.isArray(list)) return down();
  // Watts only for riders who have them everywhere or chose them: the rest know their training by heart rate.
  const watts = athlete?.hasMeter !== false && !(athlete?.rideBy === "hr" && !athlete?.meterIn);
  const y = yearStats(list, year, today, { before, watts });
  if (!y) return answer({ error: `There isn't enough training in Intervals.icu for ${year} to look back on yet.` });
  const b = y.best;
  const streams = b?.id ? await withTimeout(intervals(owner.cred, `/activity/${encodeURIComponent(b.id)}/streams?types=${b.ftp ? "watts," : ""}heartrate`), 8000, "best day").catch(() => null) : null;
  const cards = yearCards(y, yearType(list, y, today, watts), b && dayGraph(streams, b.ftp, (p) => zoneIn(p, "ride")));
  if (year === recapYear(today)) await sawYear(env, year).catch(() => {});
  return answer({ cards: cards.map((c) => ({ ...c, say: cardText(c) })) });
}

/** The player. The year on offer goes back to Progress, the others to Past years (or to where the rider came from). */
export function yearPage({ base }: { base: string }, year: number, today: string) {
  const now = year === recapYear(today), back = now ? `${base}/progress` : `${base}/year`;
  return wattsPage(
    base,
    `Your ${year}`,
    <>
      <a class="back" href={back}>
        {now ? "← Progress" : "← Past years"}
      </a>
      <h1>Your {year}</h1>
      <dialog id="yr" aria-label={`Your ${year}`} data-year={String(year)} data-src={`${base}/year/${year}/cards`}>
        <div class="yrstage">
          <button type="button" class="yrgo" id="yrprev" aria-label="Previous card" disabled>
            ‹
          </button>
          <div class="yrcard" id="yrcard" tabindex={-1}>
            <canvas id="yrcv" width="540" height="960" aria-hidden="true"></canvas>
            <div class="yrsegs" id="yrsegs" aria-hidden="true"></div>
            <a class="yrx" id="yrx" href={back} aria-label="Close">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true">
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </a>
            <div class="yrfail" id="yrfail" hidden>
              <p role="alert"></p>
              <button type="button" class="small" id="yrretry">
                Try again
              </button>
            </div>
          </div>
          <button type="button" class="yrgo" id="yrnext" aria-label="Next card" disabled>
            ›
          </button>
        </div>
        <div class="yrbar">
          <span id="yrmsg" role="status" aria-live="polite"></span>
          <button type="button" class="ghost small" id="yragain" hidden>
            Again
          </button>
          <button type="button" class="small" id="yrsave" disabled>
            Save
          </button>
          <button type="button" class="small" id="yrshare" disabled hidden>
            Share
          </button>
        </div>
        <p class="sr" id="yrsay" aria-live="polite"></p>
      </dialog>
      <script dangerouslySetInnerHTML={{ __html: YEAR_JS }} />
    </>,
    { active: "/progress" }
  );
}

// ---- past years ----

export interface PastYear {
  year: number;
  sessions: number;
  hours: number;
  km: number;
}
/** The finished years with enough training to have cards, newest first. Counts the same sessions as yearStats. */
export function pastYears(list: any, today: string): PastYear[] {
  const now = Number(today.slice(0, 4)), years = new Map<number, PastYear>();
  for (const a of Array.isArray(list) ? list : []) {
    const year = Number(String(a?.start_date_local || "").slice(0, 4)), h = (Number(a?.moving_time) || 0) / 3600;
    if (!(year >= 2000 && year < now) || h <= 0) continue;
    const y = years.get(year) || { year, sessions: 0, hours: 0, km: 0 };
    y.sessions++;
    y.hours += h;
    if (isRide(a) || isRun(a)) y.km += (Number(a.distance) || 0) / 1000;
    years.set(year, y);
  }
  return [...years.values()].filter((y) => y.sessions >= MIN_SESSIONS).sort((a, b) => b.year - a.year);
}

export async function pastYearsPage({ base, owner }: any, today: string) {
  const list = owner ? await intervals(owner.cred, `/athlete/0/activities?oldest=2000-01-01&newest=${Number(today.slice(0, 4)) - 1}-12-31&fields=type,start_date_local,moving_time,distance`).catch(() => null) : null;
  const years = pastYears(list, today);
  return wattsPage(
    base,
    "Past years",
    <div class="tday">
      <a class="back" href={`${base}/progress`}>
        ← Progress
      </a>
      <h1>Past years</h1>
      {years.length ? (
        years.map((y) => (
          <ActRow title={String(y.year)} sub={[`${num(y.hours)} h`, ...(y.km >= 1 ? [`${num(y.km)} km`] : []), `${num(y.sessions)} sessions`].join(" · ")} button="Open" label={`Open your ${y.year}`} href={`${base}/year/${y.year}`} />
        ))
      ) : (
        <p class="note">{list ? "No past years yet. Each year shows up here once it's over, if Intervals.icu has training from it." : "Intervals.icu couldn't be reached. Try again in a minute."}</p>
      )}
    </div>,
    { active: "/progress" }
  );
}

/** The rows on Progress: the year on offer in December and January, and the past years all year round. */
export const YearRow = ({ base, today }: { base: string; today: string }) => {
  const y = recapYear(today);
  return (
    <>
      {y ? <ActRow title={`Your ${y}`} sub="Your year as a story, and what type of athlete you were." button="Open" label={`Open your ${y}`} href={`${base}/year/${y}`} /> : null}
      <ActRow title="Past years" sub="Look back on any earlier year." button="Open" label="Open past years" href={`${base}/year`} />
    </>
  );
};
