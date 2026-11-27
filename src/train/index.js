// /train: the owner's personal training coach. Router and pages.

import { intervals } from "../intervals/api.js";
import { DATE_RE, addDays, escapeHtml } from "../util.js";
import { checkToken, endSession, isSignedIn, sameOrigin, startSession } from "./auth.js";
import { longDur, powerGraph, stepRows, summaryLine, zoneLegend } from "./graph.js";
import { trainPage } from "./layout.js";
import { athleteInfo, getOwner, ownerChoices, setOwner } from "./owner.js";
import { CATEGORIES, WORKOUTS, toIntervalsText, workoutById } from "./workouts.js";

const redirect = (to, headers = {}) => new Response(null, { status: 303, headers: { location: to, ...headers } });
const esc = escapeHtml;

export const localDay = (tz, d = new Date()) => {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
  } catch {
    return d.toISOString().slice(0, 10);
  }
};
const dayLabel = (day) =>
  new Date(day + "T12:00:00Z").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

export async function handleTrain(request, env, base, path) {
  const url = new URL(request.url);
  const method = request.method;

  if (method === "POST" && !sameOrigin(request)) return new Response("Forbidden", { status: 403 });

  if (path === "/login" && method === "POST") {
    const form = await request.formData();
    if (!checkToken(form.get("token"), env)) return loginPage(base, "That token doesn't match.", 401);
    return redirect(base + "/", { "set-cookie": await startSession(env, base) });
  }

  if (!(await isSignedIn(request, env))) {
    if (method !== "GET") return new Response("Sign in first", { status: 401 });
    return loginPage(base);
  }

  if (path === "/logout" && method === "POST") return redirect(base + "/", { "set-cookie": await endSession(request, env, base) });

  const owner = await getOwner(env);
  let athlete = null;
  if (owner) athlete = await athleteInfo(env, owner).catch(() => null);
  const ctx = { env, base, url, owner, athlete, ftp: athlete?.ftp || null };

  if (path === "/" && method === "GET") return homePage(ctx);
  if (path === "/workouts" && method === "GET") return libraryPage(ctx);
  const wm = path.match(/^\/workouts\/([a-z0-9-]+)(\/send)?$/);
  if (wm) {
    const w = workoutById(wm[1]);
    if (!w) return trainPage(base, "Not found", `<h1>Workout not found</h1><p class="sub"><a href="${base}/workouts">Back to workouts</a></p>`, { active: "/workouts", status: 404 });
    if (!wm[2] && method === "GET") return workoutPage(ctx, w);
    if (wm[2] && method === "POST") return sendWorkout(ctx, w, await request.formData());
  }
  if (path === "/settings" && method === "GET") return settingsPage(ctx);
  if (path === "/settings" && method === "POST") {
    const form = await request.formData();
    const ok = await setOwner(env, String(form.get("owner") || ""));
    return redirect(`${base}/settings?${ok ? "saved=1" : "err=1"}`);
  }
  return new Response("Not found", { status: 404 });
}

function loginPage(base, err = "", status = 200) {
  return trainPage(
    base,
    "Sign in",
    `<div class="login"><h1>Train</h1><p class="sub">Your personal training plan. Sign in with your admin token; you'll stay signed in on this device.</p>
<form class="card" method="post" action="${base}/login"><label for="t">Admin token</label><input id="t" name="token" type="password" autocomplete="current-password" required autofocus>
${err ? `<p class="err">${esc(err)}</p>` : ""}<div style="margin-top:14px"><button type="submit">Sign in</button></div></form></div>`,
    { status }
  );
}

const needOwner = (base) =>
  `<div class="flash">Pick which Intervals.icu account to train with in <a href="${base}/settings">Settings</a>.</div>`;

async function homePage({ base, owner, athlete, ftp }) {
  let upcoming = "";
  if (owner) {
    const today = localDay(athlete?.timezone);
    const evs = await intervals(owner.apiKey, `/athlete/0/events?oldest=${today}&newest=${addDays(today, 6)}`).catch(() => null);
    const items = (Array.isArray(evs) ? evs : [])
      .filter((e) => e.category === "WORKOUT")
      .sort((a, b) => String(a.start_date_local).localeCompare(String(b.start_date_local)));
    upcoming = `<h2>Coming up this week</h2><div class="card">${
      evs == null
        ? `<p class="err">Couldn't reach Intervals.icu.</p>`
        : items.length
          ? `<ul class="list">${items
              .map((e) => `<li><div>${esc(e.name || "Workout")}</div><span>${dayLabel(String(e.start_date_local).slice(0, 10))}${e.moving_time ? " · " + longDur(e.moving_time) : ""}</span></li>`)
              .join("")}</ul>`
          : `<p class="note" style="margin:0">Nothing planned for the next 7 days.</p>`
    }</div>`;
  }
  return trainPage(
    base,
    "Today",
    `${owner ? "" : needOwner(base)}<h1>${athlete?.name ? `Hi, ${esc(athlete.name.split(" ")[0])}` : "Today"}</h1>
<p class="sub">${ftp ? `FTP ${ftp} W. ` : ""}Your goal-based plan is on its way. Meanwhile, pick any workout from the library and send it to your Intervals.icu calendar.</p>
<a class="btn" href="${base}/workouts">Browse workouts</a>
${upcoming}`,
    { active: "" }
  );
}

function libraryPage({ base, url, owner, ftp }) {
  const c = url.searchParams.get("c") || "";
  const cat = CATEGORIES.find((x) => x.id === c);
  const list = WORKOUTS.filter((w) => !cat || w.cat === cat.id);
  const chips = [`<a href="${base}/workouts"${cat ? "" : ' class="on"'}>All</a>`]
    .concat(CATEGORIES.map((x) => `<a href="${base}/workouts?c=${x.id}"${cat === x ? ' class="on"' : ""}>${x.name}</a>`))
    .join("");
  const cards = list
    .map(
      (w) => `<a class="wk" href="${base}/workouts/${w.id}"><h3>${esc(w.name)}</h3>
<div class="meta">${longDur(w.duration)} · load ${w.tss} · level ${w.level}</div>${powerGraph(w.steps, ftp, { compact: true })}</a>`
    )
    .join("");
  return trainPage(
    base,
    "Workouts",
    `${owner ? "" : needOwner(base)}<h1>Workouts</h1><p class="sub">${cat ? esc(cat.blurb) : `${WORKOUTS.length} structured workouts, from easy spins to sprints. Power is in % of your FTP.`}</p>
<div class="chips">${chips}</div><div class="grid">${cards}</div>`,
    { active: "/workouts" }
  );
}

function workoutPage({ base, url, owner, athlete, ftp }, w, msg = "") {
  const sent = url.searchParams.get("sent");
  const flash = msg
    ? `<div class="flash err">${esc(msg)}</div>`
    : sent && DATE_RE.test(sent)
      ? `<div class="flash ok">Added to your Intervals.icu calendar on ${dayLabel(sent)}.</div>`
      : "";
  const cat = CATEGORIES.find((c) => c.id === w.cat);
  const today = localDay(athlete?.timezone);
  return trainPage(
    base,
    w.name,
    `<a class="back" href="${base}/workouts?c=${w.cat}">← ${esc(cat.name)}</a>${flash}
<div class="card"><div class="ghead"><h2>${esc(w.name)}</h2><span>${esc(summaryLine(w, ftp))}</span></div>
${powerGraph(w.steps, ftp)}${zoneLegend(w.steps)}
<div class="stats"><div><b>${longDur(w.duration)}</b><span>Duration</span></div><div><b>${w.tss}</b><span>Load (TSS)</span></div><div><b>${w.if.toFixed(2)}</b><span>Intensity</span></div><div><b>${w.level}/10</b><span>Level</span></div></div>
<p class="note" style="font-size:15px;color:var(--ink)">${esc(w.about)}</p>
${stepRows(w.steps, ftp)}</div>
<h2>Add to your calendar</h2>
${
  owner
    ? `<form class="card row" method="post" action="${base}/workouts/${w.id}/send"><div class="grow"><label for="d">Date</label><input id="d" type="date" name="date" value="${today}" min="${addDays(today, -1)}" required></div><button type="submit">Send to Intervals.icu</button></form>
<p class="note">It syncs on from Intervals.icu to Zwift, Garmin or Wahoo if you connected them there. Sending it again for the same day replaces it.</p>`
    : needOwner(base)
}`,
    { active: "/workouts", status: msg ? 502 : 200 }
  );
}

async function sendWorkout(ctx, w, form) {
  const { base, owner } = ctx;
  const date = String(form.get("date") || "");
  if (!owner) return redirect(base + "/settings");
  if (!DATE_RE.test(date)) return workoutPage(ctx, w, "Pick a date.");
  const event = {
    category: "WORKOUT",
    start_date_local: `${date}T00:00:00`,
    type: "Ride",
    name: w.name,
    description: `${w.about}\n\n${toIntervalsText(w.steps)}`,
    external_id: `train-${date}-${w.id}`,
  };
  try {
    await intervals(owner.apiKey, "/athlete/0/events/bulk?upsert=true", { method: "POST", body: JSON.stringify([event]) });
  } catch (e) {
    return workoutPage(ctx, w, "Intervals.icu didn't accept it: " + e.message);
  }
  return redirect(`${base}/workouts/${w.id}?sent=${date}`);
}

async function settingsPage({ env, base, url, owner, athlete }) {
  const choices = await ownerChoices(env);
  const current = owner ? (owner.legacy ? "owner" : String(owner.athleteId)) : "";
  const flash = url.searchParams.get("saved")
    ? `<div class="flash ok">Saved.</div>`
    : url.searchParams.get("err")
      ? `<div class="flash err">That account isn't a member any more.</div>`
      : "";
  return trainPage(
    base,
    "Settings",
    `${flash}<h1>Settings</h1><p class="sub">Only you can open these pages.</p>
<h2>Intervals.icu account</h2>
<form class="card" method="post" action="${base}/settings"><label for="o">Train with</label>
${
  choices.length
    ? `<select id="o" name="owner">${choices.map((c) => `<option value="${esc(c.sub)}"${c.sub === current ? " selected" : ""}>${esc(c.name)}</option>`).join("")}</select>
<p class="note">Workouts go to this account's calendar, and FTP${owner?.garminKey ? ", recovery and Garmin data" : " and recovery data"} come from it.${athlete?.ftp ? ` Current FTP: ${athlete.ftp} W.` : ""}</p>
<div style="margin-top:12px"><button type="submit">Save</button></div>`
    : `<p class="note">No members yet. Join at the connector's join page first.</p>`
}</form>
<h2>Session</h2>
<form class="card row" method="post" action="${base}/logout"><div class="grow note" style="margin:0">You stay signed in on this device for 90 days.</div><button class="ghost" type="submit">Sign out</button></form>`,
    { active: "/settings" }
  );
}
