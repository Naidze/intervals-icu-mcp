// The page every rider answers before Watts Next uses their data: the terms, their health data, and the AI companies.
// New riders see it right after signing in, before they wait for approval; riders who were already in see it the next
// time they open the app. Their answer is kept on their account record: { v, at }.
//
// Raise CONSENT_V when what's agreed to changes in a way that matters (a new AI company, another purpose, the terms):
// everyone is asked again. Wording fixes don't need it.

import { AI_COMPANIES, aiCompanies } from "./ai-config.js";
import { accountKey, readAccount } from "./account.js";
import { ActRow, trainPage } from "./layout.js";
import { Brand, Foot } from "./welcomepage.js";
import type { Env } from "../types.js";

export const CONSENT_V = 1;
// Riders from before this page: their mornings, new rides and messages go on as they were until this day. From then on
// nothing runs in the background until they've agreed.
const ASKED_FROM = "2026-12-31";

export const agreed = (rec: any) => rec?.consent?.v === CONSENT_V;
/** May the cron jobs and the webhook work with this rider's data? */
export const mayUseData = (rec: any, day = new Date().toISOString().slice(0, 10)) => agreed(rec) || day < ASKED_FROM;
export const agreedOn = (rec: any) => new Date(rec?.consent?.at || Date.now()).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

const BOXES = ["health", "ai", "terms"];

/** False when a box isn't ticked. */
export async function saveConsent(env: Env, athleteId: string, form: FormData) {
  if (!BOXES.every((b) => form.get(b) === "1")) return false;
  const rec = await readAccount(env, athleteId);
  if (!rec) return false;
  await env.USERS.put(accountKey(athleteId), JSON.stringify({ ...rec, consent: { v: CONSENT_V, at: new Date().toISOString() } }));
  return true;
}

const list = (names: string[]) => (names.length > 1 ? names.slice(0, -1).join(", ") + " and " + names.at(-1) : names[0]);

/** rider: from riderFor. form: what was sent when a box was missing. */
export function consentPage(base: string, rider: { owner: any; waiting?: boolean }, form: FormData | null = null) {
  const first = String(rider.owner?.name || "").trim().split(/\s+/)[0];
  const ais = aiCompanies(), always = ais.filter((c) => c !== AI_COMPANIES.claude);
  const box = (name: string, text: any) => (
    <label>
      <input type="checkbox" name={name} value="1" required checked={form?.get(name) === "1"} />
      <span>{text}</span>
    </label>
  );
  return trainPage(
    base,
    "Before you start",
    <>
      <section class="w-hero w-short">
        <div class="w-in">
          <div class="w-text">
            <Brand base={base} />
            <h1>{rider.waiting ? "Before you start" : "Before you go on"}{first ? `, ${first}` : ""}</h1>
            <p class="w-lede">Watts Next works with your health data and with AI. Here's how, so you can decide.</p>
          </div>
        </div>
      </section>
      <section class="w-sec">
        <div class="w-agree">
          <dl class="w-uses">
            <div>
              <dt>What it uses</dt>
              <dd>Your workouts, heart rate, sleep, HRV and other recovery numbers from Intervals.icu, and from Garmin if you connect it. Also your check-ins and what you tell the coach.</dd>
            </div>
            <div>
              <dt>What for</dt>
              <dd>To plan your training, change it when you're tired, score your workouts and answer your questions. It's never sold or used for ads.</dd>
            </div>
            <div>
              <dt>Which AI companies get it</dt>
              <dd>{list(ais.map((c) => c.name))}. {ais.map((c) => c.note).filter(Boolean).join(" ")}</dd>
            </div>
          </dl>
          <form method="post" action={`${base}/consent`}>
            <h2>Is that OK with you?</h2>
            {form ? <p class="w-bad" role="alert">Watts Next needs all three to work.</p> : null}
            {box("health", "Watts Next may use my health data to plan my training.")}
            {box("ai", `It may send that data to ${list(always.map((c) => c.name))}, whose AI writes my plan, notes and answers${ais.length > always.length ? ", and to Anthropic if I add my own key" : ""}.`)}
            {box("terms", <>I'm 18 or older and I agree to the <a href={`${base}/terms`} target="_blank">terms of use</a>.</>)}
            <button class="w-go" type="submit">Agree and continue</button>
            <p class="note">You can change your mind at any time in Settings. More in the <a href={`${base}/privacy`} target="_blank">privacy policy</a>.</p>
          </form>
        </div>
        <div class="w-rows w-not">
          <form class="actrow" method="post" action={`${base}/settings/delete`} onsubmit="return confirm('Delete everything Watts Next keeps about you? This can\'t be undone.')">
            <span>
              <b>Rather not?</b>
              <small>{rider.waiting ? "This deletes your request and everything Watts Next keeps about you." : "This deletes your plan, chat and everything else Watts Next keeps about you. Your activities on Intervals.icu stay."}</small>
            </span>
            <button class="ghost small" type="submit">Delete my data</button>
          </form>
          <ActRow title="Decide later" sub="You're asked again when you sign in." button="Sign out" action={`${base}/logout`} />
        </div>
      </section>
      <Foot base={base} />
    </>,
    { status: form ? 400 : 200, welcome: true }
  );
}
