// Settings: the rider's numbers, keys, notifications and phone tabs, and what only the owner may change.
// Null: not one of these pages.

import { readForm } from "../form.js";
import { applyThresholds, skipThresholds } from "./garminthr.js";
import { athleteInfo, refreshAthlete, rideByOf, rideHrZones, runHrZones, setMyPace, setOwner, setRunBy } from "./owner.js";
import { pushZones, restoreZones, withMax } from "./hrsync.js";
import { loadPlan, removeFutureEvents, savePlan, syncPlan } from "./sync.js";
import { refreshReadiness } from "./daily.js";
import { report, testAlert } from "./alerts.js";
import { settingsPage } from "./settingspage.js";
import { getIcuSnap } from "./icuready.js";
import { saveWear, sleepIn } from "./wear.js";
import { gymAhead, saveBody, saveLook } from "./gym.js";
import { setGarminOff } from "./garminoff.js";
import { backupsPage, restoreAction } from "./backupspage.js";
import { connectCallback, connectStart, webhookReady } from "./webhook.js";
import { cleanTabs } from "./layout.js";
import { changeRideTargets } from "./ridetargets.js";
import { parsePace, parseTime, thresholdFromRace } from "./sport.js";
import { GARMIN_MODEL, garminZones, modelById, modelZones, ownZones, validZones } from "./hrmodels.js";
import { garminFor, setGarminKey } from "./account.js";
import { withTimeout } from "./timeout.js";
import { garminExchange, garminGet } from "../garmin/api.js";
import { localDay } from "./visit.js";
import { approveRider, deleteRiderData, listRiders, removeRider, setRiderClaudeKey } from "./rider.js";
import { endSession, sessionHash } from "./auth.js";
import { tellApproved, testMails } from "./mail.js";
import { typedRight } from "./removerider.js";
import { type Env } from "../types.js";
import { FIRST_KINDS, MORE_KINDS, REMIND_HOURS, addDevice, dropDevices, loadPush, sendTo, updatePush, validSub, vapid } from "./push.js";
import { rows } from "./notify.js";
import { kindsOn } from "./pushcard.js";
import { keyPage } from "./setup.js";
import { checkClaudeKey, setOwnerClaudeKey } from "./claude.js";
import { redirect, type Visit } from "./visit.js";

export async function settingsRoutes({ request, env, base, path, url, method, owner, athlete, ctx, today }: Visit): Promise<Response | null> {
  // Copy Garmin's FTP / LTHR into Intervals.icu (or hide the offer on Today until Garmin's numbers change).
  if (path === "/thresholds" && method === "POST" && owner) {
    const form = await readForm(request);
    const val = (k: string, lo: number, hi: number) => {
      const n = Math.round(Number(form.get(k)));
      return Number.isFinite(n) && n >= lo && n <= hi ? n : null;
    };
    const vals = { ftp: val("ftp", 50, 600), lthr: val("lthr", 100, 230) };
    const to = form.get("back");
    const back = base + (to === "readiness" ? "/readiness" : to === "settings" ? "/settings" : "/");
    const hash = to === "settings" ? "#ftp" : "";
    if (!vals.ftp && !vals.lthr) return redirect(back);
    if (form.get("do") === "skip") {
      await skipThresholds(env, vals);
      return redirect(back);
    }
    try {
      const done = await applyThresholds(owner.cred, vals);
      await env.USERS.delete("watts:athlete").catch(() => null);
      // A zone model picked in Settings follows the LTHR, in Intervals.icu too.
      if (vals.lthr && athlete?.myHr?.model && !athlete.myHr.max)
        await athleteInfo(env, owner).then((a) => pushZones(env, owner.cred, a, { model: a.myHr.model })).catch((e) => console.log("zones not updated:", String(e?.message || e)));
      return redirect(`${back}?thr=${done}${hash}`);
    } catch (e: any) {
      console.log("threshold update failed:", String(e?.message || e));
      return redirect(`${back}?threrr=${e?.scope ? "scope" : "failed"}${hash}`);
    }
  }
  if (path === "/settings/readiness" && method === "POST") {
    const plan = await loadPlan(env);
    if (plan) {
      plan.readinessSource = (await readForm(request)).get("source") === "watts" ? "watts" : undefined;
      await savePlan(env, plan);
      if (owner) await refreshReadiness(env, owner, today).catch((e) => report(env, "Reading today's readiness", e));
    }
    return redirect(base + "/settings?readiness=1#source");
  }
  if (path === "/settings" && method === "GET") return settingsPage({ ...ctx, today });
  if (path === "/settings/delete" && method === "POST" && !ctx.isOwner) return deleteMyData(request, ctx);
  if (path === "/settings/ride" && method === "POST") return saveRideTargets(ctx, await readForm(request), today);
  if (path === "/settings/wear" && method === "POST") {
    const [form, icu] = await Promise.all([readForm(request), getIcuSnap(env, today)]);
    const seen = sleepIn(icu), to = await saveWear(env, form, seen);
    if (form.get("back") !== "today") return redirect(`${base}/settings?wear=1#wear`);
    // They wear one, but nothing comes in: how to connect it.
    return redirect(base + (to === "night" && !seen ? "/setup#connect" : "/"));
  }
  if (path === "/settings/pace" && method === "POST") return savePace(ctx, await readForm(request));
  if (path === "/settings/hrzones" && method === "POST") return saveHrZones(ctx, await readForm(request));
  if (path === "/settings/garmin" && method === "POST") return garminAction(ctx, await readForm(request));
  if (path.startsWith("/push/") && method === "POST") return pushAction(request, env, path, base);
  if (path === "/settings/push" && method === "POST") return savePushKinds(ctx, request);
  if (path === "/settings/tabs" && method === "POST") return saveTabs(ctx, await readForm(request));
  if (path === "/settings/figure" && method === "POST") {
    const form = await readForm(request);
    await saveBody(env, String(form.get("body") || ""));
    await saveLook(env, String(form.get("look") || ""), !!form.get("first"));
    return form.get("ask") ? new Response(null, { status: 204 }) : redirect(`${base}/settings?figure=saved#figure`);
  }
  if (path === "/settings/claude" && method === "POST") return claudeKeyAction(ctx, await readForm(request));
  // Picking the account, riders and the Intervals.icu webhook are the owner's.
  if (path.startsWith("/settings/") && !ctx.isOwner) return redirect(base + "/settings");
  if (path === "/settings" && method === "POST" && !ctx.isOwner) return redirect(base + "/settings");
  if (path === "/settings/riders" && method === "POST") return ridersAction(ctx, await readForm(request));
  if (path === "/settings/garminkeys" && method === "POST") {
    await setGarminOff(env, (await readForm(request)).get("to") === "off");
    return redirect(`${base}/settings?garminkeys=1#garminkeys`);
  }
  if (path === "/settings/alerts" && method === "POST") {
    const why = await testAlert(env);
    return redirect(`${base}/settings?alert=${why ? encodeURIComponent(why) : "sent"}#errors`);
  }
  if (path === "/settings/backups" && method === "GET") return backupsPage(ctx);
  if (path === "/settings/backups" && method === "POST") return restoreAction(ctx, await readForm(request));
  if (path === "/settings/connect" && method === "GET" && webhookReady(env)) return connectStart(env, url.origin + base + "/settings/connected");
  if (path === "/settings/connected" && method === "GET" && webhookReady(env)) {
    const res = await connectCallback(env, request);
    return redirect(`${base}/settings?${res.error ? "hookerr=" + encodeURIComponent(res.error) : "hooked=1"}#icu`);
  }
  if (path === "/settings" && method === "POST") {
    const form = await readForm(request);
    const ok = await setOwner(env, String(form.get("owner") || ""));
    return redirect(`${base}/settings?${ok ? "saved=1" : "err=1"}`);
  }
  return null;
}

// Settings, Phone tabs: the four tabs a rider wants on their phone. Each select saves as it changes; picking a page
// another slot already shows swaps the two. "reset" goes back to the defaults.
async function saveTabs({ env, base }: any, form: any) {
  if (form.get("reset")) {
    await env.USERS.delete("watts:tabs");
    return redirect(`${base}/settings?tabs=reset#tabs`);
  }
  const old = cleanTabs(await env.USERS.get("watts:tabs", "json").catch(() => null));
  const picked = [0, 1, 2, 3].map((i) => String(form.get("t" + i) ?? old[i]));
  for (let i = 0; i < 4; i++) {
    if (picked[i] === old[i]) continue;
    const j = picked.findIndex((p, k) => k !== i && p === picked[i]);
    if (j >= 0) picked[j] = old[i];
  }
  await env.USERS.put("watts:tabs", JSON.stringify(cleanTabs(picked)));
  return redirect(`${base}/settings?tabs=saved#tabs`);
}

// What rides go by (power or heart rate), or the threshold heart rate of a rider without zones: it's set in
// Intervals.icu, and the zones follow from it (5 zones, % of threshold).
async function saveRideTargets({ env, base, athlete, owner }: any, form: any, today: string) {
  const back = (q: string) => redirect(`${base}/settings?${q}#ridetargets`);
  if (form.get("lthr") != null) {
    const lthr = Math.round(Number(form.get("lthr")));
    if (!(lthr >= 100 && lthr <= 230)) return back("lthrerr=bad");
    if (!owner) return back("lthrerr=failed");
    try {
      await applyThresholds(owner.cred, { lthr });
      const now = await refreshAthlete(env, owner);
      if (!rideHrZones(now)) await pushZones(env, owner.cred, withMax(now, lthr), { model: "5" });
    } catch (e: any) {
      console.log("threshold heart rate not saved:", String(e?.message || e));
      return back(e?.scope ? "lthrerr=scope" : "lthrerr=failed");
    }
    // The coming rides were sent as zones; with the bpm known they are sent again.
    const plan = await loadPlan(env);
    const ok = !plan || (await syncPlan(owner.cred, plan, today, { all: true }).then(() => savePlan(env, plan), () => false)) !== false;
    return back(ok ? "ride=saved" : "ride=nosync");
  }
  const to = rideByOf(form);
  if (!to) return back("");
  return back((await changeRideTargets(env, owner, athlete, to, today)) ? "ride=saved" : "ride=nosync");
}

async function savePace({ env, base, athlete }: any, form: any) {
  const back = (q: string) => redirect(`${base}/settings?${q}#pace`);
  if (form.get("runby")) {
    await setRunBy(env, form.get("runby") === "hr" && athlete?.runLthr ? "hr" : "pace");
    return redirect(`${base}/settings?runby=saved#targets`);
  }
  if (form.get("clear")) {
    await setMyPace(env, null);
    return back("pace=cleared");
  }
  let speed = null;
  const p = parsePace(form.get("pace"));
  if (p) speed = Math.round((1000 / p) * 10000) / 10000;
  else if (form.get("race")) speed = thresholdFromRace(Number(form.get("race")), parseTime(form.get("time")));
  if (!speed) return back("pace=bad");
  await setMyPace(env, speed);
  return back("pace=saved");
}

const GARMIN_MS = 15000;

// Heart rate zones: a zone model, Garmin's zones (Sync from Garmin), the top bpm of each zone changed by hand (z1.. for runs, b1.. for rides), or back
// to the rider's Intervals.icu zones. Saved here and in Intervals.icu (hrsync.ts). Numbers that are just the model's
// aren't kept, so they follow the LTHR. sync: write the zones to Intervals.icu again, when it has others.
async function saveHrZones({ env, base, athlete, owner }: any, form: any) {
  const back = (q: string) => redirect(`${base}/settings?${q}#hrzones`);
  const same = (a: any, b: any) => JSON.stringify(a) === JSON.stringify(b);
  if (!owner || !athlete) return back("hr=failed");
  const save = async (work: Promise<void>, q: string) => {
    try {
      await work;
      return back(q);
    } catch (e: any) {
      console.log("zones not saved:", String(e?.message || e));
      return back(e?.scope ? "hr=scope" : "hr=failed");
    }
  };
  if (form.get("reset") || form.get("model") === "icu") return save(restoreZones(env, owner.cred), "hr=reset");
  const my = athlete.myHr, m = modelById(my?.model);
  if (form.get("sync") && my) return save(pushZones(env, owner.cred, athlete, my.max ? my : { model: my.model }), "hr=saved");
  if (form.get("model") === GARMIN_MODEL) {
    const g = garminFor(owner);
    if (!g) return back("hr=garmin");
    const at = new Date().toISOString();
    const zones = garminZones(await withTimeout(garminGet(env, g, "/biometric-service/heartRateZones/v2"), GARMIN_MS, "Garmin zones").catch((e: any) => console.log("Garmin zones not read:", String(e?.message || e))));
    if (!zones) return back("hr=garmin");
    return save(pushZones(env, owner.cred, athlete, { model: GARMIN_MODEL, max: zones.run, ride: zones.ride, at }), "hr=saved");
  }
  if (form.get("model")) {
    const pick = modelById(form.get("model"));
    if (!pick || !modelZones(pick, athlete, "run") || !modelZones(pick, athlete, "ride")) return back("hr=need");
    return save(pushZones(env, owner.cred, athlete, { model: pick.id }), "hr=saved");
  }
  const n = runHrZones(athlete)?.max.length || 7;
  const read = (k: string) => Array.from({ length: n }, (_, i) => Number(form.get(k + (i + 1))));
  const max = read("z"), sentRide = form.get("b1") != null;
  let ride: any = sentRide ? read("b") : ownZones(athlete, "ride")?.max || null;
  if (!validZones(max) || (sentRide && !validZones(ride))) return back("hr=bad");
  const std = (sport: "run" | "ride") => (m ? modelZones(m, athlete, sport) : (sport === "run" ? athlete.runHr : athlete.rideHr)?.max);
  const stdRide = !ride || same(ride, std("ride"));
  if (same(max, std("run")) && stdRide) {
    // Nothing changed by hand: the model as it is, or Intervals.icu's zones.
    if (m) return save(pushZones(env, owner.cred, athlete, { model: m.id }), "hr=saved");
    if (!my) return back("hr=saved");
  }
  // Garmin's zones saved as they are stay Garmin's.
  if (my?.model === GARMIN_MODEL && same(max, my.max) && same(ride, my.ride)) return save(pushZones(env, owner.cred, athlete, my), "hr=saved");
  // Without a model, rides left at Intervals.icu's zones keep following them.
  if (!m && stdRide && !my?.ride) ride = null;
  return save(pushZones(env, owner.cred, athlete, { ...(m ? { model: m.id } : {}), max, ...(ride ? { ride } : {}) }), "hr=saved");
}

export async function deleteMyData(request: any, { env, sharedEnv, base, owner, riderId, athlete }: any) {
  const plan = await loadPlan(env).catch(() => null);
  const today = localDay(athlete?.timezone);
  const left = plan && owner ? await removeFutureEvents(owner.cred, plan, today, new Set(), gymAhead(plan, today).map((x) => x.e.ev).filter((id) => id != null)) : [];
  if (left.length) await report(sharedEnv, "Taking a deleted rider's workouts off their calendar", `Intervals.icu didn't delete ${left.length} of them.`);
  await deleteRiderData(sharedEnv, riderId);
  await removeRider(sharedEnv, riderId);
  return redirect(base + "/", { "set-cookie": await endSession(request, sharedEnv, base) });
}

async function ridersAction({ sharedEnv, base }: any, form: any) {
  const id = String(form.get("id") || "");
  const action = form.get("action");
  if (action === "approve") {
    if (!(await approveRider(sharedEnv, id))) return redirect(`${base}/settings?full=1#riders`);
    const mail = await tellApproved(sharedEnv, id).catch(() => "failed");
    return redirect(`${base}/settings${mail === "none" ? "" : "?mail=" + mail}#riders`);
  }
  if (action === "testmail") {
    const t = await testMails(sharedEnv);
    return redirect(`${base}/settings?${new URLSearchParams({ mail: "test", ...(t.owner ? { mailowner: t.owner } : {}), ...(t.rider ? { mailrider: t.rider } : {}) })}#riders`);
  }
  if (action === "remove" && id) {
    const rider = (await listRiders(sharedEnv))[id];
    if (rider?.approved && !typedRight(form.get("typed"), id, rider.name)) return redirect(`${base}/settings?remove=name#riders`);
    await removeRider(sharedEnv, id);
    await deleteRiderData(sharedEnv, id);
  }
  return redirect(`${base}/settings#riders`);
}

// Notifications on one device: on (the browser's subscription), off, and a test message to it. Called from the
// Settings card's script (PUSH_JS in settingspage.tsx), answered as JSON.
async function pushAction(request: Request, env: Env, path: string, base: string) {
  const x = await request.json<any>().catch(() => null);
  if (!x?.endpoint) return Response.json({ ok: false }, { status: 400 });
  if (path === "/push/on") {
    if (!validSub(x)) return Response.json({ ok: false }, { status: 400 });
    await addDevice(env, x, await sessionHash(request), !base);
    return Response.json({ ok: true });
  }
  if (path === "/push/off") {
    await dropDevices(env, (s) => s.endpoint === x.endpoint);
    return Response.json({ ok: true });
  }
  if (path !== "/push/test") return Response.json({ ok: false }, { status: 404 });
  const sub = (await loadPush(env)).subs.find((s) => s.endpoint === x.endpoint);
  const v = sub && (await vapid(env));
  const out = v ? await sendTo(v, sub, { title: "It works", body: rows(["Title", "the news, in a few words"], ["Lines", "one fact each, like today's workout"], "Tap a message to open its page"), path: "/", tag: "test" }, { ttl: 300, urgent: true }) : "gone";
  if (sub && out === "gone") await dropDevices(env, (s) => s.endpoint === x.endpoint);
  return Response.json({ ok: out === "ok", gone: out === "gone" });
}

// Which messages the coach sends, and the hour of the reminder; the card's script saves each change as it's made
// (no reload), without scripts the form has a Save button.
async function savePushKinds({ env, base }: any, request: Request) {
  const form: any = await readForm(request);
  const off = FIRST_KINDS.filter((k) => form.get(k) !== "1"), on = MORE_KINDS.filter((k) => form.get(k) === "1");
  const hour = Number(form.get("hour"));
  const rec = await updatePush(env, (r) => {
    if (off.length) r.off = off;
    else delete r.off;
    if (on.length) r.on = on;
    else delete r.on;
    if (Number.isInteger(hour) && hour >= REMIND_HOURS[0] && hour <= REMIND_HOURS[1]) r.hour = hour;
  });
  return form.get("js") ? Response.json({ ok: true, on: kindsOn(rec!) }) : redirect(`${base}/settings?push=saved#notifications`);
}

async function garminAction({ sharedEnv, base, owner, isOwner }: any, form: any) {
  const back = (q: string) => redirect(`${base}${keyPage(form)}?${q}#garmin`);
  const err = (m: string|number|boolean) => back("garminerr=" + encodeURIComponent(m));
  const id = owner?.athleteId;
  if (!id) return err("Pick an Intervals.icu account first.");
  if (form.get("action") === "remove") {
    await setGarminKey(sharedEnv, id, null);
    return back("garmin=removed");
  }
  if (owner.garminOff) return err("Garmin keys are turned off for now, so yours wasn't saved.");
  const key = String(form.get("gkey") || "").trim();
  if (!/^[\x21-\x7e]{8,1024}$/.test(key)) return err("Paste your Garmin API key.");
  // Riders replacing a key already agreed when they first added it.
  if (!isOwner && !owner.garminKey && form.get("consent") !== "1") return err("Please tick the box to confirm you understand how your key is used.");
  let token;
  try {
    token = await garminExchange(key);
  } catch (e: any) {
    return err(String(e?.message || e).replace(/ Create a new one in Garmin Connect.*$/, " Create a new one in Garmin Connect and paste it here.").slice(0, 300));
  }
  if (!(await setGarminKey(sharedEnv, id, key, token))) return err("Couldn't find your account record. Sign out and sign in with Intervals.icu again.");
  return back("garmin=saved");
}

// Your own Anthropic key for your coach chat: checked with Anthropic, then saved encrypted; or removed. A rider's
// goes on their record, the owner's in the owner's space (it then wins over the ANTHROPIC_API_KEY secret).
async function claudeKeyAction({ env, sharedEnv, base, riderId, isOwner }: any, form: any) {
  const back = (q: string) => redirect(`${base}${keyPage(form)}?${q}#claude`);
  const err = (m: string) => back("claudeerr=" + encodeURIComponent(m));
  if (form.get("action") === "remove") {
    if (isOwner) await setOwnerClaudeKey(env, null);
    else await setRiderClaudeKey(sharedEnv, riderId, null);
    return back("claude=removed");
  }
  const key = String(form.get("ckey") || "").trim();
  if (!/^sk-ant-[\w-]{20,300}$/.test(key)) return err("Paste your Anthropic API key (it starts with sk-ant-).");
  const why = await checkClaudeKey(sharedEnv, key);
  if (why) return err(why);
  if (isOwner) {
    await setOwnerClaudeKey(env, key);
    return back("claude=saved");
  }
  if (!(await setRiderClaudeKey(sharedEnv, riderId, key))) return err("Couldn't find your account record. Sign out and sign in with Intervals.icu again.");
  return back("claude=saved");
}
