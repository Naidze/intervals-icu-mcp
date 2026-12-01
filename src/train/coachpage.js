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

// In the browser it works like a messenger: your message shows and the box clears straight away, a typing
// indicator shows while the coach answers, and the box stays usable, so you can write the next message (it's
// sent once the coach has answered). Enter sends on a computer (Shift+Enter for a new line); on a phone Enter
// is a new line and the arrow sends. A failed answer gets a Retry button that sends the same message again.
// Without JavaScript the forms still post and the page reloads as before.
// If the answer doesn't come back (a phone drops a long request, or the network blips), the page asks the
// server whether the reply to this message (its id `cid`) has landed, for a little while, before giving up.
const CHAT_JS = `(function(){
var chat=document.getElementById('chat'),ask=document.getElementById('ask'),q=document.getElementById('q'),go=document.getElementById('go'),
queue=[],busy=false,desk=window.matchMedia&&matchMedia('(hover:hover) and (pointer:fine)').matches;
function bottom(smooth){window.scrollTo({top:document.documentElement.scrollHeight,behavior:smooth?'smooth':'auto'});}
function near(){return window.innerHeight+window.scrollY>=document.documentElement.scrollHeight-160;}
function bubble(cls,text,small){var d=document.createElement('div');d.className='msg '+cls;d.textContent=text;if(small){var s=document.createElement('small');s.textContent=small;d.appendChild(s);}var n=chat.querySelector('p.note');if(n)n.remove();chat.appendChild(d);var w=chat.querySelector('.typing');if(w&&w!==d)chat.appendChild(w);return d;}
function grow(){q.style.height='auto';q.style.height=Math.min(q.scrollHeight+2,160)+'px';go.disabled=!q.value.trim();}
function typing(){var t=bubble('model typing','');t.innerHTML='<i></i><i></i><i></i><span class="sr">Coach is typing</span>';return t;}
function show(t,o,m){var stay=near();t.remove();var n=[];if(o.changes&&o.changes.length)n.push('Changed: '+o.changes.join(' '));if(o.viaNote)n.push(o.viaNote);
 var d=bubble(o.error?'model err':'model',o.reply,n.join(' · '));
 if(o.error){var b=document.createElement('button');b.type='button';b.className='retry';b.textContent='Retry';b.onclick=function(){d.remove();m.retry=true;queue.unshift(m);next();};d.appendChild(b);}
 if(stay)bottom(true);}
function post(m){var fd=new FormData();fd.append('q',m.text);fd.append('cid',m.cid);if(m.retry)fd.append('retry','1');
 var ac=window.AbortController?new AbortController():null,timer=ac&&setTimeout(function(){ac.abort();},${CLIENT_WAIT_MS}),tries=0,reached=false;
 function check(){return fetch(ask.action+'/reply?cid='+m.cid,{headers:{accept:'application/json'},credentials:'same-origin',cache:'no-store'}).then(function(r){reached=true;return r.ok?r.json():{pending:true};}).catch(function(){return {pending:true};}).then(function(o){if(!o.pending)return o;if(++tries>${POLL_TRIES}||(!reached&&navigator.onLine===false))return {error:true,reply:reached?"The coach didn't answer in time. If you asked for a change, check the Plan page before trying again.":"Couldn't reach the coach. Check your connection and try again."};return new Promise(function(r){setTimeout(r,${POLL_MS});}).then(check);});}
 return fetch(ask.action,{method:'POST',body:fd,headers:{accept:'application/json'},credentials:'same-origin',signal:ac?ac.signal:undefined})
 .then(function(r){reached=true;if(!r.ok)throw new Error(r.status);return r.json();})
 .catch(function(){return check();})
 .then(function(o){if(timer)clearTimeout(timer);return o;});}
function next(){if(busy||!queue.length)return;busy=true;var m=queue.shift(),t=typing();bottom(true);
 post(m).then(function(o){show(t,o,m);},function(){show(t,{error:true,reply:"Couldn't reach the coach. Check your connection."},m);}).then(function(){busy=false;next();});}
function send(text){text=(text||'').trim();if(!text)return;
 bubble('user',text);queue.push({text:text,cid:Date.now().toString(36)+Math.random().toString(36).slice(2,8)});bottom(true);next();}
ask.addEventListener('submit',function(e){e.preventDefault();var v=q.value;q.value='';grow();if(desk)q.focus();send(v);});
document.querySelector('.sugg').addEventListener('submit',function(e){e.preventDefault();if(e.submitter)send(e.submitter.value);});
q.addEventListener('input',grow);
q.addEventListener('keydown',function(e){if(e.key!=='Enter'||e.isComposing)return;if(e.metaKey||e.ctrlKey||(desk&&!e.shiftKey)){e.preventDefault();ask.requestSubmit?ask.requestSubmit():ask.dispatchEvent(new Event('submit',{cancelable:true}));}});
grow();if(chat.querySelector('.msg'))bottom(false);
})();`;

const SEND_ICON = `<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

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
    `<div class="chathead"><h1>Coach</h1>${msgs.length ? `<form method="post" action="${base}/coach" class="clearchat"><button class="ghost" type="submit" name="clear" value="1">Clear chat</button></form>` : ""}</div><p class="sub">Answers come from ${AI_NAMES[aiFirst(env)]} (or ${AI_NAMES[aiFirst(env) === "gemini" ? "workers-ai" : "gemini"]} when it's unavailable) using your plan and recovery data. It only changes your plan when you ask.</p>
<div class="chat" id="chat" aria-live="polite">${list}</div>
<div class="composer">
<form method="post" action="${base}/coach" class="sugg" aria-label="Suggestions">${SUGGESTIONS.map((t) => `<button type="submit" name="q" value="${esc(t)}">${esc(t)}</button>`).join("")}</form>
<form id="ask" method="post" action="${base}/coach"><label for="q" class="sr">Message</label><textarea id="q" class="ask" name="q" rows="1" maxlength="1000" placeholder="Message your coach" enterkeyhint="send" required></textarea><button id="go" class="send" type="submit" aria-label="Send">${SEND_ICON}</button></form>
</div>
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
  let seen = cid && msgs.find((m) => m.role === "model" && m.cid === cid);
  // Retry after a failed answer: forget the failed try (your message and the error) and ask again.
  if (seen?.error && form.get("retry")) {
    msgs.splice(0, msgs.length, ...msgs.filter((m) => m.cid !== cid));
    seen = null;
  }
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
