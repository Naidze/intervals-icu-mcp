// Running and cycling events to make a plan for: the search on the goal page (eventsearch.tsx). GET /events answers it.
//
// Every place the events come from is a Source below; its answers are turned into the same Found. Only official, public
// event searches belong there. Without a source that is set up the goal page doesn't offer the search.
// Only events a plan can be made for are shown: from firstEventDay to lastEventDay (plan.ts).

import { ask } from "../request.js";
import { DATE_RE } from "../util.js";
import { firstEventDay, lastEventDay } from "./plan.js";
import type { Day, Env } from "../types.js";

export type EventSport = "run" | "ride";
export interface EventQuery { sport: EventSport; name: string; country: string; city: string; from: Day; to: Day }
export interface Found {
  id: string;
  name: string;
  date: Day;
  sport: EventSport;
  place: string;
  /** As the organiser wrote them: "5K", "Half Marathon", "62 mi". */
  distances: string[];
  /** The plan's own distances (RUN_FOCUS) among those, shortest first. */
  focus: string[];
  url: string;
}
interface Source { name: string; site: string; ready: (env: Env) => boolean; find: (env: Env, q: EventQuery) => Promise<Found[]> }

const MOST = 40, KEEP_S = 6 * 3600;

// ---- what was asked for ----
const words = (v: unknown, most: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, most);

/** The search as asked for, its dates kept inside what a plan can reach. */
export function eventQuery(p: URLSearchParams, today: Day): EventQuery {
  const min = firstEventDay(today), max = lastEventDay(today);
  const day = (k: string, none: Day) => {
    const d = p.get(k) || "";
    return !DATE_RE.test(d) ? none : d < min ? min : d > max ? max : d;
  };
  const from = day("from", min), to = day("to", max), country = (p.get("country") || "").toUpperCase();
  return {
    sport: p.get("sport") === "run" ? "run" : "ride",
    name: words(p.get("name"), 80),
    country: /^[A-Z]{2}$/.test(country) ? country : "",
    city: words(p.get("city"), 60),
    from: from <= to ? from : to,
    to: from <= to ? to : from,
  };
}

// ---- distances ----
const UNIT: Record<string, number> = { k: 1, km: 1, kilometer: 1, kilometers: 1, kilometre: 1, kilometres: 1, m: 1.609, mi: 1.609, mile: 1.609, miles: 1.609 };
/** Kilometres of a distance in the organiser's words; null when it says none. */
export function kmOf(text: string): number | null {
  const t = text.toLowerCase();
  if (/half[\s-]*marathon/.test(t)) return 21.1;
  if (/^\s*marathon\s*$/.test(t)) return 42.2;
  const m = t.match(/(\d+(?:[.,]\d+)?)\s*([a-z]+)/);
  return m && UNIT[m[2]] ? Number(m[1].replace(",", ".")) * UNIT[m[2]] : null;
}
const RUNS: [string, number, number][] = [["5k", 4.8, 5.3], ["10k", 9.5, 10.5], ["half", 20.5, 21.7], ["marathon", 41.5, 42.8]];
export const focusOf = (distances: string[]) => {
  const km = distances.map(kmOf);
  return RUNS.filter(([, a, b]) => km.some((x) => x != null && x >= a && x <= b)).map(([k]) => k);
};

const link = (u: unknown) => (/^https:\/\//i.test(String(u || "")) ? String(u) : "");

// ---- RunSignup: https://runsignup.com/API/races/GET ----
// Free. Since 2027 every request says who asks: a token and its secret, made once under API Keys on their site.
const KINDS: Record<EventSport, string[]> = { run: ["running_race", "trail_race", "ultra"], ride: ["bike_ride", "bike_race", "gravel_grinder", "mountain_bike_race"] };
/** "3/14/2027" (with or without a time) → 2027-03-14. */
const usDay = (s: unknown): Day => {
  const m = String(s || "").match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  return m ? `${m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}` : "";
};
export function fromRunSignup(answer: any, q: EventQuery): Found[] {
  return (answer?.races || []).flatMap(({ race: r }: any): Found[] => {
    const date = usDay(r?.next_date), url = link(r?.url);
    if (!r?.name || !url || date < q.from || date > q.to || r.is_draft_race === "T" || r.is_private_race === "T") return [];
    // Only this year's distances of this sport: a race lists earlier years' too.
    const its = (r.events || []).filter((e: any) => KINDS[q.sport].includes(e.event_type) && usDay(e.start_time) === date);
    const distances: string[] = [...new Set<string>(its.map((e: any) => words(e.distance, 24)).filter(Boolean))];
    const a = r.address || {};
    return [{ id: "rsu-" + r.race_id, name: words(r.name, 80), date, sport: q.sport, place: [a.city, a.state, a.country_code].filter(Boolean).map((x) => words(x, 60)).join(", "), distances, focus: q.sport === "run" ? focusOf(distances) : [], url }];
  });
}
const RUNSIGNUP: Source = {
  name: "RunSignup",
  site: "https://runsignup.com/",
  ready: (env) => !!(env.RUNSIGNUP_TOKEN && env.RUNSIGNUP_SECRET),
  async find(env, q) {
    const all = await Promise.all(
      KINDS[q.sport].map(async (kind) => {
        const p = new URLSearchParams({ format: "json", events: "T", event_type: kind, start_date: q.from, end_date: q.to, sort: "date ASC", results_per_page: String(MOST), rsu_api_reg: env.RUNSIGNUP_TOKEN! });
        for (const k of ["name", "country", "city"] as const) if (q[k]) p.set(k, q[k]);
        const { ok, status, text } = await ask("RunSignup", "https://runsignup.com/rest/races?" + p, { headers: { "X-RSU-API-REG-SECRET": env.RUNSIGNUP_SECRET! } }, { ms: 8000 });
        const said = ok ? JSON.parse(text) : null;
        if (!said || said.error) throw new Error(`RunSignup ${status}: ${text.slice(0, 200)}`);
        return fromRunSignup(said, q);
      })
    );
    return all.flat();
  },
};

const SOURCES: Source[] = [RUNSIGNUP];
const ready = (env: Env) => SOURCES.filter((s) => s.ready(env));
export const hasEvents = (env: Env) => ready(env).length > 0;
export const eventSources = (env: Env) => ready(env).map(({ name, site }) => ({ name, site }));

// ---- the search ----
/** The events of every source, soonest first, each once. Throws when no source answered. */
export async function findEvents(env: Env, q: EventQuery): Promise<{ events: Found[]; more: boolean }> {
  const got = await Promise.allSettled(ready(env).map((s) => s.find(env, q)));
  const failed = got.filter((g) => g.status === "rejected");
  for (const g of failed) console.log("Event search:", String(g.reason?.message || g.reason));
  if (failed.length === got.length) throw new Error("No event search answered.");
  const seen = new Set<string>();
  const events = got
    .flatMap((g) => (g.status === "fulfilled" ? g.value : []))
    .filter((e) => {
      const k = `${e.date} ${e.name.toLowerCase()}`;
      return !seen.has(k) && !!seen.add(k);
    })
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.name.localeCompare(b.name)));
  return { events: events.slice(0, MOST), more: events.length > MOST };
}

/** GET /events: the search as JSON. The same search is kept for a few hours, for every rider: it holds nothing about them. */
export async function eventsAnswer(env: Env, params: URLSearchParams, today: Day): Promise<Response> {
  const headers = { "cache-control": "private, max-age=600" };
  const q = eventQuery(params, today);
  if (!hasEvents(env)) return Response.json({ error: "The event search isn't set up." }, { status: 404 });
  const cache = (globalThis as any).caches?.default as Cache | undefined;
  const key = "https://watts-next.cc/_events?" + new URLSearchParams(q as any);
  const kept = await cache?.match(key).catch(() => undefined);
  if (kept) return new Response(kept.body, { headers: { ...headers, "content-type": "application/json" } });
  try {
    const found = await findEvents(env, q);
    await cache?.put(key, Response.json(found, { headers: { "cache-control": `max-age=${KEEP_S}` } })).catch(() => null);
    return Response.json(found, { headers });
  } catch {
    return Response.json({ error: "The event search isn't answering right now. Try again later, or type the event in below." }, { status: 502, headers: { "cache-control": "no-store" } });
  }
}
