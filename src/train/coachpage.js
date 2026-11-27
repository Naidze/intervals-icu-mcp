// The Coach page: chat with Gemini about your training; it can move, swap and skip rides for you.

import { escapeHtml as esc } from "../util.js";
import { logChanges } from "./adapt.js";
import { chat, geminiTrouble, hasCoachAI } from "./gemini.js";
import { trainPage } from "./layout.js";
import { loadPlan, savePlan, syncPlan } from "./sync.js";

const CHAT_KEY = "train:chat";
const VIA = "Answered by Workers AI (Gemini was unavailable)";
const redirect = (to) => new Response(null, { status: 303, headers: { location: to } });
const SUGGESTIONS = [
  "Why is today's workout what it is?",
  "I'm away this weekend, can you rearrange my week?",
  "I only have 45 minutes today.",
  "How is my training going?",
];

// In the browser: show your message straight away, a typing indicator while Gemini answers, then the
// reply, without reloading. Without JavaScript the forms still post and the page reloads as before.
const CHAT_JS = `(function(){
var chat=document.getElementById('chat'),ask=document.getElementById('ask'),q=document.getElementById('q'),busy=false;
function bubble(cls,text,small){var d=document.createElement('div');d.className='msg '+cls;d.textContent=text;if(small){var s=document.createElement('small');s.textContent=small;d.appendChild(s);}var n=chat.querySelector('p.note');if(n)n.remove();chat.appendChild(d);d.scrollIntoView({behavior:'smooth',block:'nearest'});return d;}
function lock(on){busy=on;document.querySelectorAll('#ask button,.sugg button,#q').forEach(function(b){b.disabled=on;});}
function send(text,form){
 if(busy||!text.trim())return;lock(true);bubble('user',text);
 var t=bubble('model typing','');t.innerHTML='<i></i><i></i><i></i><span class="sr">Coach is typing</span>';
 var fd=new FormData();fd.append('q',text);
 fetch(form.action,{method:'POST',body:fd,headers:{accept:'application/json'},credentials:'same-origin'})
 .then(function(r){if(!r.ok)throw new Error(r.status);return r.json();})
 .then(function(o){t.remove();var n=[];if(o.changes&&o.changes.length)n.push('Changed: '+o.changes.join(' '));if(o.via==='workers-ai')n.push('${VIA}');bubble('model',o.reply,n.join(' · '));q.value='';})
 .catch(function(){t.remove();bubble('model err',"Couldn't reach the coach. Check your connection and try again.");})
 .then(function(){lock(false);});
}
ask.addEventListener('submit',function(e){if(e.submitter&&e.submitter.name==='clear')return;e.preventDefault();send(q.value,ask);});
document.querySelector('.sugg').addEventListener('submit',function(e){e.preventDefault();if(e.submitter)send(e.submitter.value,e.currentTarget);});
q.addEventListener('keydown',function(e){if(e.key==='Enter'&&(e.metaKey||e.ctrlKey)){e.preventDefault();send(q.value,ask);}});
})();`;

export async function coachPage({ env, base }, plan, today) {
  if (!hasCoachAI(env)) {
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
    ? msgs.map((m) => `<div class="msg ${m.role}">${esc(m.text)}${m.changes?.length ? `<small>Changed: ${esc(m.changes.join(" "))}</small>` : ""}${m.via === "workers-ai" ? `<small>${VIA}</small>` : ""}</div>`).join("")
    : `<p class="note">Ask about today's workout, your week, how training is going, or ask for changes, like moving rides around a trip.</p>`;
  return trainPage(
    base,
    "Coach",
    `<h1>Coach</h1><p class="sub">Answers come from Gemini (or Cloudflare Workers AI when Gemini is busy) using your plan and recovery data. It only changes your plan when you ask.</p>
<div class="chat" id="chat" aria-live="polite">${list}</div>
<form class="card" id="ask" method="post" action="${base}/coach"><label for="q">Message</label><textarea id="q" class="ask" name="q" rows="3" maxlength="1000" required></textarea>
<div class="row" style="margin-top:10px"><button type="submit">Send</button>${msgs.length ? `<button class="ghost" type="submit" name="clear" value="1" formnovalidate>Clear chat</button>` : ""}</div></form>
<form method="post" action="${base}/coach" class="sugg">${SUGGESTIONS.map((t) => `<button type="submit" name="q" value="${esc(t)}">${esc(t)}</button>`).join("")}</form>
<script>${CHAT_JS}</script>`,
    { active: "/coach" }
  );
}

export async function coachPost({ env, base, owner, athlete }, form, today, json = false) {
  if (form.get("clear")) {
    await env.USERS.delete(CHAT_KEY);
    return redirect(base + "/coach");
  }
  const q = String(form.get("q") || "").trim().slice(0, 1000);
  const plan = await loadPlan(env);
  if (!q || !plan || !hasCoachAI(env)) return json ? Response.json({ reply: "The coach isn't available right now.", changes: [] }) : redirect(base + "/coach");
  const msgs = ((await env.USERS.get(CHAT_KEY, "json")) || []).slice(-19);
  msgs.push({ role: "user", text: q, at: new Date().toISOString() });
  let out;
  try {
    out = await chat(env, plan, today, athlete, msgs.slice(-12).map(({ role, text }) => ({ role, text })));
  } catch (e) {
    out = { reply: `${geminiTrouble(e)}. Your plan is unchanged.`, changes: [] };
  }
  msgs.push({ role: "model", text: out.reply, changes: out.changes, ...(out.via === "workers-ai" ? { via: out.via } : {}), at: new Date().toISOString() });
  if (out.changes.length) {
    logChanges(plan, out.changes.map((text) => ({ date: today, kind: "coach", text: "Coach: " + text })), today);
    if (owner) await syncPlan(owner.apiKey, plan, today).catch(() => null);
    await savePlan(env, plan);
  }
  await env.USERS.put(CHAT_KEY, JSON.stringify(msgs.slice(-20)));
  return json ? Response.json({ reply: out.reply, changes: out.changes, via: out.via || null }, { headers: { "cache-control": "no-store" } }) : redirect(base + "/coach");
}
