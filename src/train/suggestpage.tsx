// Daily suggestions pages (suggest.ts): the setup form (/suggest/setup), Today for a rider without a plan, and
// the actions (/suggest: send, another, easy). Buttons are footer rows (text left, one short button right), the
// app's style.

import { trainPage } from "./layout.js";
import { PowerGraph, summaryLine } from "./graph.js";
import { FuelNote, ReadyRing } from "./cards.js";
import { LEVELS, WEEKDAYS } from "./plan.js";
import { longDur } from "./graph.js";
import { unitsOf } from "./sport.js";
import { workoutById } from "./workouts.js";
import { MINUTE_CHOICES, historyLine, type History, type Pick, type Prefs, type Recent, type SuggestState } from "./suggest.js";

const Radio = ({ name, value, label, checked, hint = "" }: { name: string; value: string; label: string; checked: boolean; hint?: string }) => (
  <label class="opt">
    <input type="radio" name={name} value={value} checked={checked} />
    <span>
      <b>{label}</b>
      {hint ? <small>{hint}</small> : null}
    </span>
  </label>
);

// The run share slider shows its words as it moves ("40% runs · 60% rides").
const SETUP_JS = `(function(){var f=document.getElementById('sugg-setup');if(!f)return;var s=f.querySelector('input[name=share]'),o=document.getElementById('share-out'),box=document.getElementById('sharebox');
function up(){var v=+s.value;o.textContent=v+'% runs · '+(100-v)+'% rides';box.hidden=f.sport.value!=='both';}s.addEventListener('input',up);f.addEventListener('change',up);up();})();`;

export function shareWords(p: Prefs) {
  return p.sport === "ride" ? "Rides only" : p.sport === "run" ? "Runs only" : `${100 - p.runShare}% rides, ${p.runShare}% runs`;
}

export function setupPage({ base }: any, state: SuggestState, hist: History | null, msg = "") {
  const p: Prefs = state.prefs || {
    sport: hist?.sport || "ride",
    runShare: hist && hist.sport === "both" ? hist.runShare : 30,
    minutes: hist?.minutes || { 1: 0, 2: 60, 3: 0, 4: 60, 5: 0, 6: 90, 7: 60 },
    level: hist?.level || "intermediate",
  };
  return trainPage(
    base,
    "Daily suggestions",
    <>
      <h1>Daily suggestions</h1>
      <p class="sub">No plan, no goal date: each day you get one workout that fits how you feel, what you did lately and the time you have. Send it to your Intervals.icu calendar, or ask for another.</p>
      {msg ? <div class="flash err">{msg}</div> : null}
      {hist && !state.prefs ? <div class="flash ok">{historyLine(hist)} The form below is filled in from that.</div> : null}
      <form method="post" action={`${base}/suggest/setup`} id="sugg-setup">
        <div class="card">
          <h2 class="first">What do you train?</h2>
          <div class="opts">
            <Radio name="sport" value="ride" label="Cycling" checked={p.sport === "ride"} hint="Rides only." />
            <Radio name="sport" value="run" label="Running" checked={p.sport === "run"} hint="Runs only." />
            <Radio name="sport" value="both" label="Both" checked={p.sport === "both"} hint="You choose how many are runs." />
          </div>
          <div id="sharebox" class="share-box" hidden={p.sport !== "both"}>
            <label for="share">How many suggestions should be runs?</label>
            <input type="range" id="share" name="share" min="10" max="90" step="10" value={String(p.sport === "both" ? p.runShare : 30)} />
            <p class="note mt-1 mb-0" id="share-out">
              {p.runShare}% runs · {100 - p.runShare}% rides
            </p>
          </div>
        </div>
        <div class="card">
          <h2 class="first">When can you train?</h2>
          <p class="note mt-0">The most time you have on each day. Rest days get no suggestion.</p>
          <div class="days">
            {WEEKDAYS.map((name, i) => {
              const d = i + 1, cur = p.minutes[d] || 0;
              return (
                <label class="dayopt">
                  <span>{name}</span>
                  <select name={`day${d}`}>
                    {MINUTE_CHOICES.map((m) => (
                      <option value={m} selected={m === cur}>
                        {m ? longDur(m * 60) : "Rest"}
                      </option>
                    ))}
                  </select>
                </label>
              );
            })}
          </div>
        </div>
        <div class="card">
          <h2 class="first">Your level</h2>
          <div class="opts">
            {Object.entries(LEVELS).map(([k, l]) => (
              <Radio name="level" value={k} label={l[0]} checked={p.level === k} hint={l[1]} />
            ))}
          </div>
        </div>
        <button type="submit" class="mt-4">
          {state.prefs ? "Save" : "Start daily suggestions"}
        </button>
      </form>
      <script dangerouslySetInnerHTML={{ __html: SETUP_JS }} />
    </>,
    { active: "" }
  );
}

const KIND_WORD: Record<string, string> = { hard: "Key session", easy: "Easy day", long: "Long day", recovery: "Recovery", rest: "Rest day" };
const BAND_WORD: Record<string, string> = { go: "Ready to train", ease: "Take it easier", rest: "Rest today" };
const hm = (secs: number) => `${Math.floor(secs / 3600)}h ${String(Math.round((secs % 3600) / 60)).padStart(2, "0")}`;

// Today for a rider on daily suggestions.
export function dailyHome({ base, athlete, thr, ftp, url }: any, state: SuggestState, pick: Pick | null, recent: Recent, ready: any, today: string) {
  const prefs = state.prefs!;
  const w = pick?.id ? workoutById(pick.id) : null;
  const U = unitsOf(thr || ftp);
  const sent = url?.searchParams?.get("sent") === "1";
  const err = url?.searchParams?.get("err");
  const sportWord = pick?.sport === "run" ? "run" : "ride";
  const done = recent.doneToday;
  // Today's session counts as done when an activity of that sport took most of the suggested time (a commute doesn't).
  const doneIt = !!w && done.some((a: any) => (/Run/.test(a.type) ? "run" : "ride") === pick!.sport && (Number(a.moving_time) || 0) >= 0.6 * w.duration);
  return trainPage(
    base,
    "Today",
    <>
      <h1>{athlete?.name ? `Hi, ${athlete.name.split(" ")[0]}` : "Today"}</h1>
      <p class="sub">{new Date(today + "T12:00:00Z").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })} · Daily suggestions</p>
      {err ? <div class="flash err">Intervals.icu didn't take it just now. Try again in a minute.</div> : sent ? <div class="flash ok">On your Intervals.icu calendar for today.</div> : null}
      {ready?.hasData ? (
        <div class="card sg-ready">
          <ReadyRing score={ready.score} />
          <div>
            <b>{BAND_WORD[ready.band]}</b>
            <small>{ready.reasons.length ? ready.reasons.map((r: any) => r.text).join(" · ") : "Nothing stands out today."}</small>
          </div>
        </div>
      ) : null}
      {done.length ? (
        <div class="card sg-done">
          <span class="tag">Done today</span>
          {done.map((a: any) => (
            <div class="ghead">
              <h2>{a.name || (/Run/.test(a.type) ? "Run" : "Ride")}</h2>
              <span>{[hm(Number(a.moving_time) || 0), a.icu_training_load ? `${Math.round(a.icu_training_load)} TSS` : null].filter(Boolean).join(" · ")}</span>
            </div>
          ))}
          {doneIt ? <p class="note mb-0">Nice work: that's today's session done. Tomorrow's suggestion takes it into account.</p> : null}
        </div>
      ) : null}
      {doneIt ? null : pick && w ? (
        <div class="card sg-card">
          <span class="tag">
            Suggested {sportWord} · {KIND_WORD[pick.kind]}
          </span>
          <div class="ghead">
            <h2>
              <a href={`${base}/workouts/${w.id}`}>{w.name}</a>
            </h2>
            <span>{summaryLine(w, U(w))}</span>
          </div>
          <PowerGraph steps={w.steps} units={U(w)} compact={true} sport={pick.sport} />
          <p class="sg-why">{pick.why}</p>
          <FuelNote w={w} />
          <form class="cardfoot" method="post" action={`${base}/suggest`}>
            <input type="hidden" name="do" value="send" />
            <span>{pick.sent ? "On your Intervals.icu calendar for today." : "Put it on your Intervals.icu calendar, so it reaches your watch or trainer app."}</span>
            {pick.sent ? null : (
              <button type="submit" class="ghost">
                Send
              </button>
            )}
          </form>
          <form class="cardfoot" method="post" action={`${base}/suggest`}>
            <input type="hidden" name="do" value={pick.kind === "hard" ? "easy" : "another"} />
            <span>{pick.kind === "hard" ? "Not feeling it? An easy session instead." : `Not this one? Another ${KIND_WORD[pick.kind].toLowerCase()} ${sportWord}.`}</span>
            <button type="submit" class="ghost">
              {pick.kind === "hard" ? "Easy" : "Another"}
            </button>
          </form>
          {pick.kind === "hard" ? (
            <form class="cardfoot" method="post" action={`${base}/suggest`}>
              <input type="hidden" name="do" value="another" />
              <span>Or another hard one.</span>
              <button type="submit" class="ghost">
                Another
              </button>
            </form>
          ) : null}
        </div>
      ) : (
        <div class="card">
          <span class="tag">Rest day</span>
          <h2 class="m-0 mb-1">Take it easy today</h2>
          <p class="sg-why">{pick?.why || "Nothing fits today."}</p>
          <form class="cardfoot" method="post" action={`${base}/suggest`}>
            <input type="hidden" name="do" value="easy" />
            <span>Feel like moving anyway?</span>
            <button type="submit" class="ghost">
              Easy session
            </button>
          </form>
        </div>
      )}
      <div class="card rowcard">
        <div class="cardfoot">
          <span>
            <b class="text-ink">Your mix:</b> {shareWords(prefs)}
          </span>
          <a class="btn ghost" href={`${base}/suggest/setup`}>
            Change
          </a>
        </div>
      </div>
      <div class="card rowcard">
        <div class="cardfoot">
          <span>Training for something? A plan builds up to your goal date.</span>
          <a class="btn ghost" href={`${base}/plan/new`}>
            Set a goal
          </a>
        </div>
      </div>
    </>,
    { active: "" }
  );
}

// The start page's two ways in, as footer-style rows (shown on Today when there's no plan and no suggestions yet).
export function StartChoices({ base }: { base: string }) {
  return (
    <>
      <div class="card rowcard">
        <div class="cardfoot">
          <span>
            <b class="text-ink">Follow a plan.</b> Tell me your goal and when you can train: a plan in phases, straight to your Intervals.icu calendar.
          </span>
          <a class="btn ghost" href={`${base}/plan/new`}>
            Set a goal
          </a>
        </div>
      </div>
      <div class="card rowcard">
        <div class="cardfoot">
          <span>
            <b class="text-ink">Just tell me what to do today.</b> One suggested workout a day, rides, runs or both, fitted to how you feel.
          </span>
          <a class="btn ghost" href={`${base}/suggest/setup`}>
            Start
          </a>
        </div>
      </div>
    </>
  );
}
