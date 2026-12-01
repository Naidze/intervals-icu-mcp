// The Coach page: chat with the AI coach (ai-config.js) about your training; it can move, swap and skip rides for you.

import { escapeHtml as esc } from "../util.js";
import { logChanges } from "./adapt.js";
import { aiFirst, chat, geminiTrouble, hasCoachAI } from "./gemini.js";
import { AI_NAMES } from "./ai-config.js";
import { trainPage } from "./layout.js";
import { loadPlan, savePlan, syncPlan } from "./sync.js";

const CHAT_KEY = "train:chat";
// The server answers within about 40 s (see chat in gemini.js); the page waits a bit longer, then checks back.
const CLIENT_WAIT_MS = 55000, POLL_MS = 4000, POLL_TRIES = 8;
// Shown under an answer from the second AI.
// Older messages kept only via "workers-ai" (Gemini was first then).
const noteOf = (m) => m.viaNote || (m.via === "workers-ai" ? viaNote("gemini") : "");
const viaNote = (first) => `Answered by ${AI_NAMES[first === "gemini" ? "workers-ai" : "gemini"]} (${AI_NAMES[first]} was unavailable)`;
const redirect = (to) => new Response(null, { status: 303, headers: { location: to } });
const SUGGESTIONS = [
  "Why is today's workout what it is?",
  "I'm away this weekend, can you rearrange my week?",
  "I only have 45 minutes today.",
  "How is my training going?",
];

// In the browser: show your message straight away, a typing indicator while the coach answers, then the
// reply, without reloading. Without JavaScript the forms still post and the page reloads as before.
// If the answer doesn't come back (a phone drops a long request, or the network blips), the page asks the
// server whether the reply to this message (its id `cid`) has landed, for a little while, before giving up.
const CHAT_JS = `(function(){
var chat=document.getElementById('chat'),ask=document.getElementById('ask'),q=document.getElementById('q'),busy=false;
function bubble(cls,text,small){var d=document.createElement('div');d.className='msg '+cls;d.textContent=text;if(small){var s=document.createElement('small');s.textContent=small;d.appendChild(s);}var n=chat.querySelector('p.note');if(n)n.remove();chat.appendChild(d);d.scrollIntoView({behavior:'smooth',block:'nearest'});return d;}
function lock(on){busy=on;document.querySelectorAll('#ask button,.sugg button,#q').forEach(function(b){b.disabled=on;});}
function show(t,o){t.remove();var n=[];if(o.changes&&o.changes.length)n.push('Changed: '+o.changes.join(' '));if(o.viaNote)n.push(o.viaNote);bubble(o.error?'model err':'model',o.reply,n.join(' · '));if(!o.error)q.value='';}
function send(text,form){
 if(busy||!text.trim())return;lock(true);bubble('user',text);
 var t=bubble('model typing','');t.innerHTML='<i></i><i></i><i></i><span class="sr">Coach is typing</span>';
 var cid=Date.now().toString(36)+Math.random().toString(36).slice(2,8);
 var fd=new FormData();fd.append('q',text);fd.append('cid',cid);
 var ac=window.AbortController?new AbortController():null,timer=ac&&setTimeout(function(){ac.abort();},${CLIENT_WAIT_MS});
 var tries=0;
 function check(){return fetch(form.action+'/reply?cid='+cid,{headers:{accept:'application/json'},credentials:'same-origin',cache:'no-store'}).then(function(r){return r.ok?r.json():{pending:true};}).catch(function(){return {pending:true};}).then(function(o){if(!o.pending)return o;if(++tries>${POLL_TRIES})return {error:true,reply:"The coach didn't answer in time. If you asked for a change, check the Plan page before asking again."};return new Promise(function(r){setTimeout(r,${POLL_MS});}).then(check);});}
 fetch(form.action,{method:'POST',body:fd,headers:{accept:'application/json'},credentials:'same-origin',signal:ac?ac.signal:undefined})
 .then(function(r){if(!r.ok)throw new Error(r.status);return r.json();})
 .catch(function(){return check();})
 .then(function(o){show(t,o);})
 .then(function(){if(timer)clearTimeout(timer);lock(false);});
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
      `<h1>Coach</h1><p class="sub">Chat with an AI coach about your plan. It needs Cloudflare Workers AI (the <code>AI</code> binding in wrangler.toml) or a Gemini API key (a secret called <code>GEMINI_API_KEY</code> on the Worker in Cloudflare, created at aistudio.google.com/apikey).</p>`,
      { active: "/coach" }
    );
  }
  if (!plan) return redirect(base + "/plan/new");
  const msgs = (await env.USERS.get(CHAT_KEY, "json")) || [];
  const list = msgs.length
    ? msgs.map((m) => `<div class="msg ${m.role}${m.error ? " err" : ""}">${esc(m.text)}${m.changes?.length ? `<small>Changed: ${esc(m.changes.join(" "))}</small>` : ""}${noteOf(m) ? `<small>${esc(noteOf(m))}</small>` : ""}</div>`).join("")
    : `<p class="note">Ask about today's workout, your week, how training is going, or ask for changes, like moving rides around a trip.</p>`;
  return trainPage(
    base,
    "Coach",
    `<h1>Coach</h1><p class="sub">Answers come from ${AI_NAMES[aiFirst(env)]} (or ${AI_NAMES[aiFirst(env) === "gemini" ? "workers-ai" : "gemini"]} when it's unavailable) using your plan and recovery data. It only changes your plan when you ask.</p>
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
  const cid = /^[a-z0-9]{6,24}$/.test(String(form.get("cid") || "")) ? String(form.get("cid")) : null;
  const plan = await loadPlan(env);
  if (!q || !plan || !hasCoachAI(env)) return json ? Response.json({ reply: "The coach isn't available right now.", changes: [], error: true }) : redirect(base + "/coach");
  const msgs = ((await env.USERS.get(CHAT_KEY, "json")) || []).slice(-19);
  // The same message sent again (the page checking back): the answer it already got.
  const seen = cid && msgs.find((m) => m.role === "model" && m.cid === cid);
  if (seen) return json ? Response.json(replyJson(seen)) : redirect(base + "/coach");
  msgs.push({ role: "user", text: q, at: new Date().toISOString(), ...(cid ? { cid } : {}) });
  let out, failed = false;
  try {
    out = await chat(env, plan, today, athlete, msgs.slice(-12).map(({ role, text }) => ({ role, text })));
  } catch (e) {
    console.log("coach chat failed:", String(e?.message || e));
    out = { reply: `${geminiTrouble(e)}. Your plan is unchanged.`, changes: [] };
    failed = true;
  }
  msgs.push({ role: "model", text: out.reply, changes: out.changes, ...(out.via && out.via !== aiFirst(env) ? { via: out.via, viaNote: viaNote(aiFirst(env)) } : {}), ...(failed ? { error: true } : {}), ...(cid ? { cid } : {}), at: new Date().toISOString() });
  if (out.changes.length) {
    logChanges(plan, out.changes.map((text) => ({ date: today, kind: "coach", text: "Coach: " + text })), today);
    if (owner) await syncPlan(owner.apiKey, plan, today).catch(() => null);
    await savePlan(env, plan);
  }
  await env.USERS.put(CHAT_KEY, JSON.stringify(msgs.slice(-20)));
  return json ? Response.json(replyJson(msgs[msgs.length - 1]), { headers: { "cache-control": "no-store" } }) : redirect(base + "/coach");
}

const replyJson = (m) => ({ reply: m.text, changes: m.changes || [], via: m.via || null, viaNote: noteOf(m) || null, ...(m.error ? { error: true } : {}) });

// GET /coach/reply?cid=…: the answer to that message once it's saved, else { pending: true }.
export async function coachReply(env, cid) {
  const msgs = (await env.USERS.get(CHAT_KEY, "json")) || [];
  const m = cid && msgs.find((x) => x.role === "model" && x.cid === cid);
  return Response.json(m ? replyJson(m) : { pending: true }, { headers: { "cache-control": "no-store" } });
}
