// Calendar (/calendar): every workout ahead in one place. The plan's own sessions open their day; everything else on the
// Intervals.icu calendar (sent from the library, by another app or added there) can be moved, changed or deleted here.

import { intervals } from "../../intervals/api.js";
import { redirect, DATE_RE, addDays, hm } from "../../util.js";
import type { Day, Env, Plan } from "../../types.js";
import type { CalendarData } from "../phone/apptypes.js";
import { dayLabel, daysBetween } from "../days.js";
import { gymOn, slotOf } from "../strength/gym.js";
import type { Child } from "../../jsx.js";
import { ActRow, OPEN_JS, OpenRow, wattsPage } from "../ui/layout.js";
import { weekRows } from "./planrows.js";
import { allSessions } from "./planweeks.js";
import { SportIcon, signOf, type SportSign } from "../workouts/sporticon.js";
import { loadSuggest, saveSuggest } from "../today/suggest.js";
import { loadPlan } from "./sync.js";
import { NeedOwner } from "../workouts/workoutpages.js";

const MONTHS = 12; // this month and the next 11
const dayOf = (e: any): Day => String(e.start_date_local || "").slice(0, 10);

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

const signFor = (e: any): SportSign | null => {
  const t = String(e.type || "");
  return /run/i.test(t)
    ? "run"
    : /ride|cycling/i.test(t)
      ? "ride"
      : t === "WeightTraining"
        ? "strength"
        : signOf({ type: t, name: e.name });
};
const nameOf = (e: any) => String(e.name || "Workout");

interface Item {
  date: Day;
  sign: SportSign | null;
  name: string;
  /** Not the plan's. */
  own?: boolean;
  /** Not the plan's, and still to change or delete: its id there. */
  id?: string;
}

function planItems(plan: Plan | null, from: Day, to: Day): Item[] {
  return (plan?.weeks || [])
    .filter((w) => w.start <= to && addDays(w.start, 6) >= from)
    .flatMap((w) => weekRows(plan, w))
    .filter((r) => r.date >= from && r.date <= to && ["ride", "strength", "mobility"].includes(r.kind))
    .map((r) => ({ date: r.date, sign: r.sign, name: r.name }));
}

const monthAdd = (m: string, n: number) => {
  const d = new Date(m + "-01T12:00:00Z");
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 7);
};
const cleanMonth = (m: unknown, today: Day) => {
  const now = today.slice(0, 7),
    s = String(m || "");
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(s) && s >= now && s <= monthAdd(now, MONTHS - 1) ? s : now;
};

function Month({ m, items, today, base }: { m: string; items: Item[]; today: Day; base: string }) {
  const first = m + "-01",
    last = addDays(monthAdd(m, 1) + "-01", -1);
  const start = addDays(first, -((new Date(first + "T12:00:00Z").getUTCDay() + 6) % 7));
  const days: Day[] = [];
  for (let d = start; d <= last || days.length % 7; d = addDays(d, 1)) days.push(d);
  const now = today.slice(0, 7);
  const Turn = ({ to, label, sign }: { to: string; label: string; sign: string }) =>
    to < now || to > monthAdd(now, MONTHS - 1) ? (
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
        <h2>{dayLabel(first, { month: "long", year: "numeric" })}</h2>
        <Turn to={monthAdd(m, 1)} label="Next month" sign="›" />
      </div>
      <div class="cal">
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
          <b>{d}</b>
        ))}
        {days.map((d) => {
          if (d < first || d > last) return <div class="out"></div>;
          const mine = items.filter((x) => x.date === d);
          return (
            <div class={d === today ? "today" : d < today ? "past" : undefined}>
              <span>{Number(d.slice(8))}</span>
              {mine.map((x) => {
                const inside: Child = (
                  <>
                    <SportIcon s={x.sign} quiet />
                    <em>{x.name}</em>
                  </>
                );
                const label = `${dayLabel(d)}: ${x.name}${x.own ? ", not in your plan" : ""}`;
                return x.id || !x.own ? (
                  <a
                    class={x.own ? "own" : undefined}
                    href={x.id ? `#w${x.id}` : `${base}/day/${d}`}
                    aria-label={label}
                    title={x.name}
                  >
                    {inside}
                  </a>
                ) : (
                  <i class={x.own ? "own" : undefined} aria-label={label} title={x.name}>
                    {inside}
                  </i>
                );
              })}
            </div>
          );
        })}
      </div>
    </>
  );
}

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
};
const ERR: Record<string, string> = {
  date: "Pick a day from today on.",
  name: "Give the workout a name.",
  gone: "That workout isn't on your calendar any more.",
  plan: "That workout is part of your plan. Open its day to change it.",
  send: "Intervals.icu couldn't be reached, so nothing was changed. Try again in a moment.",
};

const DOWN = "Intervals.icu couldn't be reached, so only your plan shows. Try again in a moment.";
const headingOf = (plan: unknown) => (plan ? "Not in your plan" : "Scheduled workouts");
const emptyOf = (plan: unknown) =>
  plan
    ? "Nothing else is scheduled. Workouts you add to the calendar without putting them on your plan show here."
    : "Nothing is scheduled yet.";
const ADD = {
  title: "Add a workout",
  text: "Pick one from the library and send it to your calendar.",
  button: "Browse",
  open: "/workouts",
};

/** This month and the next 11. got: Intervals.icu answered. ahead: what can be changed here. */
async function lookAhead({ owner, env }: any, today: Day) {
  const first = today.slice(0, 7) + "-01",
    last = addDays(monthAdd(today.slice(0, 7), MONTHS) + "-01", -1);
  const [plan, got] = await Promise.all([
    loadPlan(env),
    owner
      ? intervals(owner.cred, `/athlete/0/events?oldest=${first}&newest=${last}&category=WORKOUT`).catch(() => null)
      : [],
  ]);
  const others = (Array.isArray(got) ? got : [])
    .filter((e: any) => e?.id != null && e.category === "WORKOUT" && !isPlans(plan, e))
    .sort((a: any, b: any) => String(a.start_date_local).localeCompare(String(b.start_date_local)));
  // Done ones (Intervals.icu paired them with an activity) have nothing left to change.
  const ahead = others.filter((e: any) => dayOf(e) >= today && !e.paired_activity_id),
    ids = new Set(ahead.map((e: any) => e.id));
  const items: Item[] = [
    ...planItems(plan, first, last),
    ...others.map((e: any) => ({
      date: dayOf(e),
      sign: signFor(e),
      name: nameOf(e),
      own: true,
      ...(ids.has(e.id) ? { id: String(e.id) } : {}),
    })),
  ];
  return { plan, got: !!got, ahead, items };
}

/** The same for the phone app (GET /api/v1/calendar). It turns the months itself. */
export async function calendarData(ctx: any, today: Day, message = ""): Promise<CalendarData> {
  const { plan, got, ahead, items } = await lookAhead(ctx, today),
    ours = String(ctx.env.INTERVALS_CLIENT_ID || "");
  return {
    state: "plan",
    message,
    today,
    last: monthAdd(today.slice(0, 7), MONTHS - 1),
    items,
    ...(plan ? { legend: { plan: "In your plan", own: "Not in your plan" } } : {}),
    ...(got ? { heading: headingOf(plan), ...(ahead.length ? {} : { empty: emptyOf(plan) }) } : { trouble: DOWN }),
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
    { plan, got, ahead, items } = await lookAhead(ctx, today);
  const ok = MSG[url.searchParams.get("ok")],
    err = ERR[url.searchParams.get("err")],
    at = url.searchParams.get("at");
  return wattsPage(
    base,
    "Calendar",
    <div class="tday">
      <h1>Calendar</h1>
      {owner ? null : <NeedOwner base={base} />}
      {err ? <div class="flash err">{err}</div> : ok ? <div class="flash ok">{ok}</div> : null}
      {got ? null : <div class="flash err">{DOWN}</div>}
      <Month m={m} items={items} today={today} base={base} />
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
      {got ? (
        <>
          <h2>{headingOf(plan)}</h2>
          {ahead.length ? null : <p class="note">{emptyOf(plan)}</p>}
          {ahead.map((e: any) => (
            <EditRow
              e={e}
              base={base}
              m={m}
              today={today}
              ours={String(env.INTERVALS_CLIENT_ID || "")}
              open={!!err && at === String(e.id)}
            />
          ))}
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

/** Save or Delete on one workout that isn't the plan's. */
export async function changeCalendar({ base, owner, env }: any, form: FormData, today: Day): Promise<Response> {
  const get = (k: string) => String(form.get(k) ?? ""),
    id = get("id");
  const back = (q: Record<string, string>, month = get("m")) => {
    const m = cleanMonth(month, today);
    return redirect(`${base}/calendar?${new URLSearchParams({ ...(m === today.slice(0, 7) ? {} : { m }), ...q })}`);
  };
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
    const date = get("date"),
      was = dayOf(e),
      name = get("name").trim(),
      text = get("text").replace(/\r\n?/g, "\n").trim();
    if (!DATE_RE.test(date) || Number.isNaN(Date.parse(date)) || date < today) return back({ err: "date", at: id });
    if (!name) return back({ err: "name", at: id });
    const change: any = {};
    if (name !== nameOf(e)) change.name = name;
    if (
      text !==
      String(e.description || "")
        .replace(/\r\n?/g, "\n")
        .trim()
    )
      change.description = text;
    if (date !== was) {
      change.start_date_local = date + String(e.start_date_local).slice(10);
      if (e.end_date_local)
        change.end_date_local =
          addDays(String(e.end_date_local).slice(0, 10), daysBetween(was, date)) + String(e.end_date_local).slice(10);
      // Ours are named after their day, and sending to that day again would replace this one: it gets a name of its own.
      if (/^(watts|train|claude)-/.test(String(e.external_id || ""))) change.external_id = `watts-moved-${id}`;
    }
    if (Object.keys(change).length)
      await intervals(owner.cred, path, { method: "PUT", body: JSON.stringify({ category: "WORKOUT", ...change }) });
    if (date !== was) await forgetSent(env, e, today);
    return back({ ok: "saved" }, date.slice(0, 7));
  } catch (x: any) {
    if (x?.status === 404) return back({ err: "gone" });
    console.log("calendar change failed:", String(x?.message || x));
    return back({ err: "send", at: id });
  }
}
