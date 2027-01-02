// "Strength and mobility" (from the Plan page's pencil menu): who plans each strength day, how much mobility, and the
// rider's equipment. The rides don't change here: the days themselves are part of the usual week.
import { calendarFailed } from "./alerts.js";
import { KIT, KITS } from "./exercises.js";
import { cleanKit, saveKit } from "./gym.js";
import { MOB_WEEK, autoDays, fillGym, gymStages, type GymAuto } from "./gymplan.js";
import { logChanges } from "./adapt.js";
import { loadPlan, savePlan, syncPlan } from "./sync.js";
import { Hero } from "./pageparts.js";
import { wattsPage } from "./layout.js";
import type { Kit } from "./exercises.js";
import type { Day, Env, Plan } from "../types.js";

const redirect = (to: string) => new Response(null, { status: 303, headers: { location: to } });

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

const Pick = ({
  name,
  value,
  title,
  sub,
  checked,
}: {
  name: string;
  value: string;
  title: string;
  sub?: string;
  checked: boolean;
}) => (
  <label class="opt">
    <input type="radio" name={name} value={value} checked={checked} />
    <span>
      <b>{title}</b>
      {sub ? <small>{sub}</small> : null}
    </span>
  </label>
);

export function gymPlanPage(base: string, plan: Plan, kit: Kit[] | null, today: Day) {
  const g = plan.gymAuto as GymAuto | undefined,
    days = plan.strength || [],
    mine = autoDays(plan),
    stages = mine.length ? gymStages(plan, today) : [];
  // Someone with a coach has lifted before; the choice stays once it's made.
  const fresh = g ? g.fresh : false;
  return wattsPage(
    base,
    "Strength and mobility",
    <div class="tday gymplan">
      <a class="back" href={`${base}/plan`}>
        ← Plan
      </a>
      <Hero eyebrow="Optional" title="Strength and mobility">
        <p class="lead">Your rides and runs stay as they are.</p>
      </Hero>
      <form method="post" action={`${base}/plan/strength`}>
        <h2>Who plans your strength days?</h2>
        {days.length ? (
          <>
            {days.map((d) => (
              <div class="actrow">
                <span id={`who${d}`}>
                  <b>{DAYS[d - 1]}</b>
                </span>
                <span class="who" role="radiogroup" aria-labelledby={`who${d}`}>
                  <label>
                    <input type="radio" name={`who${d}`} value="coach" checked={!mine.includes(d)} />
                    <span>My coach</span>
                  </label>
                  <label>
                    <input type="radio" name={`who${d}`} value="app" checked={mine.includes(d)} />
                    <span>Watts Next</span>
                  </label>
                </span>
              </div>
            ))}
            <p class="note">
              On a “My coach” day nothing is added: you do your own session. On a “Watts Next” day you get one from the
              library that fits the week, and you can swap it any time.
            </p>
          </>
        ) : (
          <p class="note">Your week has no strength days yet.</p>
        )}
        <div class="actrow">
          <span>
            <b>Other days?</b>
            <small>Strength days are part of your usual week.</small>
          </span>
          <a class="btn ghost small" href={`${base}/plan/week`}>
            Change
          </a>
        </div>
        {stages.length ? (
          <>
            <h2>What Watts Next plans</h2>
            <dl class="stages">
              {stages.map(([n, sub, when]) => (
                <div>
                  <dt>{when}</dt>
                  <dd>
                    <b>{n}</b>
                    <small>{sub}</small>
                  </dd>
                </div>
              ))}
            </dl>
          </>
        ) : null}
        {days.length ? (
          <label class="actrow f-switch">
            <span>
              <b>I'm new to lifting</b>
              <small>Starts Watts Next's sessions with three lighter weeks.</small>
            </span>
            <input type="checkbox" role="switch" name="fresh" value="1" checked={fresh} />
          </label>
        ) : null}
        <h2>Mobility</h2>
        <p class="note mt-0">On easy and rest days, never on a hard day. It adds no training load.</p>
        <div class="opts two">
          <Pick name="mob" value="0" title="None" sub="Add one yourself any day" checked={!g?.mob} />
          <Pick name="mob" value="10" title="10 minutes" sub={`${MOB_WEEK[10]} times a week`} checked={g?.mob === 10} />
          <Pick name="mob" value="30" title="Half an hour" sub="Twice a week" checked={g?.mob === 30} />
          <Pick name="mob" value="60" title="An hour" sub="Once a week, best on a rest day" checked={g?.mob === 60} />
        </div>
        <h2>Your equipment</h2>
        <p class="note mt-0">Sessions only use what you tick. Nothing ticked means no equipment.</p>
        <div class="chks">
          {KITS.map((k) => (
            <label class="chk">
              <input type="checkbox" name="kit" value={k} checked={!!kit?.includes(k)} />
              <span>{KIT[k]}</span>
            </label>
          ))}
        </div>
        <div class="actrow savrow">
          <span>
            <b>Save</b>
            <small>The next two weeks go to your Intervals.icu calendar.</small>
          </span>
          <button type="submit" class="ghost small">
            Save
          </button>
        </div>
      </form>
    </div>,
    { active: "/plan" },
  );
}

export async function saveGymPlan(ctx: any, form: any, today: Day) {
  const { env, base, owner } = ctx,
    plan = await loadPlan(env);
  if (!plan) return redirect(base + "/plan/new");
  const kit = await saveKit(env, form.getAll("kit").map(String)),
    old = plan.gymAuto as GymAuto | undefined,
    mob = Number(form.get("mob"));
  const g: GymAuto = {
    days: (plan.strength || []).filter((d) => form.get("who" + d) === "app"),
    mob: MOB_WEEK[mob] ? (mob as GymAuto["mob"]) : 0,
    fresh: form.get("fresh") === "1",
    kit,
    from: old?.from || today,
  };
  // The light weeks count from when Watts Next started planning strength.
  if (g.days.length && !old?.days.length) g.from = today;
  if (g.fresh && !old?.fresh) g.from = today;
  if (JSON.stringify(old) === JSON.stringify(g) || (!old && !g.days.length && !g.mob))
    return redirect(`${base}/plan?gym=1`);
  if (g.days.length || g.mob) plan.gymAuto = g;
  else delete plan.gymAuto;
  let late = "";
  fillGym(plan, today);
  if (owner) await syncPlan(owner.cred, plan, today).catch(() => (late = "&gymlate=1"));
  const names = g.days.map((d) => DAYS[d - 1]).join(" and ");
  logChanges(
    plan,
    [
      {
        date: today,
        kind: "week",
        text: `Strength: ${names ? `Watts Next plans ${names}` : "all days are your coach's"}. Mobility: ${g.mob ? `${g.mob} min, ${MOB_WEEK[g.mob] === 1 ? "once" : MOB_WEEK[g.mob] === 2 ? "twice" : "3 times"} a week` : "none planned"}.`,
      },
    ],
    today,
  );
  await savePlan(env, plan);
  return redirect(`${base}/plan?gym=1${late}`);
}

/** The equipment was changed in the library: planned sessions ahead follow. */
export async function kitChanged(env: Env, owner: any, picked: string[], today: Day) {
  const plan = await loadPlan(env),
    g = plan?.gymAuto as GymAuto | undefined,
    kit = cleanKit(picked);
  if (!plan || !g || g.kit.join() === kit.join()) return;
  g.kit = kit;
  fillGym(plan, today);
  if (owner) await syncPlan(owner.cred, plan, today).catch((e) => calendarFailed(env, e));
  await savePlan(env, plan);
}
