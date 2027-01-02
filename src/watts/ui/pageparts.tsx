// Parts several pages share: the card at the top, its numbers, folding rows, the check-in, the week.

import { flatten, workoutById, aboutFor, stepCount } from "../workouts/workouts.js";
import { FEELINGS, isStrengthDay, sessionsOn } from "../plan/adapt.js";
import { addDays } from "../../util.js";
import { gymDone, gymOn } from "../strength/gym.js";
import { SportIcon, type SportSign } from "../workouts/sporticon.js";
import { sportOf } from "../workouts/sport.js";
import { isTimeOff } from "../plan/season.js";
import { dayLabel } from "../days.js";
import { ScoreBadge, FuelNote, TssTip } from "./cards.js";
import { longDur, StepRows } from "../workouts/graph.js";
import type { Child } from "../../jsx.js";
import { PHASES, weekLoad, weekTime } from "../plan/plan.js";
import { fuelFor } from "../workouts/fuel.js";
import { SLEPT } from "../readiness/wear.js";

/** The morning check-in. sleep: also ask how they slept. */
export const CheckinForm = ({
  base,
  c,
  busy,
  sleep = false,
}: {
  base: string;
  c: any;
  busy?: string;
  sleep?: boolean;
}) => (
  <form
    method="post"
    action={`${base}/checkin`}
    id="checkin"
    class={`checkin${Number(c?.feel) >= 1 ? "" : " unset"}`}
    data-busy={busy}
  >
    {sleep ? (
      <fieldset class="slept">
        <legend class="note">How did you sleep?</legend>
        <div class="figseg">
          {Object.entries(SLEPT).map(([v, t]) => (
            <label>
              <input type="radio" name="slept" value={v} checked={String(c?.slept) === v} onchange={SLEPT_JS} />
              <span>{t}</span>
            </label>
          ))}
        </div>
      </fieldset>
    ) : null}
    <FeelSlider feel={c?.feel} />
    <label class="sick">
      <input
        type="checkbox"
        role="switch"
        name="sick"
        value="1"
        checked={!!c?.sick}
        onchange="this.form.requestSubmit()"
      />{" "}
      Sick or injured
    </label>
  </form>
);

// ---------- the big view ----------

/** The top of a view: a small line, the title as big as it gets, one sentence, and a figure on the right. */
export const Hero = ({
  eyebrow,
  title,
  href,
  side = null,
  children,
}: {
  eyebrow: Child;
  title: Child;
  href?: string;
  side?: Child;
  children?: Child;
}) => (
  <div class="hero">
    <div>
      <p class="eyebrow">{eyebrow}</p>
      <h1>{href ? <a href={href}>{title}</a> : title}</h1>
      {children}
    </div>
    {side}
  </div>
);
/** The row of figures under the graph: [value, label, colour class]. */
export const HeroStats = ({ items }: { items: ([Child, Child, string?] | null)[] }) => (
  <dl class="herostats">
    {items
      .filter((x) => !!x)
      .map(([v, k, cls]) => (
        <div>
          <dt>{k}</dt>
          <dd class={cls || undefined}>{v}</dd>
        </div>
      ))}
  </dl>
);
/** The name under a number of a workout: TSS says what it is when tapped. */
export const statName = (name: string): Child =>
  name === "TSS" ? (
    <>
      TSS
      <TssTip />
    </>
  ) : (
    name
  );
/** A row that opens: its name left, a short fact right. */
export const Fold = ({
  name,
  hint,
  open = false,
  children,
}: {
  name: string;
  hint?: Child;
  open?: boolean;
  children: Child;
}) => (
  <details class="stepsx" open={open}>
    <summary>
      <span>{name}</span>
      {hint ? <em>{hint}</em> : null}
    </summary>
    {children}
  </details>
);
/** The planned workout's rows: what it is and its steps, and what to eat. */
export const WorkoutFolds = ({
  w,
  units,
  about = true,
  fuel = true,
}: {
  w: any;
  units: any;
  about?: boolean;
  fuel?: boolean;
}) => {
  const f = fuel && fuelFor(w);
  return (
    <>
      <Fold name="Workout steps" hint={`${stepCount(w.steps, units)} steps`}>
        {about && w.about ? <p class="note m-0">{aboutFor(w, units)}</p> : null}
        <StepRows steps={w.steps} units={units} sport={w.sport} />
      </Fold>
      {f ? (
        <Fold name="Fuel" hint={f.per ? `${f.per} carbs` : "Drink"}>
          <FuelNote w={w} />
        </Fold>
      ) : null}
    </>
  );
};

/** "This week" with its phase, time and load, and a bar per day (Today and the Plan page). */
export const ThisWeek = ({
  plan,
  week,
  today,
  base,
  U,
}: {
  plan: any;
  week: any;
  today: string;
  base: string;
  U: any;
}) => (
  <>
    <h2>
      This week{" "}
      <span class="muted">
        · {PHASES[week.phase].name}
        {week.recovery ? " (recovery week)" : ""} · {longDur(weekTime(week))} ·{" "}
        <span class="whitespace-nowrap">
          {weekLoad(week)} TSS
          <TssTip />
        </span>
        {doneLine(week)}
      </span>
    </h2>
    <WeekBars plan={plan} week={week} today={today} base={base} U={U} />
  </>
);

// "· done 53 min, 32 TSS" next to the week's planned time and load, once something is done.
export function doneLine(week: any) {
  const done = week.sessions.filter((s: any) => s.status === "done" && s.actual);
  if (!done.length) return "";
  const t = done.reduce((a: any, s: any) => a + (s.actual.time || 0), 0),
    l = done.reduce((a: any, s: any) => a + (s.actual.load || 0), 0);
  return ` · done ${longDur(t)}, ${l} TSS`;
}

function FeelSlider({ feel }: { feel?: number | null }) {
  const set = Number(feel) >= 1 && Number(feel) <= 5;
  const v = set ? String(feel) : "3";
  return (
    <>
      <div class="ckhead">
        <span class="note">How do you feel?</span>
        <b class="ckval" style={set ? `color:${FEEL_COLOR[v]}` : undefined}>
          {set ? `${FEELINGS[v]} · ${v}/5` : "Slide to pick"}
        </b>
      </div>
      <input type="hidden" name="set" value={set ? "1" : "0"} />
      <input
        type="range"
        class="feelrange"
        name="feel"
        min="1"
        max="5"
        step="1"
        value={v}
        aria-label="How do you feel"
        style={set ? `--thumb:${FEEL_COLOR[v]}` : undefined}
        oninput={FEEL_JS}
        onchange="this.form.requestSubmit()"
      />
      <div class="ckticks">
        {["1", "2", "3", "4", "5"].map((k) => (
          <button type="submit" name="pick" value={k} class={set && k === v ? "on" : undefined}>
            {FEELINGS[k]}
          </button>
        ))}
      </div>
    </>
  );
}

// How they slept, for riders without a watch (wear.tsx). It's asked before the feel, so on its own it doesn't save yet:
// saving works out the day again. Once the feel is in, a change here saves at once.
const SLEPT_JS = "if(this.form.elements.set.value==='1'||this.form.elements.sick.checked)this.form.requestSubmit()";

/** The week's seven days: what each holds, its load, main zone and whether it's done. */
export const weekDays = (plan: any, week: any, U: any) =>
  Array.from({ length: 7 }, (_, i) => {
    const d = addDays(week.start, i);
    const s = week.sessions.find((x: any) => x.date === d);
    const off = s?.status === "skipped"; // a rest day now: shown as rest, not as the ride
    const w = s && !off ? workoutById(s.workoutId) : null;
    const run = plan.runs?.[d],
      lifted = plan.lifts?.[d];
    const lift = isStrengthDay(plan, d) || !!lifted;
    const gym = gymOn(plan, d),
      planned = gym.find((x) => x.s.kind === "strength")?.e.min || 0;
    const mob = off && s.instead ? gym.find((x) => x.s.kind === "mobility" && !x.s.physio) : null; // in the workout's place
    const load = w ? (s.status === "done" && s.actual?.load) || w.tss : lifted?.load || run?.load || (lift ? 25 : 0);
    const main =
      w?.name ||
      (lift ? gym.find((x) => x.s.kind === "strength")?.s.n || "Strength" : run ? "Run" : mob?.s.n || "Rest");
    const secs = w
      ? (s.status === "done" && s.actual?.time) || w.duration
      : lifted?.time || run?.time || (planned || (mob && !lift ? mob.e.min : 0)) * 60;
    // What else the day holds: strength beside a ride, a run, physio, commutes.
    const more = [
      w && lift ? "Strength" : null,
      run && (w || lift) ? "Run" : null,
      ...gym.filter((x) => x.s.kind === "mobility" && (x !== mob || lift || run)).map((x) => x.s.n),
      ...sessionsOn(plan, d)
        .filter((x) => (x.kind === "other" || x.kind === "ride") && x.id !== lifted?.id)
        .map((x) => (x.kind === "ride" ? (x.commute ? "Commute" : "Ride") : String(x.name || "Other"))),
    ].filter(Boolean);
    const done = w ? s.status === "done" : !!(lifted || run || gymDone(plan, d) || mob?.e.done);
    const missed = !!w && s.status === "missed";
    const sign: SportSign | null = w
      ? sportOf(w)
      : lift
        ? "strength"
        : run
          ? "run"
          : mob
            ? "mobility"
            : isTimeOff(plan, d)
              ? null
              : "rest";
    return {
      d,
      sign,
      s,
      w,
      off,
      load,
      main,
      secs,
      more,
      done,
      missed,
      rest: !w && !lift && !run && !mob,
      z: w ? barZone(w, U(w)) : 0,
    };
  });
/** How tall a day's bar is, in % of the tallest. */
export const barHeights = (days: { load: number }[]) => {
  const top = Math.max(60, ...days.map((x) => x.load));
  return days.map((x) => Math.max(12, Math.round((x.load / top) * 100)));
};

function WeekBars({ plan, week, today, base, U }: { plan: any; week: any; today: string; base: string; U: any }) {
  const days = weekDays(plan, week, U),
    tall = barHeights(days);
  return (
    <div class="wbars">
      {days.map((x, i) => (
        <a
          class={`${x.d === today ? "today" : x.d < today ? "past" : ""}${x.missed ? " missed" : ""}`}
          href={`${base}/day/${x.d}`}
          aria-label={`${dayLabel(x.d)}: ${x.main}${x.more.length ? ` and ${x.more.join(", ")}` : ""}${x.done ? ", done" : x.missed ? ", missed" : ""}${x.off ? `. Skipped ${workoutById(x.s.workoutId).name}` : ""}`}
        >
          <span class="wb">
            <i class={x.rest ? "rest" : x.z ? `z${x.z}` : "gym"} style={x.rest ? undefined : `height:${tall[i]}%`}></i>
          </span>
          <span class="ws">
            <SportIcon s={x.sign} />
          </span>
          <b>
            {dayLabel(x.d, { weekday: "short" })}
            <small>{Number(x.d.slice(8))}</small>
          </b>
          <span class={`wm${!x.done && !x.missed && (x.rest || !x.secs) ? " dup" : ""}`}>
            {x.done ? (
              <i class="mk ok" title="Done">
                ✓
              </i>
            ) : x.missed ? (
              <i class="mk miss" title="Missed">
                ✕
              </i>
            ) : x.rest ? (
              "Rest"
            ) : x.secs ? (
              tight(x.secs)
            ) : (
              "Gym"
            )}
            {x.w && x.done ? <ScoreBadge s={x.s} /> : null}
          </span>
          <span class="wn">{x.main}</span>
          {x.more.length ? (
            <span class="wx" title={x.more.join(", ")}>
              +{x.more.length}
            </span>
          ) : null}
        </a>
      ))}
    </div>
  );
}

// Check-in feel as a 1-5 slider (PR: check-in slider). Lifting the finger saves it (change event); the words under
// it are submit buttons (name "pick"), so a tap jumps there, which iOS Safari's slider track can't do, and they work
// without JS. Before a check-in the thumb sits on OK, greyed, and "set" stays 0 so the Sick toggle doesn't save OK.
const FEEL_COLOR: Record<string, string> = {
  1: "var(--z6)",
  2: "var(--z5)",
  3: "var(--z4)",
  4: "var(--z3)",
  5: "var(--accent)",
};

const FEEL_JS = `
var f = this.form,
  v = this.value,
  w = ${JSON.stringify(FEELINGS)},
  c = ${JSON.stringify(FEEL_COLOR)};
f.classList.remove("unset");
f.elements.set.value = "1";
var o = f.querySelector(".ckval");
o.textContent = w[v] + " · " + v + "/5";
o.style.color = c[v];
this.style.setProperty("--thumb", c[v]);
f.querySelectorAll(".ckticks button").forEach(function (b) {
  b.classList.toggle("on", b.value === v);
});
`;

// The week as seven bars: as tall as the day's load, in the colour of its main zone. Past days fade, their marks don't.
const barZone = (w: any, u: any) => {
  const segs = flatten(w.steps),
    work = segs.filter((x: any) => x.p != null && x.p > u.work);
  const t: Record<number, number> = {};
  for (const x of (work.length ? work : segs) as any[]) {
    const z = u.zoneOf(x.p != null ? x.p : (x.from + x.to) / 2);
    t[z] = (t[z] || 0) + x.d;
  }
  return Number(Object.entries(t).sort((a, b) => b[1] - a[1])[0]?.[0] || 2);
};

export const tight = (secs: number) => {
  const m = Math.round(secs / 60);
  return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h${m % 60 ? String(m % 60).padStart(2, "0") : ""}`;
};

/** One choice in a form. */
export const Radio = ({
  name,
  value,
  label,
  checked,
  hint = "",
}: {
  name: string;
  value: string;
  label: string;
  checked: boolean;
  hint?: string;
}) => (
  <label class="opt">
    <input type="radio" name={name} value={value} checked={checked} />
    <span>
      <b>{label}</b>
      {hint ? <small>{hint}</small> : null}
    </span>
  </label>
);
