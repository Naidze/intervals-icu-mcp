// Calendar (/calendar): every workout in one place, done and ahead. The plan's own sessions open their day; everything else
// on the Intervals.icu calendar (sent from the library, by another app or added there) can be changed or deleted here.
// Rides, runs and workouts outside the plan move to another day by dragging (in the phone app: a button). What a month
// holds is worked out in calendardays.ts.

import { intervals } from "../../intervals/api.js";
import { redirect, DATE_RE, addDays, hm } from "../../util.js";
import type { Day, Env, Plan } from "../../types.js";
import type { CalendarData } from "../phone/apptypes.js";
import { dayLabel, daysBetween } from "../days.js";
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
import { ActRow, OPEN_JS, OpenRow, wattsPage } from "../ui/layout.js";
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
/** The whole weeks a month is drawn with, Monday to Sunday. */
const gridOf = (m: string): [Day, Day] => [
  mondayOf(m + "-01"),
  addDays(mondayOf(addDays(monthAdd(m, 1) + "-01", -1)), 6),
];

interface MonthProps {
  m: string;
  items: CalItem[];
  weeks: CalendarData["weeks"];
  today: Day;
  base: string;
  /** The library, to pick something for a day. */
  library: string;
}
function Month({ m, items, weeks, today, base, library }: MonthProps) {
  const [start, end] = gridOf(m),
    now = today.slice(0, 7),
    mondays: Day[] = [];
  for (let d = start; d <= end; d = addDays(d, 7)) mondays.push(d);
  const Turn = ({ to, label, sign }: { to: string; label: string; sign: string }) =>
    to < monthAdd(now, -BACK) || to > monthAdd(now, MONTHS - 1) ? (
      <span></span>
    ) : (
      <a class="btn ghost small" href={`${base}/calendar${to === now ? "" : `?m=${to}`}`} aria-label={label}>
        {sign}
      </a>
    );
  return (
    <>
      <div class="calhead">
        <Turn to={monthAdd(m, -1)} label="Previous month" sign="‹" />
        <h2>{dayLabel(m + "-01", { month: "long", year: "numeric" })}</h2>
        <Turn to={monthAdd(m, 1)} label="Next month" sign="›" />
      </div>
      <div class="cal" id="cal">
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
                  class={[d === today ? "today" : d < today ? "past" : "", d.slice(0, 7) === m ? "" : "out"]
                    .filter(Boolean)
                    .join(" ")}
                  {...(d >= today ? { "data-day": d } : {})}
                >
                  {d >= today ? (
                    <a
                      class="add"
                      href={`${base}${library}for=${d}`}
                      aria-label={`Add a workout on ${dayLabel(d)}`}
                      draggable="false"
                    ></a>
                  ) : null}
                  <span>{Number(d.slice(8))}</span>
                  {items
                    .filter((x) => x.date === d)
                    .map((x) => (
                      <Chip x={x} base={base} />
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
    </>
  );
}

function Chip({ x, base }: { x: CalItem; base: string }) {
  const inside: Child = (
    <>
      <SportIcon s={x.sign} quiet />
      <em>{x.name}</em>
      {x.mark ? <i class={x.mark === "done" ? "did" : "did miss"}>{x.mark === "done" ? "✓" : "✕"}</i> : null}
    </>
  );
  const label = `${dayLabel(x.date)}: ${x.name}${x.mark ? `, ${x.mark}` : ""}${x.own ? ", not in your plan" : ""}`,
    cls = x.own ? "cit own" : "cit",
    href = x.id ? `#w${x.id}` : x.open ? base + x.open : "";
  return href ? (
    <a
      class={cls}
      href={href}
      aria-label={label}
      title={x.name}
      draggable={x.move ? "true" : "false"}
      {...(x.move ? { "data-move": x.id || x.date, "data-on": x.date } : {})}
    >
      {inside}
    </a>
  ) : (
    <i class={cls} aria-label={label} title={x.name}>
      {inside}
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

function EditRow({
  e,
  base,
  m,
  today,
  ours,
  open,
}: {
  e: any;
  base: string;
  m: string;
  today: Day;
  ours: string;
  open: boolean;
}) {
  const id = String(e.id),
    date = dayOf(e);
  return (
    <OpenRow
      id={"w" + id}
      title={
        <>
          <SportIcon s={signFor(e)} />
          {nameOf(e)}
        </>
      }
      sub={subOf(e, ours)}
      button="Edit"
      open={open}
    >
      {e.athlete_cannot_edit ? (
        <p class="note mt-0">{LOCKED}</p>
      ) : (
        <form method="post" action={`${base}/calendar`} class="caledit">
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="m" value={m} />
          <div class="row">
            <div>
              <label for={"d" + id}>Day</label>
              <input id={"d" + id} type="date" name="date" value={date} min={today} required />
            </div>
            <div class="grow">
              <label for={"n" + id}>Name</label>
              <input id={"n" + id} name="name" value={nameOf(e)} maxlength={200} required />
            </div>
          </div>
          <label for={"t" + id}>Steps and notes</label>
          {/* The parser drops a line break right after the tag, so one is put there for it. */}
          <textarea
            id={"t" + id}
            name="text"
            rows={Math.min(14, Math.max(4, String(e.description || "").split("\n").length + 1))}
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
    </OpenRow>
  );
}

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
const HINT = { add: "Tap a day to add a workout.", drag: "Drag a workout to move it." };
/** The library, for the plan's sport; a day goes behind it. */
const libraryOf = (plan: Plan | null) => `/workouts?${plan && isRunGoal(plan.goal) ? "s=run&" : ""}`;
const headingOf = (plan: unknown) => (plan ? "Not in your plan" : "Scheduled workouts");
const emptyOf = (plan: unknown) =>
  plan
    ? "Nothing else this month. Workouts you add to the calendar without putting them on your plan show here."
    : "Nothing is scheduled this month.";
const FEW = 5; // of them show, the rest behind a tap
const ADD = {
  title: "Add a workout",
  text: "Pick one from the library and send it to your calendar.",
  button: "Browse",
  open: "/workouts",
};

/** Month m, and this month and the next 11. got: Intervals.icu answered. ahead: what can be changed here. */
async function lookAt({ owner, env }: any, today: Day, m: string) {
  const now = today.slice(0, 7),
    spans: [Day, Day][] = [[gridOf(now)[0], gridOf(monthAdd(now, MONTHS - 1))[1]]];
  // An earlier month is asked for by itself, not with all between.
  if (m < now) spans.unshift([gridOf(m)[0], [gridOf(m)[1], addDays(spans[0][0], -1)].sort()[0]]);
  const ask = (what: (from: Day, to: Day) => string) =>
    Promise.all(spans.map(([from, to]) => intervals(owner.cred, `/athlete/0/${what(from, to)}`)));
  const [plan, evs, acts] = await Promise.all([
    loadPlan(env),
    owner ? ask((from, to) => `events?oldest=${from}&newest=${to}&category=WORKOUT`).catch(() => null) : [],
    owner
      ? ask(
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

/** The same for the phone app (GET /api/v1/calendar). It turns the months ahead itself, and asks for an earlier one (m). */
export async function calendarData(ctx: any, today: Day, asked: unknown, message = ""): Promise<CalendarData> {
  const m = cleanMonth(asked, today),
    { plan, got, ahead, items, weeks } = await lookAt(ctx, today, m),
    ours = String(ctx.env.INTERVALS_CLIENT_ID || "");
  return {
    state: "plan",
    message,
    today,
    month: m,
    first: monthAdd(today.slice(0, 7), -BACK),
    last: monthAdd(today.slice(0, 7), MONTHS - 1),
    items: items.map(({ secs, tss, ...x }) => x),
    weeks,
    hint: HINT.add,
    library: libraryOf(plan),
    ...(plan ? { legend: { plan: "In your plan", own: "Not in your plan" } } : {}),
    ...(got ? { heading: headingOf(plan), empty: emptyOf(plan) } : { trouble: DOWN }),
    few: FEW,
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
    m = cleanMonth(url.searchParams.get("m"), today),
    { plan, got, ahead, items, weeks } = await lookAt(ctx, today, m);
  const ok = MSG[url.searchParams.get("ok")],
    err = ERR[url.searchParams.get("err")],
    at = url.searchParams.get("at");
  // Those of the weeks on screen: a year of them would be a long list.
  const [from, to] = gridOf(m),
    list = ahead.filter((e: any) => dayOf(e) >= from && dayOf(e) <= to);
  const rows = (some: any[]) =>
    some.map((e: any) => (
      <EditRow
        e={e}
        base={base}
        m={m}
        today={today}
        ours={String(env.INTERVALS_CLIENT_ID || "")}
        open={!!err && at === String(e.id)}
      />
    ));
  return wattsPage(
    base,
    "Calendar",
    <div class="tday">
      <h1>Calendar</h1>
      {owner ? null : <NeedOwner base={base} />}
      {err ? <div class="flash err">{err}</div> : ok ? <div class="flash ok">{ok}</div> : null}
      {got ? null : <div class="flash err">{DOWN}</div>}
      <Month m={m} items={items} weeks={weeks} today={today} base={base} library={libraryOf(plan)} />
      {plan ? (
        <p class="callegend">
          <span>
            <i></i>In your plan
          </span>
          <span>
            <i class="own"></i>Not in your plan
          </span>
        </p>
      ) : null}
      <p class="calhint">
        {HINT.add} <span>{HINT.drag}</span>
      </p>
      <form method="post" action={`${base}/calendar`} id="calmove" hidden>
        <input type="hidden" name="do" value="move" />
        <input type="hidden" name="m" value={m} />
        <input type="hidden" name="what" />
        <input type="hidden" name="date" />
      </form>
      <script dangerouslySetInnerHTML={{ __html: DRAG_JS }} />
      {got && to >= today ? (
        <>
          <h2>{headingOf(plan)}</h2>
          {list.length ? null : <p class="note">{emptyOf(plan)}</p>}
          {rows(list.slice(0, FEW))}
          {list.length > FEW ? (
            <details class="calmore" open={!!err && list.slice(FEW).some((e: any) => at === String(e.id))}>
              <summary>Show {list.length - FEW} more</summary>
              {rows(list.slice(FEW))}
            </details>
          ) : null}
        </>
      ) : null}
      <ActRow title={ADD.title} sub={ADD.text} button={ADD.button} label="Browse workouts" href={base + ADD.open} />
      <script dangerouslySetInnerHTML={{ __html: OPEN_JS }} />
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
    dateOk = DATE_RE.test(date) && !Number.isNaN(Date.parse(date)) && date >= today;
  const back = (q: Record<string, string>, month = get("m")) => {
    const m = cleanMonth(month, today);
    return redirect(`${base}/calendar?${new URLSearchParams({ ...(m === today.slice(0, 7) ? {} : { m }), ...q })}`);
  };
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
    return moving ? back({ ok: "moved" }) : back({ ok: "saved" }, date.slice(0, 7));
  } catch (x: any) {
    if (x?.status === 404) return back({ err: "gone" });
    console.log("calendar change failed:", String(x?.message || x));
    return back({ err: "send", ...(moving ? {} : { at: id }) });
  }
}
