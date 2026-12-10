// /admin: list and remove members, edit the AI instruction texts.

import { APP_NAME } from "../config.js";
import { garminTokenKey } from "../garmin/api.js";
import { CONFIG_KEYS, CONFIG_MAX, configDefault } from "../texts.js";
import { timingSafeEqual } from "../util.js";
import { page } from "./layout.js";
import type { Env } from "../types.js";

// Browser page for admins. The page itself is public and holds no data;
// it calls /admin/* with the token typed in, which is kept only in memory.
export function adminPage(base: string) {
  return page(
    "Admin · " + APP_NAME,
    `<h1>Admin</h1>
<p>Members and the texts friends and the AI see. Changes apply immediately, with no redeploy.</p>
<div class="card">
<form id="auth"><label for="tok">Admin token</label><input id="tok" type="password" autocomplete="off" required>
<button type="submit">Open</button></form>
<p class="err" id="msg" hidden></p>
</div>
<div id="panel" hidden>
<h2 class="sec">Members</h2>
<div class="card"><ul class="users" id="list"></ul></div>

<h2 class="sec">AI instructions: reading photos</h2>
<p>Sent to Claude or ChatGPT with the connector: zones → % FTP, shorthand, how to confirm. Plain text.</p>
<div class="card cfg" data-key="guide">
<span class="badge" data-badge></span>
<textarea rows="14" spellcheck="false"></textarea>
<div class="row"><button type="button" data-save>Save</button><button type="button" class="ghost" data-reset>Reset to default</button></div>
<p class="hint" data-status></p>
</div>

<h2 class="sec">AI instructions: suggesting workouts</h2>
<p>How Claude or ChatGPT read your training history (fitness, fatigue, form, sessions, wellness), answer questions about it, and suggest workouts. Plain text.</p>
<div class="card cfg" data-key="coach">
<span class="badge" data-badge></span>
<textarea rows="14" spellcheck="false"></textarea>
<div class="row"><button type="button" data-save>Save</button><button type="button" class="ghost" data-reset>Reset to default</button></div>
<p class="hint" data-status></p>
</div>

<h2 class="sec">Friend instructions</h2>
<p>The Instructions dialog on the join page. HTML: &lt;h3&gt;, &lt;p&gt;, &lt;ol&gt;/&lt;ul&gt;/&lt;li&gt;, &lt;b&gt;, &lt;i&gt;, &lt;p class="note"&gt;.</p>
<div class="card cfg" data-key="help">
<span class="badge" data-badge></span>
<textarea rows="18" spellcheck="false"></textarea>
<div class="row"><button type="button" data-save>Save</button><button type="button" class="ghost" data-reset>Reset to default</button><a class="ghost link" href="${base}/join" target="_blank" rel="noopener">Open join page</a></div>
<p class="hint" data-status></p>
</div>
</div>`,
    {
      script: `<script>
(function(){
var B=${JSON.stringify(base)},tok='',list=document.getElementById('list'),msg=document.getElementById('msg'),panel=document.getElementById('panel');
function say(t){msg.textContent=t;msg.hidden=!t;}
function call(path,method,body){var h={Authorization:'Bearer '+tok};if(body!=null)h['Content-Type']='text/plain; charset=utf-8';return fetch(B+path,{method:method||'GET',headers:h,body:body});}
function render(users){
  list.innerHTML='';
  if(!users.length){var e=document.createElement('li');e.textContent='No members yet.';list.appendChild(e);return;}
  users.sort(function(a,b){return String(a.name).localeCompare(String(b.name));});
  users.forEach(function(u){
    var li=document.createElement('li'),who=document.createElement('div'),n=document.createElement('b'),s=document.createElement('span'),b=document.createElement('button');
    who.className='who';n.textContent=u.name;s.textContent=u.athleteId+' · joined '+String(u.created||'').slice(0,10)+(u.oauth?' · Intervals.icu connected':' · old API key, not signed in with Intervals.icu yet')+(u.garmin?' · Garmin connected':'');
    who.appendChild(n);who.appendChild(s);
    b.type='button';b.className='danger';b.textContent='Remove';
    b.addEventListener('click',function(){
      if(b.dataset.armed!=='1'){b.dataset.armed='1';b.textContent='Tap again to remove';return;}
      b.disabled=true;
      call('/admin/users/'+encodeURIComponent(u.athleteId),'DELETE').then(function(r){if(!r.ok)throw 0;li.remove();if(!list.children.length)render([]);})
      .catch(function(){b.disabled=false;say('Could not remove '+u.name+'.');});
    });
    li.appendChild(who);li.appendChild(b);list.appendChild(li);
  });
}
function fillConfig(cfg){
  document.querySelectorAll('.cfg').forEach(function(box){
    var k=box.dataset.key,ta=box.querySelector('textarea'),badge=box.querySelector('[data-badge]'),st=box.querySelector('[data-status]');
    function show(c){ta.value=c.value;badge.textContent=c.custom?'Customised':'Default';badge.className='badge'+(c.custom?' on':'');}
    show(cfg[k]);
    box.querySelector('[data-save]').onclick=function(){
      st.textContent='Saving…';
      call('/admin/config/'+k,'PUT',ta.value).then(function(r){if(!r.ok)return r.text().then(function(t){throw new Error(t||r.status);});return r.json();})
      .then(function(c){show(c);st.textContent='Saved. Live now.';}).catch(function(e){st.textContent='Not saved: '+e.message;});
    };
    var rb=box.querySelector('[data-reset]');
    rb.onclick=function(){
      if(rb.dataset.armed!=='1'){rb.dataset.armed='1';rb.textContent='Tap again to reset';return;}
      rb.dataset.armed='';rb.textContent='Reset to default';st.textContent='Resetting…';
      call('/admin/config/'+k,'DELETE').then(function(r){if(!r.ok)throw 0;return r.json();})
      .then(function(c){show(c);st.textContent='Back to the default.';}).catch(function(){st.textContent='Could not reset.';});
    };
  });
}
document.getElementById('auth').addEventListener('submit',function(e){
  e.preventDefault();tok=document.getElementById('tok').value.trim();say('');
  Promise.all([call('/admin/users'),call('/admin/config')]).then(function(rs){
    if(rs[0].status===404)throw new Error('That admin token isn\\'t right.');
    if(!rs[0].ok||!rs[1].ok)throw new Error('Something went wrong.');
    return Promise.all([rs[0].json(),rs[1].json()]);
  }).then(function(d){render(d[0]);fillConfig(d[1]);panel.hidden=false;})
  .catch(function(err){panel.hidden=true;say(err.message);});
});
})();
</script>`,
    }
  );
}

async function configView(env: Env, name: string) {
  const stored = env.USERS ? await env.USERS.get(CONFIG_KEYS[name]) : null;
  const custom = !!(stored && stored.trim());
  return { value: custom ? stored : configDefault(name), custom };
}

export async function handleAdmin(request: Request, env: Env, path: string) {
  const auth = request.headers.get("authorization") || "";
  const given = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!env.ADMIN_TOKEN || !env.USERS || !timingSafeEqual(given, env.ADMIN_TOKEN)) {
    return new Response("Not found", { status: 404 });
  }
  if (path === "/admin/users" && request.method === "GET") {
    const users = [];
    let cursor: string | undefined;
    do {
      const page = await env.USERS.list({ prefix: "athlete:", cursor });
      for (const k of page.keys) {
        const hash = await env.USERS.get(k.name);
        const rec = hash ? await env.USERS.get<any>("user:" + hash, "json") : null;
        if (rec) users.push({ athleteId: rec.athleteId, name: rec.name, created: rec.created, garmin: !!rec.garminKey, oauth: !!rec.accessToken });
      }
      cursor = page.list_complete ? undefined : (page as any).cursor;
    } while (cursor);
    return Response.json(users);
  }
  const m = path.match(/^\/admin\/users\/([^/]+)$/);
  if (m && request.method === "DELETE") {
    const athleteId = decodeURIComponent(m[1]);
    const hash = await env.USERS.get("athlete:" + athleteId);
    if (!hash) return Response.json({ removed: false }, { status: 404 });
    await env.USERS.delete("user:" + hash);
    await env.USERS.delete("athlete:" + athleteId);
    await env.USERS.delete(garminTokenKey(athleteId));
    return Response.json({ removed: true, athleteId });
  }

  // Editable texts: GET all, PUT one (plain-text body), DELETE one (back to default).
  if (path === "/admin/config" && request.method === "GET") {
    return Response.json({ guide: await configView(env, "guide"), coach: await configView(env, "coach"), help: await configView(env, "help") });
  }
  const c = path.match(/^\/admin\/config\/(guide|coach|help)$/);
  if (c) {
    const name = c[1];
    if (request.method === "PUT") {
      const text = await request.text();
      if (!text.trim()) return new Response("Empty text. Use Reset to go back to the default.", { status: 400 });
      if (text.length > CONFIG_MAX) return new Response(`Too long (max ${CONFIG_MAX} characters).`, { status: 400 });
      await env.USERS.put(CONFIG_KEYS[name], text);
      return Response.json(await configView(env, name));
    }
    if (request.method === "DELETE") {
      await env.USERS.delete(CONFIG_KEYS[name]);
      return Response.json(await configView(env, name));
    }
  }
  return new Response("Not found", { status: 404 });
}
