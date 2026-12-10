// The workout library (/workouts) and one workout (/workouts/<id>), as JSX with Tailwind.

import { DATE_RE, addDays } from "../util.js";
import { PowerGraph, StepRows, ZoneLegend, longDur, summaryLine } from "./graph.js";
import type { Child } from "./jsx.js";
import { trainPage } from "./layout.js";
import { dayLabel } from "./planpages.js";
import { fmtPace, paceAt, sportOf, unitsOf } from "./sport.js";
import { categoriesFor, flatten, libraryFor } from "./workouts.js";
import type { Plan, Step, Workout } from "../types.js";

interface PageCtx {
  base: string;
  url: URL;
  owner: unknown;
  athlete?: { timezone?: string } | null;
  ftp: number | null;
  thr?: any;
}

/** "Pick your account first" note for a rider who hasn't picked an Intervals.icu account yet. */
export const NeedOwner = ({ base }: { base: string }) => (
  <div class="flash">
    Pick which Intervals.icu account to train with in <a href={`${base}/settings`}>Settings</a>.
  </div>
);


const LENGTHS: [string, string, number, number][] = [
  ["short", "Under 50 min", 0, 50],
  ["medium", "50-75 min", 50, 76],
  ["long", "75-120 min", 76, 121],
  ["xl", "Over 2 h", 121, 1e9],
];

// A row of filter chips (the one picked has aria-current); `small` is the tighter second row (lengths) that sits closer to the row above.
const Chips = ({ small = false, children }: { small?: boolean; children: Child }) => (
  <div class={`flex flex-wrap gap-1.5 mx-0 mb-4 ${small ? "-mt-2" : "mt-0"}`}>{children}</div>
);
const Chip = ({ href, on, small = false, children }: { href: string; on: boolean; small?: boolean; children: Child }) => (
  <a
    href={href}
    class={`no-underline font-[550] rounded-full border border-solid ${small ? "text-[12px] py-[3px] px-2.5" : "text-[13px] py-[5px] px-3"} ${
      on ? "bg-ink text-bg border-ink" : "bg-card text-muted border-line"
    }`}
    data-chip=""
    aria-current={on ? "page" : undefined}
  >
    {children}
  </a>
);

// Search text: lower case, "×" typed as "x", accents and punctuation dropped, so "2x20" finds "Tempo 2×20".
const fold = (t: string) =>
  t
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/×/g, "x")
    .replace(/[^a-z0-9%.\- ]+/g, " ");
const words = (t: string) => fold(t).split(/\s+/).filter(Boolean);
// What a card can be found by: its name, its type and what it's about.
const haystack = (w: any, cats: { id: string; name: string }[]) => fold(`${w.name} ${cats.find((c) => c.id === w.cat)?.name || ""} ${w.about || ""}`);
// A card matches when every word typed is somewhere in its text.
const matches = (hay: string, ws: string[]) => ws.every((x) => hay.includes(x));

// Filters the cards as the rider types (after a short pause), keeps ?q= in the address and the chip links, no reload.
const SEARCH_JS = `(function(){var f=document.getElementById("wkq");if(!f)return;var i=f.querySelector("input[name=q]"),cards=[].slice.call(document.querySelectorAll("a.wk[data-q]")),n=document.getElementById("wkn"),e=document.getElementById("wke"),x=f.querySelector(".wkx"),t;
function fold(s){return s.normalize("NFD").replace(/[\\u0300-\\u036f]/g,"").toLowerCase().replace(/\\u00d7/g,"x").replace(/[^a-z0-9%.\\- ]+/g," ")}
function run(){var v=i.value.trim(),ws=fold(v).split(/\\s+/).filter(Boolean),k=0;cards.forEach(function(c){var h=c.getAttribute("data-q"),ok=ws.every(function(w){return h.indexOf(w)>=0});c.hidden=!ok;if(ok)k++});
n.textContent=k+" workout"+(k===1?"":"s");e.hidden=k>0;e.textContent=v?"Nothing matches \u201c"+v+"\u201d.":"Nothing matches. Try another length.";x.hidden=!v;
var u=new URL(location.href);v?u.searchParams.set("q",v):u.searchParams.delete("q");history.replaceState(null,"",u);
document.querySelectorAll("a[data-chip]").forEach(function(a){var h=new URL(a.href);v?h.searchParams.set("q",v):h.searchParams.delete("q");a.href=h.pathname+h.search})}
i.addEventListener("input",function(){clearTimeout(t);t=setTimeout(run,200)});
f.addEventListener("submit",function(ev){ev.preventDefault();clearTimeout(t);run();i.blur()});
x.addEventListener("click",function(){i.value="";run();i.focus()})})()`;

export function libraryPage({ base, url, owner, ftp, thr = ftp }: PageCtx) {
  const U = unitsOf(thr);
  const sport = url.searchParams.get("s") === "run" ? "run" : "ride";
  const cats = categoriesFor(sport);
  const c = url.searchParams.get("c") || "";
  const cat = cats.find((x) => x.id === c);
  const len = LENGTHS.find((x) => x[0] === url.searchParams.get("d"));
  const forDay = DATE_RE.test(url.searchParams.get("for") || "") ? url.searchParams.get("for") : "";
  const lib = libraryFor(sport);
  const list: { w: any; hay: string }[] = lib
    .filter((w: any) => (!cat || w.cat === cat.id) && (!len || (w.duration / 60 >= len[2] && w.duration / 60 < len[3])))
    .sort((a: any, b: any) => (cat ? a.level - b.level || a.duration - b.duration : 0))
    .map((w: any) => ({ w, hay: haystack(w, cats) }));
  // Every card for the picked chips is sent; the ones that don't match the search are hidden, so typing can bring them back without a reload.
  const search = (url.searchParams.get("q") || "").trim().slice(0, 60);
  const ws = words(search);
  const shown = list.filter((x: { hay: string }) => matches(x.hay, ws)).length;
  const q = (cc?: string, dd?: string, ss = sport) => {
    const p = new URLSearchParams();
    if (ss === "run") p.set("s", "run");
    if (cc) p.set("c", cc);
    if (dd) p.set("d", dd);
    if (forDay) p.set("for", forDay);
    if (search) p.set("q", search);
    const t = p.toString();
    return `${base}/workouts${t ? "?" + t : ""}`;
  };
  const sub = cat
    ? cat.blurb
    : sport === "run"
      ? `${lib.length} structured runs, from easy jogs to fast reps. Pace is in % of your threshold pace${thr?.pace ? ` (${fmtPace(paceAt(100, thr.pace))}/km)` : ""}.`
      : `${lib.length} structured workouts, from easy spins to sprints. Power is in % of your FTP.`;
  return trainPage(
    base,
    "Workouts",
    <>
      {owner ? null : <NeedOwner base={base} />}
      <h1>Workouts</h1>
      <p class="sub">{sub}</p>
      {sport === "run" && !thr?.pace ? (
        <div class="flash">
          Paces show once Watts Next knows your threshold pace. Set it in Intervals.icu (Settings, Run) or <a href={`${base}/settings#pace`}>in Watts Next settings</a>.
        </div>
      ) : null}
      {forDay ? <div class="flash">Pick a workout for {dayLabel(forDay)}.</div> : null}
      <Chips>
        <Chip href={q("", len?.[0], "ride")} on={sport === "ride"}>Cycling</Chip>
        <Chip href={q("", len?.[0], "run")} on={sport === "run"}>Running</Chip>
      </Chips>
      <form id="wkq" method="get" action={`${base}/workouts`} role="search" class="relative mx-0 mt-0 mb-4 max-w-[420px]">
        {sport === "run" ? <input type="hidden" name="s" value="run" /> : null}
        {cat ? <input type="hidden" name="c" value={cat.id} /> : null}
        {len ? <input type="hidden" name="d" value={len[0]} /> : null}
        {forDay ? <input type="hidden" name="for" value={forDay} /> : null}
        <svg class="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted pointer-events-none" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true">
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" />
        </svg>
        <input
          type="search"
          name="q"
          value={search}
          placeholder={sport === "run" ? "Search runs" : "Search workouts"}
          aria-label="Search workouts"
          autocomplete="off"
          enterkeyhint="search"
          class="!py-2 !pl-9 !pr-9 !rounded-full !bg-card [&::-webkit-search-cancel-button]:appearance-none"
        />
        <button
          type="button"
          class="wkx absolute right-1.5 top-1/2 -translate-y-1/2 !p-0 w-7 h-7 !rounded-full !bg-transparent !text-muted text-[18px] leading-none hover:!text-ink"
          aria-label="Clear search"
          hidden={!search}
        >
          ×
        </button>
      </form>
      <Chips>
        <Chip href={q("", len?.[0])} on={!cat}>All</Chip>
        {cats.map((x) => (
          <Chip href={q(x.id, len?.[0])} on={cat === x}>{x.name}</Chip>
        ))}
      </Chips>
      <Chips small>
        <Chip small href={q(cat?.id, "")} on={!len}>Any length</Chip>
        {LENGTHS.map((x) => (
          <Chip small href={q(cat?.id, x[0])} on={len === x}>{x[1]}</Chip>
        ))}
      </Chips>
      <p class="note" id="wkn">
        {shown} workout{shown === 1 ? "" : "s"}
      </p>
      <div class="grid grid-cols-[repeat(auto-fill,minmax(250px,1fr))] gap-3">
        {list.map(({ w, hay }: { w: any; hay: string }) => (
            <a
              data-q={hay}
              hidden={!matches(hay, ws)}
              class="wk block no-underline bg-card border border-solid border-line rounded-[14px] pt-3.5 px-3.5 pb-2.5 transition-[border-color] duration-150 hover:border-accent"
              href={`${base}/workouts/${w.id}${forDay ? "?for=" + forDay : ""}`}
            >
              <h3 class="text-[15px] m-0 mb-0.5">{w.name}</h3>
              <div class="text-[13px] text-muted mb-2.5">
                {longDur(w.duration)} · {w.tss} TSS · level {w.level}
              </div>
              <PowerGraph steps={w.steps} units={U(w)} compact />
            </a>
          ))}
        <p class="note" id="wke" hidden={shown > 0}>
          {search ? `Nothing matches \u201c${search}\u201d.` : "Nothing matches. Try another length."}
        </p>
      </div>
      <script dangerouslySetInnerHTML={{ __html: SEARCH_JS }} />
    </>,
    { active: "/workouts" }
  );
}

// How far a run comes to at the rider's threshold pace (m/s), in km with one decimal.
const runKm = (w: Workout, speed: number) =>
  Math.round(flatten(w.steps).reduce((m: number, x: any) => m + (x.d * speed * (x.p != null ? x.p : (x.from + x.to) / 2)) / 100, 0) / 100) / 10;

const Stat = ({ value, label }: { value: Child; label: string }) => (
  <div>
    <b>{value}</b>
    <span>{label}</span>
  </div>
);

// A form card with one date field and its button.
// A date and a footer-style row under it: what the button does on the left, one short button on the right.
const DateForm = ({ action, id, label, value, min, max, button, note, children }: { action: string; id: string; label: string; value: string; min: string; max?: string; button: string; note: Child; children?: Child }) => (
  <form class="card" method="post" action={action}>
    {children}
    <label for={id}>{label}</label>
    <input id={id} type="date" name="date" value={value} min={min} max={max} required />
    <div class="cardfoot">
      <span>{note}</span>
      <button class="ghost small" type="submit">
        {button}
      </button>
    </div>
  </form>
);

export function workoutPage({ base, url, owner, ftp, thr = ftp }: PageCtx, w: Workout, today: string, msg = "", plan: Plan | null = null) {
  const U = unitsOf(thr);
  const sent = url.searchParams.get("sent");
  const sport = sportOf(w);
  const cat = categoriesFor(sport).find((c) => c.id === w.cat);
  const forDay = DATE_RE.test(url.searchParams.get("for") || "") ? url.searchParams.get("for") : today;
  return trainPage(
    base,
    w.name,
    <>
      <a class="back" href={`${base}/workouts?${sport === "run" ? "s=run&" : ""}c=${w.cat}`}>
        ← {cat!.name}
      </a>
      {msg ? <div class="flash err">{msg}</div> : sent && DATE_RE.test(sent) ? <div class="flash ok">Added to your Intervals.icu calendar on {dayLabel(sent)}.</div> : null}
      <div class="card">
        <div class="ghead">
          <h2>{w.name}</h2>
          <span>{summaryLine(w, U(w))}</span>
        </div>
        <PowerGraph steps={w.steps} units={U(w)} />
        <ZoneLegend steps={w.steps} units={U(w)} />
        <div class="stats">
          <Stat value={longDur(w.duration)} label="Duration" />
          {sport === "run" && thr?.pace ? <Stat value={`≈ ${runKm(w, thr.pace)} km`} label="Distance" /> : null}
          <Stat value={w.tss} label="Target TSS" />
          <Stat value={(w.if as number).toFixed(2)} label="Intensity" />
          <Stat value={`${w.level}/10`} label="Level" />
        </div>
        <p class="note text-[15px] text-ink">{w.about as string}</p>
        <StepRows steps={w.steps} units={U(w)} />
      </div>
      {plan ? (
        <>
          <h2>Put on my plan</h2>
          <DateForm action={`${base}/plan/put`} id="pd" label="Day" value={forDay!} min={today} max={plan.goal.date} button="Use"
            note={
              <>
                Replaces that day's {sport === "run" ? "workout" : "ride"} in your plan (or adds one on a rest day) and updates your calendar.
                {sport === "run" ? " A run on a cycling plan counts like any other session: it's done when you upload a run that day." : ""}
              </>
            }
          >
            <input type="hidden" name="action" value="set" />
            <input type="hidden" name="workout" value={w.id} />
          </DateForm>
        </>
      ) : null}
      <h2>{plan ? "Or just add it to your calendar" : "Add to your calendar"}</h2>
      {owner ? (
        <>
          <DateForm action={`${base}/workouts/${w.id}/send`} id="d" label="Date" value={today} min={addDays(today, -1)} button="Send"
            note="Sends it to Intervals.icu, which syncs it on to Zwift, Garmin or Wahoo if you connected them there. Sending it again for the same day replaces it."
          />
        </>
      ) : (
        <NeedOwner base={base} />
      )}
    </>,
    { active: "/workouts", status: msg ? 502 : 200 }
  );
}

export const workoutNotFound = (base: string) =>
  trainPage(
    base,
    "Not found",
    <>
      <h1>Workout not found</h1>
      <p class="sub">
        <a href={`${base}/workouts`}>Back to workouts</a>
      </p>
    </>,
    { active: "/workouts", status: 404 }
  );
