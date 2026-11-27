// The Coach page: chat with Gemini about your training; it can move, swap and skip rides for you.

import { escapeHtml as esc } from "../util.js";
import { logChanges } from "./adapt.js";
import { chat, hasGemini } from "./gemini.js";
import { trainPage } from "./layout.js";
import { loadPlan, savePlan, syncPlan } from "./sync.js";

const CHAT_KEY = "train:chat";
const redirect = (to) => new Response(null, { status: 303, headers: { location: to } });
const SUGGESTIONS = [
  "Why is today's workout what it is?",
  "I'm away this weekend, can you rearrange my week?",
  "I only have 45 minutes today.",
  "How is my training going?",
];

export async function coachPage({ env, base }, plan, today) {
  if (!hasGemini(env)) {
    return trainPage(
      base,
      "Coach",
      `<h1>Coach</h1><p class="sub">Chat with an AI coach about your plan. It needs a Gemini API key: add a secret called <code>GEMINI_API_KEY</code> to the Worker in Cloudflare (create the key at aistudio.google.com/apikey).</p>`,
      { active: "/coach" }
    );
  }
  if (!plan) return redirect(base + "/plan/new");
  const msgs = (await env.USERS.get(CHAT_KEY, "json")) || [];
  const list = msgs.length
    ? msgs.map((m) => `<div class="msg ${m.role}">${esc(m.text)}${m.changes?.length ? `<small>Changed: ${esc(m.changes.join(" "))}</small>` : ""}</div>`).join("")
    : `<p class="note">Ask about today's workout, your week, how training is going, or ask for changes, like moving rides around a trip.</p>`;
  return trainPage(
    base,
    "Coach",
    `<h1>Coach</h1><p class="sub">Answers come from Gemini using your plan and recovery data. It only changes your plan when you ask.</p>
<div class="chat">${list}</div>
<form class="card" method="post" action="${base}/coach"><label for="q">Message</label><textarea id="q" class="ask" name="q" rows="3" maxlength="1000" required></textarea>
<div class="row" style="margin-top:10px"><button type="submit">Send</button>${msgs.length ? `<button class="ghost" type="submit" name="clear" value="1" formnovalidate>Clear chat</button>` : ""}</div></form>
<form method="post" action="${base}/coach" class="sugg">${SUGGESTIONS.map((t) => `<button type="submit" name="q" value="${esc(t)}">${esc(t)}</button>`).join("")}</form>`,
    { active: "/coach" }
  );
}

export async function coachPost({ env, base, owner, athlete }, form, today) {
  if (form.get("clear")) {
    await env.USERS.delete(CHAT_KEY);
    return redirect(base + "/coach");
  }
  const q = String(form.get("q") || "").trim().slice(0, 1000);
  const plan = await loadPlan(env);
  if (!q || !plan || !hasGemini(env)) return redirect(base + "/coach");
  const msgs = ((await env.USERS.get(CHAT_KEY, "json")) || []).slice(-19);
  msgs.push({ role: "user", text: q, at: new Date().toISOString() });
  let out;
  try {
    out = await chat(env, plan, today, athlete, msgs.slice(-12).map(({ role, text }) => ({ role, text })));
  } catch (e) {
    out = { reply: `The coach couldn't answer right now (${String(e.message).slice(0, 120)}). Your plan is unchanged.`, changes: [] };
  }
  msgs.push({ role: "model", text: out.reply, changes: out.changes, at: new Date().toISOString() });
  if (out.changes.length) {
    logChanges(plan, out.changes.map((text) => ({ date: today, kind: "coach", text: "Coach: " + text })), today);
    if (owner) await syncPlan(owner.apiKey, plan, today).catch(() => null);
    await savePlan(env, plan);
  }
  await env.USERS.put(CHAT_KEY, JSON.stringify(msgs.slice(-20)));
  return redirect(base + "/coach");
}
