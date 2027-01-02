// "Your 2026": the year as a full-screen story to tap through, with cards the size of a phone story to save or share.
//
//   yearstats.ts  the numbers, from Intervals.icu's activities
//   yeartype.ts   the rider type at the end
//   yearcards.ts  what each card says
//   yearstory.ts  the script that draws and plays them
//
// The page itself is only the player and shows at once; it asks /year/<yyyy>/cards for the story. That reads this year's
// and last year's activities and the best day's graph (three requests to Intervals.icu), and saves none of it.
// Links to a year show only where there is enough training for one: watts:years has the list, looked up in the background.
// Past years (/year) lists every finished year with enough training in it, from one request.

import { intervals } from "../../intervals/api.js";
import { addDays } from "../../util.js";
import { isRun } from "../plan/adapt.js";
import { ActRow, wattsPage } from "../ui/layout.js";
import { zoneIn } from "../workouts/sport.js";
import { withTimeout } from "../timeout.js";
import { cardText, yearCards } from "./yearcards.js";
import { BEFORE_FIELDS, FIELDS, MIN_SESSIONS, dayGraph, isRide, recapYear, yearStats } from "./yearstats.js";
import { YEAR_JS } from "./yearstory.js";
import { yearType } from "./yeartype.js";
import type { YearData } from "../phone/apptypes.js";
import type { Env } from "../../types.js";

const num = (v: number) => Math.round(v).toLocaleString("en-GB");

// ---- the story ----

/** Which year's story the rider has opened, or said no to on Today: "2026". */
export const YEAR_KEY = "watts:year";
/** The year Today should bring up, or null. A read that fails counts as seen: better no card than one that won't go. */
export async function newYear(env: Env, today: string): Promise<number | null> {
  const y = recapYear(today);
  if (!y) return null;
  const [seen, years] = await Promise.all([env.USERS.get(YEAR_KEY).catch(() => "9999"), loadYears(env)]);
  return Number(seen) >= y || !years?.list.includes(y) ? null : y;
}
export async function sawYear(env: Env, year: number) {
  if (!(Number(await env.USERS.get(YEAR_KEY)) >= year)) await env.USERS.put(YEAR_KEY, String(year));
}

/** The years with enough training for a story (this one too), newest first, and the day that was looked up. Kept so that
 *  no page waits for Intervals.icu to know which years to link to. */
export const YEARS_KEY = "watts:years";
export interface Years {
  list: number[];
  at: string;
}
export const loadYears = (env: Env): Promise<Years | null> =>
  env.USERS.get<Years>(YEARS_KEY, "json").then(
    (y) => (Array.isArray(y?.list) ? y : null),
    () => null,
  );
/** Whether to look again: weekly (older training can be imported), and daily while the year on offer isn't there yet. */
export function yearsDue(years: Years | null, today: string) {
  const y = recapYear(today);
  return !years || addDays(years.at, 7) <= today || (!!y && !years.list.includes(y) && years.at < today);
}
/** Looks the years up when it's time. Intervals.icu not answering leaves what's stored, and the next visit tries again. */
export async function checkYears(env: Env, owner: any, today: string) {
  if (!yearsDue(await loadYears(env), today)) return;
  const acts = await withTimeout(
    intervals(
      owner.cred,
      `/athlete/0/activities?oldest=2000-01-01&newest=${today}&fields=type,start_date_local,moving_time`,
    ),
    20000,
    "activities",
  ).catch(() => null);
  if (Array.isArray(acts))
    await env.USERS.put(
      YEARS_KEY,
      JSON.stringify({ list: fullYears(acts, Number(today.slice(0, 4))).map((y) => y.year), at: today }),
    );
}

/** The card on Today for every rider with enough training this year, in December and January until the story is opened or turned down. It comes before
 *  any other prompt there, and those wait until it's gone: never two at once. */
export function YearCard({ base, year }: { base: string; year: number }) {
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

/** GET /year/<yyyy>/cards: the story as { cards }, or { error } in words. */
export const yearStory = async (ctx: any, year: number, today: string) =>
  Response.json(await readStory(ctx, year, today), { headers: { "cache-control": "no-store" } });
const DOWN = "Intervals.icu couldn't be reached. Try again in a minute.";
/** few: a year without enough training, which trying again won't change. */
export async function readStory(
  { env, owner, athlete }: any,
  year: number,
  today: string,
): Promise<{ cards: YearData["cards"] } | { error: string; few?: true }> {
  if (!owner) return { error: DOWN };
  const last = today < `${year}-12-31` ? today : `${year}-12-31`;
  const acts = (y: number, to: string, fields: string) =>
    withTimeout(
      intervals(owner.cred, `/athlete/0/activities?oldest=${y}-01-01&newest=${to}&fields=${fields}`),
      20000,
      "activities",
    ).catch(() => null);
  const [list, before] = await Promise.all([
    acts(year, last, FIELDS),
    acts(year - 1, `${year - 1}${last.slice(4)}`, BEFORE_FIELDS),
  ]);
  if (!Array.isArray(list)) return { error: DOWN };
  // Watts only for riders who have them everywhere or chose them: the rest know their training by heart rate.
  const watts = athlete?.hasMeter !== false && !(athlete?.rideBy === "hr" && !athlete?.meterIn);
  const y = yearStats(list, year, today, { before, watts });
  if (!y) return { error: `There's not enough training in Intervals.icu for ${year} to look back on.`, few: true };
  if (year === recapYear(today)) await sawYear(env, year).catch(() => {});
  const b = y.best;
  const streams = b?.id
    ? await withTimeout(
        intervals(owner.cred, `/activity/${encodeURIComponent(b.id)}/streams?types=${b.ftp ? "watts," : ""}heartrate`),
        8000,
        "best day",
      ).catch(() => null)
    : null;
  const cards = yearCards(y, yearType(list, y, today, watts), b && dayGraph(streams, b.ftp, (p) => zoneIn(p, "ride")));
  return { cards: cards.map((c) => ({ ...c, say: cardText(c) })) };
}

/** The player. The year on offer goes back to Progress, the others to Past years (or to where the rider came from). */
export function yearPage({ base }: { base: string }, year: number, today: string) {
  const now = year === recapYear(today),
    back = now ? `${base}/progress` : `${base}/year`;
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
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2.4"
                stroke-linecap="round"
                aria-hidden="true"
              >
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
    { active: "/progress" },
  );
}

// ---- past years ----

export interface PastYear {
  year: number;
  sessions: number;
  hours: number;
  km: number;
}
/** The years up to `last` with enough training to have cards, newest first. Counts the same sessions as yearStats. */
function fullYears(list: any, last: number): PastYear[] {
  const years = new Map<number, PastYear>();
  for (const a of Array.isArray(list) ? list : []) {
    const year = Number(String(a?.start_date_local || "").slice(0, 4)),
      h = (Number(a?.moving_time) || 0) / 3600;
    if (!(year >= 2000 && year <= last) || h <= 0) continue;
    const y = years.get(year) || { year, sessions: 0, hours: 0, km: 0 };
    y.sessions++;
    y.hours += h;
    if (isRide(a) || isRun(a)) y.km += (Number(a.distance) || 0) / 1000;
    years.set(year, y);
  }
  return [...years.values()].filter((y) => y.sessions >= MIN_SESSIONS).sort((a, b) => b.year - a.year);
}
/** The finished ones. */
export const pastYears = (list: any, today: string) => fullYears(list, Number(today.slice(0, 4)) - 1);

/** The past years as rows, or why there are none. */
export async function pastRows({ owner }: any, today: string) {
  const list = owner
    ? await intervals(
        owner.cred,
        `/athlete/0/activities?oldest=2000-01-01&newest=${Number(today.slice(0, 4)) - 1}-12-31&fields=type,start_date_local,moving_time,distance`,
      ).catch(() => null)
    : null;
  return {
    rows: pastYears(list, today).map((y) => ({
      title: String(y.year),
      sub: [`${num(y.hours)} h`, ...(y.km >= 1 ? [`${num(y.km)} km`] : []), `${num(y.sessions)} sessions`].join(" · "),
      button: "Open",
      path: `/year/${y.year}`,
    })),
    none: list
      ? "No past years yet. Each year shows up here once it's over, if Intervals.icu has training from it."
      : DOWN,
  };
}
export async function pastYearsPage(ctx: any, today: string) {
  const { base } = ctx,
    { rows, none } = await pastRows(ctx, today);
  return wattsPage(
    base,
    "Past years",
    <div class="tday">
      <a class="back" href={`${base}/progress`}>
        ← Progress
      </a>
      <h1>Past years</h1>
      {rows.length ? (
        rows.map(({ path, ...x }) => <ActRow {...x} label={`Open your ${x.title}`} href={base + path} />)
      ) : (
        <p class="note">{none}</p>
      )}
    </div>,
    { active: "/progress" },
  );
}

/** The rows on Progress: the year on offer in December and January, and the past years all year round. Each only when
 *  there's enough training behind it. */
export const yearRows = (today: string, years?: Years | null) => {
  const list = years?.list || [],
    y = list.find((x) => x === recapYear(today));
  return [
    ...(y
      ? [
          {
            title: `Your ${y}`,
            sub: "Your year as a story, and what type of athlete you were.",
            button: "Open",
            label: `Open your ${y}`,
            path: `/year/${y}`,
          },
        ]
      : []),
    ...(list.some((x) => x < Number(today.slice(0, 4)))
      ? [
          {
            title: "Past years",
            sub: "Look back on any earlier year.",
            button: "Open",
            label: "Open past years",
            path: "/year",
          },
        ]
      : []),
  ];
};
export const YearRow = ({ base, today, years }: { base: string; today: string; years?: Years | null }) => (
  <>
    {yearRows(today, years).map(({ path, ...x }) => (
      <ActRow {...x} href={base + path} />
    ))}
  </>
);
