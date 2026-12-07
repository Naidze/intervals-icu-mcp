// Workout photos in the coach chat: a photo of a gym whiteboard or notes (often in Lithuanian shorthand) becomes
// a planned workout. The coach reads it with the MCP's photo guide (texts.js, editable in /admin), shows the steps,
// the date and the power graph in the chat, and saves only when the rider says yes.
//
// GLM 4.7 Flash (the chat's first AI) reads text only, so photos go to Gemini Flash first (its free tier takes
// images) and to a Workers AI vision model (ai-config.js visionModel) when Gemini fails. The page shrinks the photo
// before sending it (about 1600 px, JPEG), so it stays well inside both limits.
//
// Saving: a ride goes on the plan for that day (in place of the planned ride, like a ride the coach built) and
// syncs to Intervals.icu with the rest of the plan; on a day outside the plan it goes straight to Intervals.icu.
// A strength session goes to Intervals.icu as WeightTraining, and the day becomes a strength day on the plan.

import { DATE_RE, addDays, escapeHtml as esc } from "../util.js";
import { intervals } from "../intervals/api.js";
import { getConfig } from "../texts.js";
import { isStrengthDay, logChanges } from "./adapt.js";
import { AI_CONFIG } from "./ai-config.js";
import { parseSteps, placeCustom } from "./custom.js";
import { TooSlow, askJSON, generate, hasGemini, readJSON, textOf, withTimeout, withWeekdays } from "./gemini.js";
import { longDur, powerGraph, stepRows, summaryLine, zoneLegend } from "./graph.js";
import { makeStrength } from "./manage.js";
import { weekOf } from "./plan.js";
import { syncPlan } from "./sync.js";
import { flatten, toIntervalsText } from "./workouts.js";
import { unitsFor } from "./sport.js";
import { hasWorkersAI, replyText } from "./workersai.js";
import type { Day, Env, Plan, Workout } from "../types.js";

export const visionModel = (env: Env) => env.WORKERS_VISION_MODEL || AI_CONFIG.visionModel;
export const hasVision = (env: Env) => hasGemini(env) || hasWorkersAI(env);

// The page sends a JPEG data URL; without JavaScript the form sends the file itself.
const MAX_PHOTO = 8 * 1024 * 1024, MAX_THUMB = 80 * 1024;
const DATA_URL = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/;

// { mime, data (base64) } from the form's photo field, or null.
export async function photoFromForm(form) {
  const v = form.get("photo");
  if (typeof v === "string") {
    const m = v.length <= MAX_PHOTO * 1.4 && DATA_URL.exec(v);
    return m ? { mime: m[1], data: m[2] } : null;
  }
  if (v && typeof v.arrayBuffer === "function" && v.size > 0 && v.size <= MAX_PHOTO && /^image\/(jpeg|png|webp|heic|heif)$/.test(v.type)) {
    const bytes = new Uint8Array(await v.arrayBuffer());
    let bin = "";
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return { mime: v.type, data: btoa(bin) };
  }
  return null;
}
// The small copy kept in the chat history (made by the page), or null.
export function thumbFromForm(form) {
  const v = form.get("thumb");
  return typeof v === "string" && v.length <= MAX_THUMB && DATA_URL.test(v) ? v : null;
}

// Steps 1-3 of the photo guide (reading the photo); the rest is about the MCP's own tools.
async function guideRules(env: Env) {
  const guide = await getConfig(env, "guide");
  const lines = guide.split("\n").filter((l) => /^[123]\.\s/.test(l.trim()));
  return lines.length ? lines.join("\n") : guide;
}

const FORMAT = `Answer with one JSON object only:
{"kind": "ride" | "run" | "strength" | "none", "name": short title, "date": "YYYY-MM-DD", "lines": [every line of the photo as written],
 "steps": [ride or run steps], "exercises": ["one line per exercise with its sets and reps, e.g. Pull-ups: 4 × 8"], "question": "", "note": ""}
Ride steps, in % of FTP: {"minutes": 10, "from_percent": 45, "to_percent": 70, "label": "Warm-up"} (ramp), {"minutes": 20, "percent": 65, "label": "Z2"} (steady),
{"repeat": 4, "steps": [{"minutes": 3, "percent": 110, "label": "Z5"}, {"minutes": 3, "percent": 50, "label": "Easy"}]} (repeats, one level only).
kind "run" for a running workout (run, jog, tempo run, km reps, strides, bėgimas): steps the same way but in % of threshold pace (as speed, higher is faster):
easy 75-82, warm-up ramp 70-80, steady/marathon 88-92, tempo 92-95, threshold 97-100, 10 km pace 102-104, 5 km/VO2max 105-110, strides 115-125, jog recovery 65-72.
Distance reps become time at that pace (e.g. 1 km at threshold is about the threshold pace in minutes; use 4 min when it isn't known).
Seconds are fractions of a minute (30 s = 0.5). Labels are short (a zone or "Warm-up", "Easy", "Cool-down").
The rest between reps ("T 15 s", or an easy bit after each rep) goes inside the repeat, after the work step, never as a separate step after it.
kind "none" when the photo isn't a workout. "question": only when a line is unreadable or ambiguous, ask about that line only; else "".
"note": one short sentence on anything you assumed, else "".`;

const datesLine = (today: Day) => withWeekdays(`Today is ${today}. Tomorrow is ${addDays(today, 1)}. The next days: ${[2, 3, 4, 5, 6].map((n) => addDays(today, n)).join(", ")}.`);

async function photoPrompt(env: Env, today: Day, ftp) {
  return `You read photos of workouts (a gym whiteboard, notes, a screenshot) for the athlete's cycling and running training app and turn them into a workout.
${await guideRules(env)}
Date: the day the rider's message asks for ("for tomorrow", "on Friday"), else today. Use the weekdays written next to the dates below.
${datesLine(today)}${ftp ? ` Rider FTP ${ftp} W.` : ""}
${FORMAT}`;
}

// What a reply from either AI turns into: a checked draft, or { error } with what to tell the rider.
export function toDraft(o, today: Day, ftp) {
  if (!o || typeof o !== "object") return { error: "I couldn't read a workout in that photo. Try a sharper, closer photo, or type it out." };
  const kind = o.kind === "strength" ? "strength" : o.kind === "ride" ? "ride" : o.kind === "run" ? "run" : null;
  if (!kind) return { error: String(o.question || "").trim().slice(0, 300) || "That doesn't look like a workout to me. Send a photo of the whiteboard or your notes." };
  const lines = (Array.isArray(o.lines) ? o.lines : []).map((l) => String(l).trim().slice(0, 120)).filter(Boolean).slice(0, 40);
  const date = DATE_RE.test(String(o.date || "")) && o.date >= today && o.date <= addDays(today, 90) ? o.date : today;
  const d: any = { kind, name: String(o.name || "").trim().slice(0, 60) || (kind === "strength" ? "Strength session" : kind === "run" ? "Run from photo" : "Workout from photo"), date, lines, ftp: ftp || null, status: "pending" };
  const q = String(o.question || "").trim().slice(0, 300);
  const note = String(o.note || "").trim().slice(0, 300);
  if (q) d.question = q;
  if (note) d.note = note;
  if (kind !== "strength") {
    const steps = restInside(parseSteps(o.steps));
    if (!steps) return { error: q || "I could read the photo but couldn't make the steps out. Try a sharper photo, or type the workout." };
    const total = flatten(steps).reduce((a, s) => a + s.d, 0);
    if (total < 5 * 60 || total > 6 * 3600) return { error: "The workout I read doesn't add up to a sensible length (5 minutes to 6 hours). Try a sharper photo, or type it." };
    d.steps = steps;
  } else {
    d.exercises = (Array.isArray(o.exercises) ? o.exercises : []).map((e) => String(e).trim().slice(0, 120)).filter(Boolean).slice(0, 30);
    if (!d.exercises.length) d.exercises = lines.length ? lines : ["Strength session"];
  }
  return d;
}

// A repeat of one work step followed by a short easy step: that's the rest between reps, written outside the repeat
// by mistake ("13 x 30 s Z4, T 15 s" read as 13 × 30 s, then 15 s easy once). It goes inside.
export function restInside(steps) {
  if (!steps) return steps;
  const out = [];
  for (let i = 0; i < steps.length; i++) {
    const s = steps[i], n = steps[i + 1];
    if (s.reps > 1 && s.steps.length === 1 && !s.steps[0].reps && n && !n.reps && n.p != null && n.p <= 60 && n.d <= Math.max(120, s.steps[0].d * 2)) {
      out.push({ ...s, steps: [...s.steps, n] });
      i++;
    } else out.push(s);
  }
  return out;
}

// Reads the photo: Gemini first, the Workers AI vision model when Gemini fails, is too slow or answers with
// something that isn't JSON. Returns a draft or { error }.
const PHOTO_BUDGET_MS = 45000;
export async function readPhoto(env: Env, photo, caption, today: Day, ftp) {
  const scale = env.COACH_TIME_SCALE ?? 1;
  const end = Date.now() + PHOTO_BUDGET_MS * scale;
  const system = await photoPrompt(env, today, ftp);
  const ask = caption ? `The rider's message with the photo: "${caption}"` : "The rider sent this photo without a message.";
  const order = [hasGemini(env) && "gemini", hasWorkersAI(env) && "workers-ai"].filter(Boolean);
  let err = null;
  for (let i = 0; i < order.length; i++) {
    const ai = order[i], more = i < order.length - 1;
    const left = end - Date.now();
    if (left < 2000 * scale) break;
    const ms = more ? Math.max(1000, left * 0.55) : left;
    try {
      let text;
      if (ai === "gemini") {
        const parts = await generate(
          env,
          { systemInstruction: { parts: [{ text: system }] }, contents: [{ role: "user", parts: [{ inline_data: { mime_type: photo.mime, data: photo.data } }, { text: ask }] }] },
          { json: true, maxTokens: 3000, fast: true, timeoutMs: ms }
        );
        text = textOf(parts);
      } else {
        const run = env.AI.run(visionModel(env), {
          messages: [
            { role: "system", content: system },
            { role: "user", content: [{ type: "text", text: ask }, { type: "image_url", image_url: { url: `data:${photo.mime};base64,${photo.data}` } }] },
          ],
          max_tokens: 3000,
          temperature: 0.2,
        });
        text = replyText(await withTimeout(run, ms, "Workers AI"));
      }
      const o = readJSON(text);
      if (o) return { ...toDraft(o, today, ftp), via: ai };
      console.log(`photo: ${ai} answer unreadable: ${String(text).slice(0, 200)}`);
      err = err || new Error("unreadable");
    } catch (e: any) {
      console.log(`photo: ${ai} failed: ${String(e?.message || e).slice(0, 200)}`);
      err = err || e;
    }
  }
  throw err || new TooSlow("Reading the photo");
}

// ---- after the preview: yes, no, or a change ----

// "create" after the coach shows a workout means save that workout (the coach once skipped a ride on it instead).
export const isYes = (t) => /^\s*((yes|ok|okay|sure),?\s*(please\s*)?)?(y|yes|yep|yeah|yup|ok|okay|sure|save( it)?|create( it)?|add( it)?|schedule( it)?|book it|put it (in|on)|looks good|perfect|great|do it|go ahead|let'?s do it|taip|gerai|tinka|sukurk|išsaugok)\b[\s.!👍]*(please)?[\s.!]*$/i.test(t);
export const isNo = (t) => /^\s*(no|nope|cancel|don'?t( save)?|ne|nereikia)\b[\s.!]*$/i.test(t);

const REVISE_FORMAT = `${FORMAT}
Also add "intent": "change" when the rider's message corrects or answers something about this workout (a line, a step, the date, the name), or "other" when it's about something else (then copy the draft unchanged).`;

// The rider's message while a preview waits: a change to the draft (a new draft), or null when it's about
// something else. Text AIs only: the photo's lines are in the draft.
export async function reviseDraft(env: Env, draft, text, today: Day) {
  const system = `You fix a workout ${draft.from === "coach" ? "the coach built" : "that was read from a photo"} for a cycling and running training app, following the athlete's message.
${await guideRules(env)}
${datesLine(today)}${draft.ftp ? ` Rider FTP ${draft.ftp} W.` : ""}
${REVISE_FORMAT}`;
  const current = { kind: draft.kind, name: draft.name, date: draft.date, lines: draft.lines || [], ...(draft.steps ? { steps: draft.steps.map(stepOut) } : {}), ...(draft.exercises ? { exercises: draft.exercises } : {}) };
  const prompt = withWeekdays(`The workout as read now:\n${JSON.stringify(current)}\n\nThe rider says: "${text}"`);
  const { text: out, via } = await askJSON(env, system, prompt, 3000, { timeoutMs: 35000 * (env.COACH_TIME_SCALE ?? 1) });
  const o = readJSON(out);
  if (!o || o.intent !== "change") return null;
  const d = toDraft(o, today, draft.ftp);
  return { ...d, ...(d.error ? {} : keepSource(draft)), via };
}
// Our step back to the AI's shape.
const stepOut = (s) =>
  s.reps ? { repeat: s.reps, steps: s.steps.map(stepOut) } : { minutes: Math.round((s.d / 60) * 100) / 100, ...(s.p != null ? { percent: s.p } : { from_percent: s.from, to_percent: s.to }), ...(s.label ? { label: s.label } : {}) };

// Saves the draft for `date`. Mutates the plan (when there is one). Returns { text, changes } or { error }.
export async function saveDraft({ owner }, plan, draft, date, today) {
  if (!owner?.cred && draft.from === "coach" && plan && weekOf(plan, date)) return saveToPlan(plan, draft, date, today);
  if (!owner?.cred) return { error: "Pick your Intervals.icu account in Settings first, then try again." };
  if (!DATE_RE.test(date) || date < today) return { error: "Pick today or a later day." };
  const changes = [];
  const onPlan = plan && weekOf(plan, date);
  if (draft.kind === "ride" || draft.kind === "run") {
    const coach = draft.from === "coach";
    const about = [coach ? "" : "From your workout photo.", draft.note || (coach ? "Built by your coach from what you asked for." : "")].filter(Boolean).join(" ");
    const sport = draft.kind;
    if (onPlan) {
      const res = placeCustom(plan, { name: draft.name, about, steps: draft.steps, sport }, date, today);
      if (!res.error) {
        changes.push({ date: today, kind: "coach", text: `Coach: ${res.text}${coach ? "" : " (from your photo)"}` });
        logChanges(plan, changes, today);
        await syncPlan(owner.cred, plan, today);
        return { text: `Saved ${draft.name} for ${dayName(date, today)} (${longDur(res.workout.duration)}). It's on your plan and in Intervals.icu.`, planChanged: true };
      }
    }
    // Outside the plan, or a finished ride already there: straight to Intervals.icu.
    const thr = draftThr(draft);
    await putEvent(owner.cred, { type: sport === "run" ? "Run" : "Ride", date, name: draft.name, description: `${about}\n\n${toIntervalsText(draft.steps, sport === "run" ? { sport, pace: thr.pace, by: thr.runBy, hrZones: thr.hrZones } : {})}`, id: `train-photo-${date}` });
    return { text: `Saved ${draft.name} for ${dayName(date, today)} (${longDur(flatten(draft.steps).reduce((a, s) => a + s.d, 0))}) in Intervals.icu.` };
  }
  await putEvent(owner.cred, { type: "WeightTraining", date, name: draft.name, description: draft.exercises.join("\n"), id: `train-photo-lift-${date}` });
  if (onPlan && !isStrengthDay(plan, date)) {
    const res = makeStrength(plan, date, today);
    if (!res.error) {
      logChanges(plan, [{ date: today, kind: "coach", text: `Coach: ${res.text}` }, ...(res.changes || [])], today);
      await syncPlan(owner.cred, plan, today);
      return { text: `Saved ${draft.name} for ${dayName(date, today)} in Intervals.icu. ${res.text}`, planChanged: true };
    }
  }
  return { text: `Saved ${draft.name} for ${dayName(date, today)} in Intervals.icu.` };
}

const putEvent = (apiKey, { type, date, name, description, id }) =>
  intervals(apiKey, "/athlete/0/events/bulk?upsert=true", {
    method: "POST",
    body: JSON.stringify([{ category: "WORKOUT", start_date_local: `${date}T00:00:00`, type, name, description, external_id: id }]),
  });

// ---- in the chat ----

const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const dayName = (d, today: Day) => {
  const t = new Date(d + "T12:00:00Z");
  const label = `${WD[t.getUTCDay()]} ${t.getUTCDate()} ${MON[t.getUTCMonth()]}`;
  return d === today ? `today (${label})` : d === addDays(today, 1) ? `tomorrow (${label})` : label;
};

// The coach's words over the preview.
export function draftReply(d, today: Day) {
  if (d.question) return d.question;
  const when = dayName(d.date, today);
  if (d.from === "coach") return `Here's ${d.name} for ${when}. Check it and tap Save to put it on your plan, or tell me what to change.`;
  return `Here's the workout from your photo, for ${when}. Check it and tap Save, or tell me what to change.${d.note ? ` (${d.note})` : ""}`;
}

// What the text AIs see of a photo message later in the chat.
export function draftForHistory(d) {
  if (!d) return "";
  const what = d.kind === "strength" ? d.exercises.join("\n") : toIntervalsText(d.steps, { sport: d.kind });
  const st = { pending: "shown as a preview, waiting for the athlete's yes (Save)", saved: "saved", cancelled: "not saved", replaced: "replaced by a corrected version" }[d.status] || d.status;
  // One line, written as the app's note naming the tool: models copied the earlier "[Workout the coach built: ...]"
  // block into their answers instead of calling build_workout. If one copies this line, the chat drops it
  // (gemini.js cleanReply) and asks for the real call.
  const steps = String(what || "").split("\n").map((x) => x.replace(/^[-\s]+/, "").trim()).filter(Boolean).join("; ");
  return d.from === "coach"
    ? `\n(App note, not part of the reply: build_workout made "${d.name}" (${d.kind}) for ${d.date}, ${st}: ${steps}.)`
    : `\n(App note, not part of the reply: read_photo found "${d.name}" (${d.kind}) for ${d.date}, ${st}: ${steps}.)`;
}

const STATUS = {
  saved: (d, today) => `<p class="pstate ok">✓ ${esc(d.savedText || `Saved for ${dayName(d.date, today)}.`)}</p>`,
  cancelled: () => `<p class="pstate">Not saved.</p>`,
  replaced: () => `<p class="pstate">Changed: see the updated version below.</p>`,
};

// The preview card under the coach's message: name, length, power graph and steps (or the exercises), the day,
// and Save / Cancel while it waits.
export function draftCard(base, d, cid, today: Day, error = "") {
  const ride = d.kind === "ride" || d.kind === "run";
  const sport = d.kind === "run" ? "run" : "ride";
  const u = unitsFor(sport, draftThr(d));
  const w: Partial<Workout> | null = ride ? { steps: d.steps, duration: flatten(d.steps).reduce((a, s) => a + s.d, 0), sport } : null;
  const body = ride
    ? `${powerGraph(d.steps, u, { sport })}${zoneLegend(d.steps, u, sport)}${stepRows(d.steps, u, sport)}`
    : `<ul class="lifts">${d.exercises.map((e) => `<li>${esc(e)}</li>`).join("")}</ul>`;
  // While the coach asks about a line it couldn't read, there's no Save: the answer comes first.
  const foot =
    d.status === "pending" && d.question
      ? `<p class="pq">Answer the question above and I'll update the workout before you save it.</p><form method="post" action="${base}/coach" class="psave"><input type="hidden" name="did" value="${esc(cid)}"><div class="pbtns"><button type="submit" name="pact" value="cancel" class="ghost">Cancel</button></div></form>`
      : d.status === "pending"
      ? `<form method="post" action="${base}/coach" class="psave"><input type="hidden" name="did" value="${esc(cid)}">
<label class="pdate"><span>Day</span><input type="date" name="date" value="${esc(d.date)}" min="${esc(today)}" required></label>
<div class="pbtns"><button type="submit" name="pact" value="cancel" class="ghost">Cancel</button><button type="submit" name="pact" value="save">Save</button></div></form>
<p class="phint">${ride ? "Saving puts it on your plan for that day, in place of any planned workout, and on Intervals.icu." : "Saving adds it to Intervals.icu as a strength session and makes that day a strength day on your plan."}</p>`
      : (STATUS[d.status] || STATUS.cancelled)(d, today);
  return `<div class="pcard" id="pc-${esc(cid)}"><div class="ghead"><h2>${esc(d.name)}</h2><span>${ride ? esc(summaryLine(w, u)) : "Strength"}</span></div>${body}${error ? `<p class="perr">${esc(error)}</p>` : ""}${foot}</div>`;
}

// The thresholds a draft is shown with (kept on it when it was made): FTP for rides, pace or LTHR for runs.
export const draftThr = (d) => ({ ftp: d.ftp || null, pace: d.pace || null, lthr: d.lthr || null, runBy: d.runBy || "pace", hrZones: d.hrZones || null });
// Stamps a draft with the athlete's thresholds, so its card shows watts or paces.
export const withThr = (d, thr) => ({ ...d, ftp: thr?.ftp || d.ftp || null, ...(thr?.pace ? { pace: thr.pace } : {}), ...(thr?.lthr ? { lthr: thr.lthr } : {}), ...(thr?.runBy === "hr" ? { runBy: "hr" } : {}), ...(thr?.hrZones ? { hrZones: thr.hrZones } : {}) });
// What a corrected draft keeps from the one it replaces: where it came from and the thresholds.
const keepSource = (d) => ({ ...(d.from ? { from: d.from } : {}), ...(d.pace ? { pace: d.pace } : {}), ...(d.lthr ? { lthr: d.lthr } : {}), ...(d.runBy ? { runBy: d.runBy } : {}), ...(d.hrZones ? { hrZones: d.hrZones } : {}) });

// A coach-built workout saved without an Intervals.icu account (a rider who hasn't picked one): plan only.
function saveToPlan(plan: Plan, draft, date: Day, today: Day) {
  const res = placeCustom(plan, { name: draft.name, about: draft.note || "Built by your coach from what you asked for.", steps: draft.steps, sport: draft.kind }, date, today);
  if (res.error) return res;
  logChanges(plan, [{ date: today, kind: "coach", text: `Coach: ${res.text}` }], today);
  return { text: `Saved ${draft.name} for ${dayName(date, today)} (${longDur(res.workout.duration)}). It's on your plan.`, planChanged: true };
}
