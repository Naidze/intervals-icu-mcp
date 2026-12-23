// What the privacy policy and the terms of use share: who runs it, where to write, and the look (a green top, the short
// version, then sections with their list on the left on wide screens).

import { WATTS_HOST } from "../config.js";
import { page } from "./layout.js";

// Forwarded to the owner by Cloudflare Email Routing.
export const CONTACT = `<a href="mailto:privacy@${WATTS_HOST}" style="white-space:nowrap">privacy@${WATTS_HOST}</a>`;

const CSS = `main{max-width:1000px;padding:0 20px 56px}
.phead{padding:0 20px}.phead>*{max-width:960px;margin-left:auto;margin-right:auto}
.phead .brand{padding-top:20px;color:#fff;text-decoration:none}.phead h1{font-size:38px;line-height:1.08;letter-spacing:-.03em;margin-top:32px;margin-bottom:12px}
.phead p{color:#d9ece4;font-size:18px;margin-bottom:0}.phead p>span{display:block;max-width:36em;text-wrap:pretty}.phead .when{font-size:15px;padding:16px 0 36px}
.short{display:grid;gap:20px 40px;margin:0;padding:36px 0;list-style:none;border-bottom:1px solid var(--line)}.short li{margin:0;color:var(--muted)}.short b{display:block;color:var(--ink);font-size:17px}
.toc{display:none}
section{padding-top:40px;scroll-margin-top:0}h2{font-size:24px;letter-spacing:-.02em;line-height:1.25;margin:0 0 12px}h3{font-size:17px;margin:28px 0 4px}
.text p{max-width:42em}.text section>p{color:var(--ink)}
dl{margin:0}dl>div{padding:14px 0;border-top:1px solid var(--line)}dl>div:last-child{border-bottom:1px solid var(--line)}dt{font-weight:600}dd{margin:2px 0 0;color:var(--muted);max-width:42em}
.gap{margin-top:20px}
@media (min-width:640px){.short{grid-template-columns:1fr 1fr}dl>div{display:grid;grid-template-columns:200px minmax(0,1fr);gap:24px}dd{margin:0}}
@media (min-width:900px){.phead h1{font-size:48px;margin-top:44px}.phead .when{padding-bottom:48px}
.cols{display:grid;grid-template-columns:180px minmax(0,1fr);gap:56px}.toc{display:block;position:sticky;top:0;align-self:start;padding-top:44px;font-size:15px}
.toc a{display:block;padding:6px 0;color:var(--muted);text-decoration:none}.toc a:hover{color:var(--accent);text-decoration:underline}}
@media print{.toc{display:none}.cols{display:block}}`;

// Rows of "what: about it".
export const rows = (list: [string, string][]) => `<dl>${list.map(([t, d]) => `<div><dt>${t}</dt><dd>${d}</dd></div>`).join("")}</dl>`;

// Who runs Watts Next and is responsible for its data (the user chose to show name and country, 2026-12-23).
export const RUN_BY = "Mantas Naidzinavičius, in Lithuania";

export type Section = [id: string, title: string, html: string];

// lead: under the title. short: the points at the top. end: below the last section. home: where the name leads.
export function legalPage({ title, name, icon, home, lead, updated, short, sections, end }: { title: string; name: string; icon: string; home: string; lead: string; updated: string; short: [string, string][]; sections: Section[]; end: string }) {
  const hero = `<header class="green phead"><div><a class="brand" href="${home}">${icon}${name}</a></div>
<h1>${title}</h1>
<p><span>${lead}</span></p>
<p class="when">Last updated ${updated}</p></header>`;
  return page(
    `${title} · ${name}`,
    `<ul class="short">
${short.map(([t, d]) => `<li><b>${t}</b>${d}</li>`).join("\n")}
</ul>
<div class="cols"><nav class="toc" aria-label="On this page">${sections.map(([id, t]) => `<a href="#${id}">${t}</a>`).join("")}</nav>
<div class="text">
${sections.map(([id, t, html]) => `<section id="${id}"><h2>${t}</h2>${html}</section>`).join("\n")}
<p class="gap">${end}</p>
</div></div>`,
    { hero, css: CSS, icon }
  );
}
