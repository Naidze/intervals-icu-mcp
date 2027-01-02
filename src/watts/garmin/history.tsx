// The rider's older Garmin training (Set up, "Bring in your Garmin history"). Intervals.icu gets up to a year from Garmin with
// one button there; anything older only comes with Garmin's own export, which the rider has to ask for and gets by email.
// Neither can be started from here (no API for it), so this does the rest: sees how far back their training goes, opens the
// right pages, asks after a few days whether the email is in, and notices when the old workouts are there.
//
// Kept in watts:history (rider_settings). Riders without Garmin connected never have one.

import { addDays } from "../../util.js";
import { intervals } from "../../intervals/api.js";
import { withTimeout } from "../timeout.js";
import { isStub } from "./garminfill.js";
import { GARMIN_EXPORT_URL, Steps } from "../account/connectguide.js";
import { dayLabel } from "../days.js";
import { OpenRow } from "../ui/layout.js";
import { loadPush, sendAll, updatePush, type PushRecord } from "../messages/push.js";
import { rows } from "../messages/notify.js";
import type { Child } from "../../jsx.js";
import type { Link } from "../account/devices.js";
import type { Day, Env } from "../../types.js";

export const HISTORY_KEY = "watts:history";
/** more: training from over a year ago is there; year: about a year of it; short: less. */
export type Depth = "more" | "year" | "short";
export interface History {
  depth: Depth;
  at: number; // when that was last looked up
  asked?: Day; // opened Garmin's export page from here, or said they had asked already
  before?: true; // asked without us, so the real day isn't known
  next?: Day; // when Today asks about the email
  pasted?: Day; // gave Intervals.icu the link
  seen?: true; // knows the old workouts are in
  told?: true; // answered whether they had asked Garmin already, or doesn't want reminders
}
const YEAR_AT = 300,
  MORE_AT = 400; // days back; Garmin's own year ends in between
const FIRST_ASK = 2,
  NEXT_ASK = 3; // days
const HERE_ASK = 1; // the email is in, but the link wasn't pasted
const LATE = 30; // Garmin's own limit for an export
const DAY_MS = 86400e3,
  SOON_MS = 3 * 3600e3;

export const loadHistory = (env: Env): Promise<History | null> =>
  env.USERS.get<History>(HISTORY_KEY, "json").catch(() => null);
const save = (env: Env, h: History) => env.USERS.put(HISTORY_KEY, JSON.stringify(h));

/** How far back the rider's training goes; null when Intervals.icu doesn't answer. */
export async function depthOf(owner: any, today: Day): Promise<Depth | null> {
  // Strava's come empty and don't count: a few are read, in case the newest ones are Strava's.
  const any = (back: number) =>
    withTimeout(
      intervals(
        owner.cred,
        `/athlete/0/activities?oldest=1990-01-01&newest=${addDays(today, -back)}&limit=20&fields=id,start_date_local,source,moving_time,_note`,
      ),
      2500,
      "history",
    ).then(
      (x: any) => (Array.isArray(x) ? x.some((a) => !isStub(a)) : null),
      () => null,
    );
  const [year, more] = await Promise.all([any(YEAR_AT), any(MORE_AT)]);
  if (more) return "more";
  return year == null || more == null ? null : year ? "year" : "short";
}

export const hasGarmin = (links: Link[] | null | undefined) => !!links?.some((l) => l.id === "garmin");
/** Looks again once a day until the old training is there; every few hours once the link was pasted. */
export const lookDue = (h: History | null, now = Date.now()) =>
  !h || (h.depth !== "more" && now - h.at > (h.pasted ? SOON_MS : DAY_MS));

/** The record, looked up again when that's due (now: in any case). Null for riders without Garmin, or when nothing is known. */
export async function lookHistory(
  env: Env,
  owner: any,
  links: Link[] | null | undefined,
  today: Day,
  now = false,
): Promise<History | null> {
  const h = await loadHistory(env);
  if (!owner || (!h?.asked && !hasGarmin(links))) return null;
  if (h?.depth === "more" || (!now && !lookDue(h))) return h;
  const depth = await depthOf(owner, today);
  if (!depth) return h;
  // Something may have been pressed while Intervals.icu answered.
  const to: History = { ...((await loadHistory(env)) || h), depth, at: Date.now() };
  // Coming back to Set up looks each time; that alone isn't worth a write.
  if (depth !== h?.depth || lookDue(h)) await save(env, to).catch(() => null);
  return to;
}

// Riders who came before the history step went live may have asked Garmin on their own; later ones have it in Set up.
const LIVE = "2026-12-28";
/** Whether Today may ask that. start: their first steps (none for the owner and the earliest riders). */
export const wasHere = (start: { at?: string } | null | undefined) => !start?.at || start.at < LIVE;
const askBefore = (h: History) => h.depth !== "more" && !h.asked && !h.told;
/** What Today looks up after the page has gone out: an import on its way, or whether there's anything to ask. */
export const lookLater = (h: History | null, here: boolean, links: Link[] | null | undefined) =>
  lookDue(h) && (h?.asked ? !h.seen : here && hasGarmin(links) && (!h || askBefore(h)));

/** The buttons: waiting (asked Garmin without us), here (the same, and the email is in), none (didn't ask), asked (Garmin's page was opened), later (no email yet), pasted, seen, stop. */
export async function historyAction(env: Env, form: any, today: Day) {
  const what = String(form.get("do") || ""),
    h = await loadHistory(env);
  if (!h) return;
  let to: History | null = null;
  if (what === "asked" && h.depth !== "more")
    to = { depth: h.depth, at: h.at, asked: today, next: addDays(today, FIRST_ASK) };
  if ((what === "waiting" || what === "here") && !h.asked && h.depth !== "more")
    to = {
      depth: h.depth,
      at: h.at,
      asked: today,
      before: true,
      next: addDays(today, what === "here" ? HERE_ASK : NEXT_ASK),
    };
  if (what === "none" && !h.asked) to = { ...h, told: true };
  if (what === "later" && h.asked) to = { ...h, next: addDays(today, NEXT_ASK) };
  // Looked up again soon: the first old workouts can be in within the hour.
  if (what === "pasted" && h.asked) to = { depth: h.depth, at: h.at, asked: h.asked, pasted: today };
  if (what === "seen") to = { ...h, seen: true };
  if (what === "stop") to = { depth: h.depth, at: h.at, told: true };
  if (!to) return;
  await save(env, to);
  const mail = to.next;
  await updatePush(env, (rec) => {
    if (!rec.subs.length || rec.mail === mail) return false;
    if (mail) rec.mail = mail;
    else delete rec.mail;
  }).catch(() => null);
}

// ---------- the reminder on the phone ----------

const MAIL_HOURS = [17, 20];
export const mailDue = (rec: PushRecord, today: Day, hour: number) =>
  !!rec.mail && rec.subs.length > 0 && rec.mail <= today && hour >= MAIL_HOURS[0] && hour <= MAIL_HOURS[1];
/** Once for each time the rider said "asked" or "not yet". */
export async function tellMail(env: Env, today: Day, hour: number) {
  const rec = await loadPush(env);
  if (!mailDue(rec, today, hour)) return false;
  const h = await loadHistory(env),
    due = !!h?.asked && !h.pasted && h.depth !== "more";
  const msg = {
    title: "Is Garmin's email in?",
    body: rows(["Next", "copy the link in it and paste it in Intervals.icu"], "Tap for the steps"),
    path: "/setup#history",
    tag: "setup",
  };
  const out = due ? await sendAll(env, rec.subs, msg) : [];
  await updatePush(env, (now) => {
    if (now.mail !== rec.mail) return false;
    delete now.mail;
  });
  return out.includes("ok");
}

// ---------- on Today ----------

/** Asks about the email when it's time, and says so when the old workouts are in. here: rode with us before the history
 *  step was there (wasHere), so asked once whether Garmin's export is on its way already. */
export function HistoryCard({
  base,
  h,
  today,
  here = false,
}: {
  base: string;
  h: History | null;
  today: Day;
  here?: boolean;
}) {
  if (!h || h.seen) return null;
  const card = (title: string, text: Child, buttons: Child) => (
    <section class="fsteps news" aria-labelledby="hist-h">
      <p class="eyebrow">Garmin history</p>
      <h2 id="hist-h">{title}</h2>
      <p>{text}</p>
      <form method="post" action={`${base}/history`}>
        {buttons}
      </form>
    </section>
  );
  if (!h.asked)
    return here && askBefore(h)
      ? card(
          "Waiting for your Garmin export?",
          "If you've asked Garmin for your old workouts, Watts Next can remind you about the email and show you the last two steps.",
          <>
            <button class="small" type="submit" name="do" value="here">
              It's here
            </button>
            <button class="ghost small" type="submit" name="do" value="waiting">
              Still waiting
            </button>
            <button class="ghost small" type="submit" name="do" value="none">
              Didn't ask
            </button>
          </>,
        )
      : null;
  if (h.depth === "more")
    return card(
      "Your older workouts are in",
      "Your training from more than a year ago is here now. Your fitness, progress and year in review count it by themselves.",
      <button class="small" type="submit" name="do" value="seen">
        Great
      </button>,
    );
  if (h.pasted || !h.next || h.next > today) return null;
  const late = today > addDays(h.asked, LATE);
  return card(
    late ? "Still no email from Garmin?" : "Is Garmin's email in?",
    late
      ? "It should have come by now. Look in your spam folder, or ask Garmin again."
      : `${h.before ? "You're waiting for your Garmin history." : `You asked for your Garmin history on ${on(h.asked)}.`} Once the email is there, two quick steps are left.`,
    <>
      <a class="btn small" href={`${base}/setup#history`}>
        {late ? "Ask again" : "It's here"}
      </a>
      <button class="ghost small" type="submit" name="do" value="later">
        Not yet
      </button>
      <button class="ghost small" type="submit" name="do" value="stop">
        Never mind
      </button>
    </>,
  );
}
const on = (d: Day) => dayLabel(d, { day: "numeric", month: "long" });

// ---------- in the setup guide ----------

const Out = ({ href, ask, children }: { href: string; ask?: string; children: Child }) => (
  <p>
    <a class="btn small" href={href} target="_blank" rel="noopener" data-ask={ask}>
      {children}
    </a>
  </p>
);
const ICU = "https://intervals.icu/settings";

const Ask = ({ base }: { base: string }) => (
  <>
    <Steps
      steps={[
        <>
          On Garmin's page, sign in, choose <b>Export Your Data</b> and request the export.
        </>,
        <>
          That's all for now. Garmin emails you a link, often within two days, but it can take up to 30. Watts Next asks
          you about it in two days.
        </>,
      ]}
    />
    <Out href={GARMIN_EXPORT_URL} ask={`${base}/history`}>
      Open Garmin's page
    </Out>
  </>
);

/** For an export they asked for without us: the same steps and reminders from here on. */
const Asked = ({ base }: { base: string }) => (
  <form class="actrow" method="post" action={`${base}/history`}>
    <input type="hidden" name="back" value="setup" />
    <span>
      <b>Already asked Garmin?</b>
      <small>See the last two steps and get a reminder</small>
    </span>
    <button class="ghost small" type="submit" name="do" value="waiting">
      I have
    </button>
  </form>
);

export function HistoryStep({ base, h }: { base: string; h: History }) {
  if (h.depth === "more")
    return <p class="ok">Your training from more than a year ago is here. There's nothing left to do.</p>;
  if (h.pasted)
    return (
      <p>
        You pasted the link on {on(h.pasted)}. Intervals.icu brings everything in by itself. With many years of training
        that can take more than a day, and Today tells you when it's there.
      </p>
    );
  if (h.asked)
    return (
      <>
        <p>
          {h.before ? "You've asked Garmin for your history." : `You opened Garmin's page on ${on(h.asked)}.`} When the
          email from Garmin is in:
        </p>
        <Steps
          steps={[
            <>
              <b>Copy the download link</b> in it: hold it on a phone, right-click it on a computer. Don't download the
              file, it's often too big to upload.
            </>,
            <>
              In Intervals.icu, go to <b>Connections</b>, press <b>Import All Garmin Data</b> in the Garmin box and
              paste the link.
            </>,
          ]}
        />
        <Out href={ICU}>Open Intervals.icu</Out>
        <form class="actrow" method="post" action={`${base}/history`}>
          <input type="hidden" name="back" value="setup" />
          <span>
            <b>Pasted the link?</b>
            <small>Then your part is done.</small>
          </span>
          <button class="ghost small" type="submit" name="do" value="pasted">
            Done
          </button>
        </form>
        <OpenRow title="No email?" sub="Look in your spam folder, or ask Garmin again" button="Ask again">
          <Ask base={base} />
        </OpenRow>
      </>
    );
  if (h.depth === "year")
    return (
      <>
        <p>
          About a year of your training is here. That's enough for your plan and your fitness. Want the older years too,
          to look back on? Garmin sends them on request.
        </p>
        <Ask base={base} />
        <Asked base={base} />
      </>
    );
  return (
    <>
      <p>
        Less than a year of your training is here. With more of it, your fitness and your weak spots start from your
        real training.
      </p>
      <Steps
        steps={[
          <>
            In Intervals.icu, go to <b>Connections</b> and press <b>Download old data</b> in the Garmin box. Up to a
            year comes in.
          </>,
          <>Come back here. This step ticks itself off once it's in.</>,
        ]}
      />
      <Out href={ICU}>Open Intervals.icu</Out>
      <OpenRow title="Want the older years too?" sub="Only to look back on, your plan doesn't need them" button="How">
        <Ask base={base} />
      </OpenRow>
      <Asked base={base} />
    </>
  );
}
