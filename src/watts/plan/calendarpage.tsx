// Calendar (/calendar): every workout in one place, done and ahead. The plan's own sessions open a window with what they are; everything else
// on the Intervals.icu calendar (sent from the library, by another app or added there) can be changed or deleted here.
// Rides, runs and workouts outside the plan move to another day by dragging (in the phone app: a button). A month, two weeks,
// a week or a day at a time; what the days hold is worked out in calendardays.ts.

import { PowerGraph } from "../workouts/graph.js";
import { graphData } from "../workouts/graphdata.js";
import { unitsOf } from "../workouts/sport.js";
import { aboutFor, workoutById } from "../workouts/workouts.js";
import { intervals } from "../../intervals/api.js";
import { redirect, DATE_RE, addDays, hm } from "../../util.js";
import type { Day, Env, Plan } from "../../types.js";
import type { CalendarData } from "../phone/apptypes.js";
import { dayLabel, daysBetween, shortDay } from "../days.js";
import { gymOn, slotOf } from "../strength/gym.js";
import type { Child } from "../../jsx.js";
import { logChanges } from "./adapt.js";
import {
  ACTIVITY_FIELDS,
  type CalItem,
  calendarItems,
  dayOf,
  mondayOf,
  nameOf,
  signFor,
  weekTotals,
} from "./calendardays.js";
import { moveSession } from "./manage.js";
import { isRunGoal } from "./methods.js";
import { ActRow, wattsPage } from "../ui/layout.js";
import { allSessions } from "./planweeks.js";
import { SportIcon } from "../workouts/sporticon.js";
import { loadSuggest, saveSuggest } from "../today/suggest.js";
import { loadPlan, savePlan, syncPlan } from "./sync.js";
import { NeedOwner } from "../workouts/workoutpages.js";

const MONTHS = 12; // this month and the next 11
const BACK = 12; // and the ones before

/** Whether a calendar workout is one the plan put there and looks after. One of ours the plan has let go of isn't. */
export function isPlans(plan: Plan | null, e: any): boolean {
  if (!plan) return false;
  const date = dayOf(e),
    sessions = allSessions(plan).filter((s) => s.status !== "skipped");
  if (sessions.some((s) => s.eventId != null && String(s.eventId) === String(e.id))) return true;
  if (Object.values(plan.gym || {}).some((l: any) => l.some((x: any) => x.ev != null && String(x.ev) === String(e.id))))
    return true;
  // Waiting to be deleted by the next sync.
  if ((plan.pendingDeletes || []).some((id: any) => String(id) === String(e.id))) return true;
  const [, kind, on] =
    String(e.external_id || "").match(/^(?:watts|train)-(plan|gym|mobility|physio)-(\d{4}-\d{2}-\d{2})$/) || [];
  if (!kind || on !== date) return false;
  // Sent, but its id isn't known here. With another id known, this one is a leftover.
  if (kind === "plan") return sessions.some((s) => s.date === date && s.eventId == null);
  return gymOn(plan, date).some((x) => (x.s.kind === "strength" ? "gym" : slotOf(x.s)) === kind && x.e.ev == null);
}

const monthAdd = (m: string, n: number) => {
  const d = new Date(m + "-01T12:00:00Z");
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 7);
};
const cleanMonth = (m: unknown, today: Day) => {
  const now = today.slice(0, 7),
    s = String(m || "");
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(s) && s >= monthAdd(now, -BACK) && s <= monthAdd(now, MONTHS - 1) ? s : now;
};
// The views. ?v= is which, with a day of it in ?d=; the month goes by ?m=.
const VIEWS = [
  { id: "month", name: "Month" },
  { id: "two", name: "14 days" },
  { id: "week", name: "Week" },
  { id: "day", name: "Day" },
] as const;
type View = (typeof VIEWS)[number]["id"];
interface Look {
  v: View;
  /** A day in it. */
  d: Day;
}
const isDay = (d: string) => DATE_RE.test(d) && !Number.isNaN(Date.parse(d));
/** What a page's address or a form asks for. */
function lookOf(get: (k: string) => unknown, today: Day): Look {
  const v = VIEWS.find((x) => x.id === get("v"))?.id || "month",
    d = String(get("d") || "");
  if (v !== "month" && isDay(d) && cleanMonth(d.slice(0, 7), today) === d.slice(0, 7)) return { v, d };
  const m = cleanMonth(get("m"), today);
  return { v, d: m === today.slice(0, 7) ? today : m + "-01" };
}
const addressOf = ({ v, d }: Look, today: Day, more: Record<string, string> = {}) => {
  const q = new URLSearchParams({
    ...(v === "month"
      ? d.slice(0, 7) === today.slice(0, 7)
        ? {}
        : { m: d.slice(0, 7) }
      : { v, ...(d === today ? {} : { d }) }),
    ...more,
  }).toString();
  return "/calendar" + (q && "?" + q);
};
/** The days it shows, the first and the last. */
const spanOf = ({ v, d }: Look): [Day, Day] =>
  v === "month"
    ? gridOf(d.slice(0, 7))
    : v === "day"
      ? [d, d]
      : [mondayOf(d), addDays(mondayOf(d), v === "two" ? 13 : 6)];
/** The one before or after; null: there's none. */
function turned({ v, d }: Look, by: 1 | -1, today: Day): Look | null {
  const now = today.slice(0, 7),
    to =
      v === "month"
        ? monthAdd(d.slice(0, 7), by) === now
          ? today
          : monthAdd(d.slice(0, 7), by) + "-01"
        : addDays(d, by * (v === "two" ? 14 : v === "week" ? 7 : 1));
  return to.slice(0, 7) < monthAdd(now, -BACK) || to.slice(0, 7) > monthAdd(now, MONTHS - 1) ? null : { v, d: to };
}
const titleOf = (look: Look) => {
  const [from, to] = spanOf(look);
  return look.v === "month"
    ? dayLabel(look.d, { month: "long", year: "numeric" })
    : look.v === "day"
      ? dayLabel(from, { weekday: "long", day: "numeric", month: "long" })
      : `${shortDay(from)} – ${shortDay(to)}`;
};

/** The whole weeks a month is drawn with, Monday to Sunday. */
const gridOf = (m: string): [Day, Day] => [
  mondayOf(m + "-01"),
  addDays(mondayOf(addDays(monthAdd(m, 1) + "-01", -1)), 6),
];

interface SeenProps {
  look: Look;
  items: CalItem[];
  weeks: CalendarData["weeks"];
  today: Day;
  base: string;
  /** The library, to pick something for a day. */
  library: string;
}
function Head({ look, today, base }: Pick<SeenProps, "look" | "today" | "base">) {
  const arrow = (by: 1 | -1, sign: string) => {
    const to = turned(look, by, today);
    return to ? (
      <a class="btn ghost small" href={base + addressOf(to, today)} aria-label={by < 0 ? "Previous" : "Next"}>
        {sign}
      </a>
    ) : (
      <span></span>
    );
  };
  return (
    <>
      <nav class="wksport calviews" aria-label="View">
        {VIEWS.map((x) => (
          <a href={base + addressOf({ v: x.id, d: look.d }, today)} aria-current={x.id === look.v ? "page" : undefined}>
            {x.name}
          </a>
        ))}
      </nav>
      <div class="calhead">
        {arrow(-1, "‹")}
        <h2>{titleOf(look)}</h2>
        {arrow(1, "›")}
      </div>
    </>
  );
}

const AddTo = ({ d, base, library, children }: { d: Day; base: string; library: string; children?: Child }) => (
  <a class="add" href={`${base}${library}for=${d}`} aria-label={`Add a workout on ${dayLabel(d)}`} draggable="false">
    {children}
  </a>
);

/** A month or two weeks: a row a week, with its hours and TSS. */
function Weeks({ look, items, weeks, today, base, library }: SeenProps) {
  const [start, end] = spanOf(look),
    two = look.v === "two",
    mondays: Day[] = [];
  for (let d = start; d <= end; d = addDays(d, 7)) mondays.push(d);
  return (
    <div class={two ? "cal two" : "cal"} id="cal">
      {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
        <b>{d}</b>
      ))}
      <b class="wk">Week</b>
      {mondays.map((w) => (
        <>
          {[0, 1, 2, 3, 4, 5, 6].map((i) => {
            const d = addDays(w, i);
            return (
              <div
                class={[
                  d === today ? "today" : d < today ? "past" : "",
                  two || d.slice(0, 7) === look.d.slice(0, 7) ? "" : "out",
                ]
                  .filter(Boolean)
                  .join(" ")}
                {...(d >= today ? { "data-day": d } : {})}
              >
                {d >= today ? <AddTo d={d} base={base} library={library} /> : null}
                <span>{Number(d.slice(8))}</span>
                {items
                  .filter((x) => x.date === d)
                  .map((x) => (
                    <Item x={x} base={base} cls="cit">
                      <SportIcon s={x.sign} quiet />
                      <em>{x.name}</em>
                      <Mark x={x} />
                      {two && x.time ? <small>{x.time}</small> : null}
                    </Item>
                  ))}
              </div>
            );
          })}
          <p class="wk" aria-label={weeks[w] ? `Week of ${dayLabel(w)}: ${weeks[w].join(", ")}` : undefined}>
            {(weeks[w] || []).map((x) => (
              <span>{x}</span>
            ))}
          </p>
        </>
      ))}
    </div>
  );
}

/** A week or a day: the days under each other, with everything about their workouts. */
function Days({ look, items, weeks, today, base, library }: SeenProps) {
  const [start, end] = spanOf(look),
    days: Day[] = [],
    week = look.v === "week" && weeks[start];
  for (let d = start; d <= end; d = addDays(d, 1)) days.push(d);
  return (
    <>
      {week ? <p class="calsum">{week.join(" · ")}</p> : null}
      <div class="caldays" id="cal">
        {days.map((d) => {
          const mine = items.filter((x) => x.date === d);
          return (
            <section
              class={d === today ? "today" : d < today ? "past" : undefined}
              {...(d >= today ? { "data-day": d } : {})}
            >
              {look.v === "week" ? (
                <h3>
                  {dayLabel(d, { weekday: "short" })}
                  <span>{Number(d.slice(8))}</span>
                </h3>
              ) : null}
              <div>
                {mine.length ? null : <p class="note">{d < today ? NONE.past : NONE.ahead}</p>}
                {mine.map((x) => (
                  <Item x={x} base={base} cls="cit">
                    <SportIcon s={x.sign} quiet />
                    <span>
                      <b>{x.name}</b>
                      {x.sub ? <small>{x.sub}</small> : null}
                    </span>
                    <Mark x={x} />
                  </Item>
                ))}
              </div>
              {d >= today ? (
                <AddTo d={d} base={base} library={library}>
                  +
                </AddTo>
              ) : null}
            </section>
          );
        })}
      </div>
    </>
  );
}

const Mark = ({ x }: { x: CalItem }) =>
  x.mark ? <i class={x.mark === "done" ? "did" : "did miss"}>{x.mark === "done" ? "✓" : "✕"}</i> : null;

/** A workout: a tap opens its window (BOX_JS), to change it or with what it is. The plan's are links to their day too. */
function Item({ x, base, cls, children }: { x: CalItem; base: string; cls: string; children: Child }) {
  const label = `${dayLabel(x.date)}: ${[x.name, x.time, x.mark, x.own ? "not in your plan" : ""].filter(Boolean).join(", ")}`,
    css = x.own ? cls + " own" : cls,
    href = x.id ? `#w${x.id}` : x.open ? base + x.open : "";
  return href ? (
    <a
      class={css}
      href={href}
      aria-label={label}
      title={x.name}
      data-box={boxOf(x)}
      draggable={x.move ? "true" : "false"}
      {...(x.move ? { "data-move": x.id || x.date, "data-on": x.date } : {})}
    >
      {children}
    </a>
  ) : (
    <i class={css} aria-label={label} title={x.name}>
      {children}
    </i>
  );
}

// A workout dragged to another day: the form below the month is sent with what it was and where it went.
const DRAG_JS = `
(function () {
  var cal = document.getElementById("cal"),
    form = document.getElementById("calmove"),
    chip = null,
    over = null;
  function mark(day) {
    if (over === day) return;
    if (over) over.classList.remove("over");
    over = day;
    if (over) over.classList.add("over");
  }
  function dayOf(e) {
    var day = chip && e.target.closest && e.target.closest("[data-day]");
    return day && day.getAttribute("data-day") !== chip.getAttribute("data-on") ? day : null;
  }
  cal.addEventListener("dragstart", function (e) {
    chip = e.target.closest && e.target.closest("[data-move]");
    if (!chip) return;
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", chip.title);
    chip.classList.add("moving");
  });
  cal.addEventListener("dragover", function (e) {
    var day = dayOf(e);
    mark(day);
    if (day) e.preventDefault();
  });
  cal.addEventListener("dragleave", function (e) {
    if (!cal.contains(e.relatedTarget)) mark(null);
  });
  cal.addEventListener("drop", function (e) {
    var day = dayOf(e);
    if (!day) return;
    e.preventDefault();
    form.elements.what.value = chip.getAttribute("data-move");
    form.elements.date.value = day.getAttribute("data-day");
    form.requestSubmit();
  });
  cal.addEventListener("dragend", function () {
    if (chip) chip.classList.remove("moving");
    chip = null;
    mark(null);
  });
})();
`;

// Two taps to delete: the first asks.
const SURE = "return this.dataset.armed?true:(this.dataset.armed=1,this.textContent='Tap again to delete',false)";

/** The line under a workout's name. */
const subOf = (e: any, ours: string) => {
  const from =
    e.oauth_client_id != null &&
    String(e.oauth_client_id) !== ours &&
    !/^(watts|train)-/.test(String(e.external_id || ""))
      ? "from another app"
      : "";
  return [
    dayLabel(dayOf(e)),
    e.moving_time ? hm(e.moving_time) : "",
    e.icu_training_load ? `${Math.round(e.icu_training_load)} TSS` : "",
    from,
  ]
    .filter(Boolean)
    .join(" · ");
};
const LOCKED = "Your coach put this one on your calendar and keeps it locked.";
const STEPS =
  "A line starting with “-” is a step, like “- 10m 65%”. Change the time or the number to change the workout.";

/** What a window is found by: two of one day can have the same name (a commute there and back). */
const boxOf = (x: CalItem) => (x.id ? "w" + x.id : `p${x.date}-${x.secs}-${x.name.replace(/\W+/g, "-")}`);
/** The line under its name in a window: "Thu 17 Dec · 1h14 · 78 TSS · Done". */
const lineOf = (x: CalItem) => [dayLabel(x.date), x.sub, x.mark === "done" ? "Done" : ""].filter(Boolean).join(" · ");
const CloseBox = () => (
  <button type="button" class="ghost calx" aria-label="Close" onclick="this.parentNode.close()">
    ✕
  </button>
);

/** The window of one of the plan's, or of something done: what it is, another day for it, and the way to its page. */
function SeeBox({ x, base, look, today, thr }: Pick<SeenProps, "look" | "today" | "base"> & { x: CalItem; thr: any }) {
  const id = boxOf(x),
    w = x.workout ? workoutById(x.workout) : null,
    about = w ? aboutFor(w, unitsOf(thr)(w)) : x.about;
  return (
    <dialog class="calbox" id={id} aria-labelledby={"h" + id}>
      <h2 id={"h" + id} tabindex={-1} autofocus>
        <SportIcon s={x.sign} />
        {x.name}
      </h2>
      <p class="note">{lineOf(x)}</p>
      {w ? <PowerGraph steps={w.steps} units={unitsOf(thr)(w)} compact /> : null}
      {about ? <p class="calabout">{about}</p> : null}
      {x.move ? (
        <form method="post" action={`${base}/calendar`} class="calto">
          <input type="hidden" name="do" value="move" />
          <input type="hidden" name="what" value={x.date} />
          <LookFields look={look} />
          <label for={"d" + id}>Move to another day</label>
          <div>
            <input id={"d" + id} type="date" name="date" value={x.date} min={today} required />
            <button type="submit" class="ghost">
              Move
            </button>
          </div>
        </form>
      ) : null}
      <ActRow title="See everything about it" button="Open" label={`Open ${x.name}`} href={base + x.open} />
      <CloseBox />
    </dialog>
  );
}

/** The window to change or delete one that isn't the plan's. */
function EditBox({
  e,
  base,
  look,
  today,
  ours,
  open,
}: Pick<SeenProps, "look" | "today" | "base"> & { e: any; ours: string; open: boolean }) {
  const id = String(e.id);
  return (
    <dialog class="calbox" id={"w" + id} aria-labelledby={"h" + id} {...(open ? { "data-open": "" } : {})}>
      <h2 id={"h" + id} tabindex={-1} autofocus>
        <SportIcon s={signFor(e)} />
        {nameOf(e)}
      </h2>
      <p class="note">{subOf(e, ours)}</p>
      {e.athlete_cannot_edit ? (
        <p>{LOCKED}</p>
      ) : (
        <form method="post" action={`${base}/calendar`} class="caledit">
          <input type="hidden" name="id" value={id} />
          <LookFields look={look} />
          <label for={"d" + id}>Day</label>
          <input id={"d" + id} type="date" name="date" value={dayOf(e)} min={today} required />
          <label for={"n" + id}>Name</label>
          <input id={"n" + id} name="name" value={nameOf(e)} maxlength={200} required />
          <label for={"t" + id}>Steps and notes</label>
          {/* The parser drops a line break right after the tag, so one is put there for it. */}
          <textarea
            id={"t" + id}
            name="text"
            rows={Math.min(10, Math.max(4, String(e.description || "").split("\n").length + 1))}
          >
            {"\n" + String(e.description || "")}
          </textarea>
          <p class="note">{STEPS}</p>
          <div class="calbtns">
            <button type="submit" name="do" value="save">
              Save
            </button>
            <button type="submit" class="ghost danger" name="do" value="delete" formnovalidate onclick={SURE}>
              Delete
            </button>
          </div>
        </form>
      )}
      <CloseBox />
    </dialog>
  );
}
/** So a change comes back to the same view. */
const LookFields = ({ look: { v, d } }: { look: Look }) => (
  <>
    <input type="hidden" name="v" value={v} />
    <input type="hidden" name="d" value={d} />
    <input type="hidden" name="m" value={d.slice(0, 7)} />
  </>
);
// A tap on a workout opens its window (with Ctrl or ⌘ a link stays a link); a tap beside the window closes it. data-open: the one a
// change didn't go through for.
const BOX_JS = `
(function () {
  var cal = document.getElementById("cal"),
    box = document.querySelector("dialog.calbox[data-open]");
  function open(d) {
    d.showModal();
    d.addEventListener("click", function (e) {
      if (e.target === d) d.close();
    });
  }
  cal.addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest("a[data-box]"),
      d = a && document.getElementById(a.getAttribute("data-box"));
    if (!d || e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    open(d);
  });
  if (box) open(box);
})();
`;

const MSG: Record<string, string> = {
  saved: "Saved. It's changed on your Intervals.icu calendar too.",
  deleted: "Deleted from your calendar.",
  moved: "Moved. It's changed on your Intervals.icu calendar too.",
  swapped: "Moved. The workout that was there took its old day.",
  late: "Moved. Intervals.icu couldn't be reached, so your calendar there changes at the next update.",
};
const ERR: Record<string, string> = {
  date: "Pick a day from today on.",
  name: "Give the workout a name.",
  gone: "That workout isn't on your calendar any more.",
  plan: "That workout is part of your plan. Open its day to change it.",
  fit: "It can't go there. Pick a day in your plan, from today on, without a finished workout.",
  send: "Intervals.icu couldn't be reached, so nothing was changed. Try again in a moment.",
};

const DOWN = "Intervals.icu couldn't be reached, so only your plan shows. Try again in a moment.";
const HINT = {
  add: "Tap a day to add a workout.",
  plus: "Tap + to add a workout.",
  drag: "Drag a workout to move it.",
};
/** The library, for the plan's sport; a day goes behind it. */
const libraryOf = (plan: Plan | null) => `/workouts?${plan && isRunGoal(plan.goal) ? "s=run&" : ""}`;
const LEGEND = { plan: "In your plan", own: "Not in your plan" };
const NONE = { past: "Nothing done", ahead: "Nothing planned" };
const ADD = {
  title: "Add a workout",
  text: "Pick one from the library and send it to your calendar.",
  button: "Browse",
  open: "/workouts",
};

/** What these days hold. got: Intervals.icu answered. ahead: what can be changed here. */
async function lookAt({ owner, env }: any, today: Day, spans: [Day, Day][]) {
  const ask = (of: [Day, Day][], what: (from: Day, to: Day) => string) =>
    Promise.all(of.map(([from, to]) => intervals(owner.cred, `/athlete/0/${what(from, to)}`)));
  const [plan, evs, acts] = await Promise.all([
    loadPlan(env),
    owner ? ask(spans, (from, to) => `events?oldest=${from}&newest=${to}&category=WORKOUT`).catch(() => null) : [],
    owner
      ? ask(
          spans.filter(([from]) => from <= today),
          (from, to) => `activities?oldest=${from}&newest=${to < today ? to : today}&fields=${ACTIVITY_FIELDS}`,
        ).catch(() => null)
      : [],
  ]);
  const got = evs && acts,
    others = (got ? evs.flat() : [])
      .filter((e: any) => e?.id != null && e.category === "WORKOUT" && !isPlans(plan, e))
      .sort((a: any, b: any) => String(a.start_date_local).localeCompare(String(b.start_date_local)));
  // Done ones (Intervals.icu paired them with an activity) have nothing left to change.
  const ahead = others.filter((e: any) => dayOf(e) >= today && !e.paired_activity_id);
  const items = spans.flatMap(([from, to]) =>
    calendarItems({ plan, events: others, activities: got ? acts.flat() : null, ahead, from, to, today }),
  );
  return { plan, got: !!got, ahead, items, weeks: got ? weekTotals(items, today) : {} };
}

/** The same for the phone app (GET /api/v1/calendar): this month and the next 11, which it turns itself, and an earlier one it
 *  asks for (m), with the week after it for the 14 days. */
export async function calendarData(ctx: any, today: Day, asked: unknown, message = ""): Promise<CalendarData> {
  const m = cleanMonth(asked, today),
    now = today.slice(0, 7),
    spans: [Day, Day][] = [[gridOf(now)[0], addDays(gridOf(monthAdd(now, MONTHS - 1))[1], 7)]];
  if (m < now) spans.unshift([gridOf(m)[0], [addDays(gridOf(m)[1], 7), addDays(spans[0][0], -1)].sort()[0]]);
  const { plan, got, ahead, items, weeks } = await lookAt(ctx, today, spans),
    ours = String(ctx.env.INTERVALS_CLIENT_ID || "");
  return {
    state: "plan",
    message,
    today,
    month: m,
    first: monthAdd(now, -BACK),
    last: monthAdd(now, MONTHS - 1),
    views: [...VIEWS],
    items: items.map(({ secs, tss, ...x }) => x),
    workouts: Object.fromEntries(
      items
        .filter((x) => x.workout)
        .map(({ workout }) => {
          const w = workoutById(workout),
            u = unitsOf(ctx.thr)(w);
          return [workout, { text: aboutFor(w, u), graph: graphData(w.steps, u) }];
        }),
    ),
    weeks,
    none: NONE,
    hint: HINT.add,
    plus: HINT.plus,
    library: libraryOf(plan),
    ...(plan ? { legend: LEGEND } : {}),
    ...(got ? {} : { trouble: DOWN }),
    list: ahead.map((e: any) => ({
      id: String(e.id),
      date: dayOf(e),
      sign: signFor(e),
      name: nameOf(e),
      sub: subOf(e, ours),
      text: String(e.description || ""),
      ...(e.athlete_cannot_edit ? { locked: LOCKED } : {}),
    })),
    steps: STEPS,
    add: ADD,
  };
}
/** What came of a change, from where the website goes after it. */
export const calendarSays = (q: URLSearchParams) =>
  q.has("ok") ? { message: MSG[q.get("ok")!] } : { error: ERR[q.get("err") || "send"] || ERR.send };

export async function calendarPage(ctx: any, today: Day): Promise<Response> {
  const { base, owner, env, url } = ctx,
    look = lookOf((k) => url.searchParams.get(k), today),
    { plan, got, ahead, items, weeks } = await lookAt(ctx, today, [spanOf(look)]);
  const ok = MSG[url.searchParams.get("ok")],
    err = ERR[url.searchParams.get("err")],
    at = url.searchParams.get("at");
  const seen = { look, items, weeks, today, base, library: libraryOf(plan) };
  return wattsPage(
    base,
    "Calendar",
    <div class="tday">
      <h1>Calendar</h1>
      {owner ? null : <NeedOwner base={base} />}
      {err ? <div class="flash err">{err}</div> : ok ? <div class="flash ok">{ok}</div> : null}
      {got ? null : <div class="flash err">{DOWN}</div>}
      <Head look={look} today={today} base={base} />
      {look.v === "month" || look.v === "two" ? <Weeks {...seen} /> : <Days {...seen} />}
      {plan ? (
        <p class="callegend">
          <span>
            <i></i>
            {LEGEND.plan}
          </span>
          <span>
            <i class="own"></i>
            {LEGEND.own}
          </span>
        </p>
      ) : null}
      <p class="calhint">
        {look.v === "week" || look.v === "day" ? HINT.plus : HINT.add}{" "}
        {look.v === "day" ? null : <span>{HINT.drag}</span>}
      </p>
      <form method="post" action={`${base}/calendar`} id="calmove" hidden>
        <input type="hidden" name="do" value="move" />
        <LookFields look={look} />
        <input type="hidden" name="what" />
        <input type="hidden" name="date" />
      </form>
      {items
        .filter((x) => x.open && !x.id)
        .map((x) => (
          <SeeBox x={x} base={base} look={look} today={today} thr={ctx.thr} />
        ))}
      {ahead.map((e: any) => (
        <EditBox
          e={e}
          base={base}
          look={look}
          today={today}
          ours={String(env.INTERVALS_CLIENT_ID || "")}
          open={!!err && at === String(e.id)}
        />
      ))}
      <script dangerouslySetInnerHTML={{ __html: DRAG_JS + BOX_JS }} />
      <ActRow title={ADD.title} sub={ADD.text} button={ADD.button} label="Browse workouts" href={base + ADD.open} />
    </div>,
    { active: "/calendar" },
  );
}

/** Today's suggestion taken off its day: Today offers to send it again. */
async function forgetSent(env: Env, e: any, today: Day) {
  const on = String(e.external_id || "").match(/^watts-daily-(\d{4}-\d{2}-\d{2})$/)?.[1];
  if (!on) return;
  const st = await loadSuggest(env);
  if (!st.picks[on]?.sent) return;
  st.picks[on].sent = false;
  await saveSuggest(env, st, today);
}

/** One of the plan's rides or runs to another day; with one there, the two swap. Answers with what to say. */
async function movePlans({ owner, env }: any, from: Day, to: Day, today: Day): Promise<Record<string, string>> {
  const plan = await loadPlan(env);
  if (!plan) return { err: "gone" };
  const res = moveSession(plan, from, to, today);
  if (res.error) return { err: "fit" };
  logChanges(plan, [{ date: to, kind: "manual", text: res.text }], today);
  const late = owner
    ? await syncPlan(owner.cred, plan, today).then(
        () => false,
        () => true,
      )
    : false;
  await savePlan(env, plan);
  return { ok: late ? "late" : res.text!.startsWith("Swapped") ? "swapped" : "moved" };
}

/** Another day for a workout on the calendar. */
function dayChange(e: any, date: Day) {
  const was = dayOf(e);
  return {
    start_date_local: date + String(e.start_date_local).slice(10),
    ...(e.end_date_local
      ? {
          end_date_local:
            addDays(String(e.end_date_local).slice(0, 10), daysBetween(was, date)) + String(e.end_date_local).slice(10),
        }
      : {}),
    // Ours are named after their day, and sending to that day again would replace this one: it gets a name of its own.
    ...(/^(watts|train|claude)-/.test(String(e.external_id || "")) ? { external_id: `watts-moved-${e.id}` } : {}),
  };
}

/** Move (what: the day of one of the plan's, or the id of another), Save or Delete. */
export async function changeCalendar(ctx: any, form: FormData, today: Day): Promise<Response> {
  const { base, owner, env } = ctx,
    get = (k: string) => String(form.get(k) ?? ""),
    moving = get("do") === "move",
    id = get(moving ? "what" : "id"),
    date = get("date"),
    dateOk = isDay(date) && date >= today,
    look = lookOf(get, today);
  const back = (q: Record<string, string>, d = look.d) => redirect(base + addressOf({ ...look, d }, today, q));
  if (moving && !dateOk) return back({ err: "date" });
  if (moving && DATE_RE.test(id)) return back(await movePlans(ctx, id, date, today));
  if (!owner || !/^\d{1,15}$/.test(id)) return back({ err: "gone" });
  const path = `/athlete/0/events/${id}`;
  try {
    const e = await intervals(owner.cred, path);
    if (e?.category !== "WORKOUT") return back({ err: "gone" });
    if (isPlans(await loadPlan(env), e)) return back({ err: "plan" });
    if (get("do") === "delete") {
      await intervals(owner.cred, path, { method: "DELETE" });
      await forgetSent(env, e, today);
      return back({ ok: "deleted" });
    }
    const name = get("name").trim(),
      text = get("text").replace(/\r\n?/g, "\n").trim();
    if (!dateOk) return back({ err: "date", at: id });
    if (!moving && !name) return back({ err: "name", at: id });
    const change: any = {};
    if (!moving && name !== nameOf(e)) change.name = name;
    if (
      !moving &&
      text !==
        String(e.description || "")
          .replace(/\r\n?/g, "\n")
          .trim()
    )
      change.description = text;
    if (date !== dayOf(e)) Object.assign(change, dayChange(e, date));
    if (Object.keys(change).length)
      await intervals(owner.cred, path, { method: "PUT", body: JSON.stringify({ category: "WORKOUT", ...change }) });
    if (date !== dayOf(e)) await forgetSent(env, e, today);
    return moving ? back({ ok: "moved" }) : back({ ok: "saved" }, date);
  } catch (x: any) {
    if (x?.status === 404) return back({ err: "gone" });
    console.log("calendar change failed:", String(x?.message || x));
    return back({ err: "send", ...(moving ? {} : { at: id }) });
  }
}
