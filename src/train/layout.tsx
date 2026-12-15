// Page shell for /train: header with navigation, shared styles (incl. zone colours for graphs).

import { HOVER_JS } from "./graph.js";
import { RING_JS } from "./cards.js";
import { HeadTags } from "./pwa.js";
import { html, Raw, render, type Child } from "./jsx.js";
import { TssPop } from "./cards.js";
import { TAILWIND_CSS } from "./styles/tailwind.gen.js";

const NAV = [
  ["", "Today"],
  ["/plan", "Plan"],
  ["/workouts", "Workouts"],
  ["/progress", "Progress"],
  ["/coach", "Coach"],
  ["/settings", "Settings"],
];

// A card of actions, one tappable row each: a bold title, a line on what it does, and a › (the "Other options" list).
// items: { action (form URL), fields ({ name: value } hidden inputs), title, sub, danger, confirm (text shown on a
// first tap; the second tap submits), attrs (extra form attributes) }. Falsy items are left out.
// A title or sub given as a string is HTML built the old way (already escaped).
export interface Action {
  action: string;
  fields?: Record<string, string | number>;
  title: Child;
  sub?: Child;
  danger?: boolean;
  confirm?: string;
  attrs?: Record<string, string>;
}
const asHtml = (x: Child) => (typeof x === "string" ? <Raw html={x} /> : x);

export function ActionList({ items }: { items: (Action | null | undefined | false | "")[] }) {
  const rows = items.filter(Boolean) as Action[];
  if (!rows.length) return null;
  return (
    <div class="card actions">
      {rows.map((a) => (
        <form method="post" action={a.action} {...(a.attrs || {})}>
          {Object.entries(a.fields || {}).map(([k, v]) => (
            <input type="hidden" name={k} value={String(v)} />
          ))}
          <button
            class={"act" + (a.danger ? " danger" : "")}
            type="submit"
            onclick={a.confirm ? `return this.dataset.armed?true:(this.dataset.armed=1,this.querySelector('b').textContent=${JSON.stringify(a.confirm)},false)` : undefined}
          >
            <span>
              <b>{asHtml(a.title)}</b>
              {a.sub ? <small>{asHtml(a.sub)}</small> : null}
            </span>
            <i aria-hidden="true">›</i>
          </button>
        </form>
      ))}
    </div>
  );
}
/** ActionList as an HTML string, for pages still built from strings. */
export const actionList = (items: Parameters<typeof ActionList>[0]["items"]) => render(<ActionList items={items} />);


// active: the nav path that is current ("" for Today), or null for pages without nav (sign-in).
// Forms with data-busy (a JSON list of status texts; data-busy-ai when the AI coach is picked) show a
// full-screen "working" overlay while the server builds, cycling through the texts, and can't be sent twice.
// The page behind the overlay can't scroll while it's up (html.busy-lock).
const BUSY_JS = `(function(){
document.addEventListener('submit',function(e){var f=e.target;if(!f||!f.dataset||!f.dataset.busy)return;
if(f.dataset.sent){e.preventDefault();return;}f.dataset.sent='1';
var ai=f.dataset.busyAi&&f.elements.builder&&f.elements.builder.value==='ai';var t;try{t=JSON.parse(ai?f.dataset.busyAi:f.dataset.busy);}catch(x){t=['Working…'];}
var o=document.createElement('div');o.className='busy';o.setAttribute('role','status');o.setAttribute('aria-live','polite');
o.innerHTML='<div class="busy-in"><div class="spin"></div><h2></h2><p></p><div class="busy-bar"><i></i></div></div>';
o.querySelector('h2').textContent=t[0];document.body.appendChild(o);document.documentElement.classList.add('busy-lock');
var p=o.querySelector('p'),bar=o.querySelector('.busy-bar i'),i=0;p.textContent=t.length>1?t[1]:'';
var tick=setInterval(function(){i++;var n=t.length>1?1+(i%(t.length-1)):0;p.style.opacity=0;setTimeout(function(){p.textContent=t[n]||'';p.style.opacity=1;},300);bar.style.width=Math.min(92,100*(1-Math.pow(.85,i)))+'%';},2400);
setTimeout(function(){bar.style.width='12%';},50);
f.querySelectorAll('button[type=submit]').forEach(function(b){setTimeout(function(){b.disabled=true;},0);});
addEventListener('pageshow',function(ev){if(ev.persisted){clearInterval(tick);o.remove();document.documentElement.classList.remove('busy-lock');delete f.dataset.sent;f.querySelectorAll('button[type=submit]').forEach(function(b){b.disabled=false;});}});
});})();`;

interface PageOpts {
  active?: string | null;
  status?: number;
  headers?: Record<string, string>;
}

function Nav({ base, active }: { base: string; active: string }) {
  return (
    <nav>
      {NAV.map(([p, n]) => (
        <a href={`${base}${p || "/"}`} {...(p === active ? { class: "on", "aria-current": "page" } : {})} {...(p === "/settings" ? { "aria-label": "Settings" } : {})}>
          {p === "/settings" ? (
            <>
              <span class="lbl">Settings</span>
              <span class="ico" aria-hidden="true">⚙</span>
            </>
          ) : (
            n
          )}
        </a>
      ))}
    </nav>
  );
}

// The page shell: head (PWA tags, all CSS), header with navigation, the page, and the shared scripts.
// inner: JSX, or an HTML string from a page still built the old way.
export function trainPage(base: string, title: string, inner: Child, { active = null, status = 200, headers = {} }: PageOpts = {}) {
  const body = html(inner);
  const page = (
    <html lang="en">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no" />
        <meta name="robots" content="noindex" />
        <title>{title} · Watts Next</title>
        <HeadTags base={base} />
        <style dangerouslySetInnerHTML={{ __html: TAILWIND_CSS }} />
      </head>
      <body>
        <header class="top">
          <div class="bar-in">
            <a class="brand" href={`${base}/`}>
              <i></i>Watts Next
            </a>
            {active == null ? null : <Nav base={base} active={active} />}
          </div>
        </header>
        <main>
          <Raw html={body} />
        </main>
        {body.includes('popovertarget="tss-pop"') ? <TssPop /> : null}
        <script dangerouslySetInnerHTML={{ __html: BUSY_JS }} />
        {body.includes('class="hov"') ? <script dangerouslySetInnerHTML={{ __html: HOVER_JS }} /> : null}
        {body.includes('class="ring ') ? <script dangerouslySetInnerHTML={{ __html: RING_JS }} /> : null}
      </body>
    </html>
  );
  return new Response("<!doctype html>" + render(page), {
    status,
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-frame-options": "DENY", ...headers },
  });
}
