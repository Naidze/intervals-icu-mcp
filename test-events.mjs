// Tests for the event search on the goal page (src/watts/events.ts, eventsearch.tsx), with made-up answers.
import { eventQuery, eventsAnswer, focusOf, fromRunSignup, hasEvents, kmOf } from "./src/watts/events.js";
import { newPlanPage } from "./src/watts/planpages.js";
import { firstEventDay, lastEventDay } from "./src/watts/plan.js";

let n = 0;
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } n++; };
const TODAY = "2026-12-28", MIN = firstEventDay(TODAY), MAX = lastEventDay(TODAY);
const ask = (o) => eventQuery(new URLSearchParams(o), TODAY);

// ---- only days a plan can reach ----
assert(ask({}).from === MIN && ask({}).to === MAX, "without dates: all a plan can reach");
assert(ask({ from: "2020-01-01", to: "2030-01-01" }).from === MIN && ask({ from: "2020-01-01", to: "2030-01-01" }).to === MAX, "dates outside are brought in");
assert(ask({ from: "2027-04-01", to: "2027-03-01" }).from === "2027-03-01", "dates the wrong way round are turned");
assert(ask({ from: "x" }).from === MIN && ask({ country: "Lithuania" }).country === "" && ask({ country: "lt" }).country === "LT" && ask({ sport: "swim" }).sport === "ride", "what isn't valid is left out");

// ---- distances ----
for (const [t, km] of [["5K", 5], ["10 km", 10], ["Half Marathon", 21.1], ["Marathon", 42.2], ["13.1 Miles", 21.1], ["Relay", null], ["1 Mile", 1.6]]) assert(km == null ? kmOf(t) == null : Math.abs(kmOf(t) - km) < 0.1, t);
assert(focusOf(["26.2 Miles", "5K", "8K"]).join() === "5k,marathon", "the plan's own distances");

// ---- answers ----
const race = (o, events = []) => ({ race: { race_id: 1, name: "Spring Run", next_date: "03/14/2027", is_draft_race: "F", is_private_race: "F", url: "https://runsignup.com/Race/1", address: { city: "Austin", state: "TX", country_code: "US" }, events, ...o } });
const ev = (distance, start_time = "3/14/2027 08:00", event_type = "running_race") => ({ distance, start_time, event_type });
const q = ask({ sport: "run" }), one = (r) => fromRunSignup({ races: [r] }, q);
const [f] = one(race({}, [ev("Half Marathon"), ev("5K"), ev("10K", "3/15/2026 08:00"), ev("30K", "3/14/2027 08:00", "bike_ride")]));
assert(f.date === "2027-03-14" && f.place === "Austin, TX, US" && f.distances.join() === "Half Marathon,5K" && f.focus.join() === "5k,half", "a race: this year's distances of its sport");
for (const [o, m] of [[{ next_date: "12/30/2026" }, "too soon"], [{ next_date: "12/30/2027" }, "too far away"], [{ next_date: null }, "no date"], [{ is_draft_race: "T" }, "a draft"], [{ is_private_race: "T" }, "private"], [{ url: "javascript:alert(1)" }, "a link that isn't one"]]) assert(!one(race(o)).length, `left out: ${m}`);

// ---- the search ----
const env = { RUNSIGNUP_TOKEN: "t", RUNSIGNUP_SECRET: "s" }, calls = [];
let status = 200;
globalThis.fetch = async (url, init) => (calls.push([new URL(url), init]), new Response(status === 200 ? JSON.stringify({ races: [race({})] }) : "no", { status }));
const search = async (o, e = env) => { const r = await eventsAnswer(e, new URLSearchParams(o), TODAY); return [r.status, await r.json()]; };
{
  const [s, a] = await search({ sport: "run", name: "spring", country: "US", city: "Austin" });
  assert(s === 200 && a.events.length === 1 && !a.more, "the same event under more than one kind is shown once");
  const p = calls[0][0].searchParams;
  assert(p.get("name") === "spring" && p.get("country") === "US" && p.get("city") === "Austin" && p.get("start_date") === MIN && p.get("end_date") === MAX, "the filters are passed on");
  assert(calls[0][1].headers["X-RSU-API-REG-SECRET"] === "s" && !calls[0][0].href.includes("SECRET"), "the secret is in the header");
  status = 403;
  const [bad, b] = await search({ sport: "ride" });
  assert(bad === 502 && b.error && !JSON.stringify(b).includes("403"), "a source that doesn't answer is said plainly");
}
assert((await search({}, {}))[0] === 404 && !hasEvents({ RUNSIGNUP_TOKEN: "t" }), "not set up: no search");

// ---- the goal page ----
const page = (sources) => newPlanPage("", TODAY, "", null, null, false, null, null, false, null, sources).text();
const html = await page([{ name: "RunSignup", site: "https://runsignup.com/" }]);
const panel = html.match(/<details class="evfind"[\s\S]*?<\/details>/)[0];
assert(!/\sname="/.test(panel) && panel.includes(`min="${MIN}"`) && panel.includes(`max="${MAX}"`) && panel.includes(">Lithuania<"), "the search's fields aren't sent with the goal, and its dates end with the longest plan");
assert(!(await page([])).includes('id="evfind"'), "without a source the page is as before");
console.log(`all ${n} event search tests passed`);
