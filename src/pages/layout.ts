// Shared HTML page shell and the Instructions dialog. The look is Watts Next's (green, its logo family), but the
// connector has its own mark, name and picture: they are two separate things.

import { APP_NAME, MCP_URL, WATTS_HOST } from "../config.js";
import { escapeHtml } from "../util.js";
import { CHAT_CSS, MARK } from "./art.js";

// What a chat shows when someone shares the join link. The picture needs a full address, and is one static file
// (public/mcp/link-preview.jpg, 1200×630, made by scripts/link-preview/mcp.mjs). Facebook and Messenger keep a picture by
// its address, a failed one too: raise the ?v= when it changes or got stuck. og:url: the page that has these tags.
const ABOUT = "Connect Intervals.icu to Claude or ChatGPT: ask about your training, or send a photo of a workout and have it on your calendar.";
const SHARE_TAGS = `<meta name="description" content="${ABOUT}">
<meta property="og:type" content="website"><meta property="og:url" content="${MCP_URL}/join"><meta property="og:site_name" content="${APP_NAME}"><meta property="og:title" content="${APP_NAME}">
<meta property="og:description" content="${ABOUT}">
<meta property="og:image" content="https://${WATTS_HOST}/mcp/link-preview.jpg?v=2"><meta property="og:image:type" content="image/jpeg"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${APP_NAME}: your training, in your chat"><meta name="twitter:card" content="summary_large_image">`;

export const HELP_BUTTON = `<button type="button" class="ghost" id="open-help">Instructions</button>`;
export const BRAND = `<span class="brand">${MARK}${APP_NAME}</span>`;

const helpDialog = (html: boolean) => `<dialog id="help" aria-labelledby="help-title">
<div class="dlg-head"><h2 id="help-title">How it works</h2><button type="button" class="ghost" id="close-help">Close</button></div>
<div class="dlg-body">${html}</div>
</dialog>`;

const HELP_SCRIPT = `<script>
(function(){var d=document.getElementById('help'),o=document.getElementById('open-help'),c=document.getElementById('close-help');
if(!d||!d.showModal){o.style.display='none';return;}
o.addEventListener('click',function(){d.showModal();});
c.addEventListener('click',function(){d.close();});
d.addEventListener('click',function(e){if(e.target===d)d.close();});})();
</script>`;

// A green top with a pitch, a form card and, on wide screens, the example chat beside it: /join and the sign-in page.
export const HERO_CSS = `${CHAT_CSS}
.hero{overflow:hidden}.hero .bar,.in{max-width:1000px;margin:0 auto;padding-left:20px;padding-right:20px}.hero .bar{padding-top:20px}
.pitch h1{font-size:44px;line-height:1.06;letter-spacing:-.035em;margin:0 0 14px}.pitch h1 em{font-style:normal;color:#ffd34d}.pitch>p{color:#d9ece4;font-size:18px;margin:0 0 24px;max-width:27em;text-wrap:pretty}
.cols{display:grid;gap:36px;padding-top:32px}.signup{background:var(--card);color:var(--ink);border-radius:16px;padding:20px;box-shadow:0 18px 40px -18px rgba(0,0,0,.5)}
.signup label{margin-top:0}.signup .err{margin-bottom:12px}.signup .hint{margin-top:12px}
.other{display:flex;align-items:center;gap:12px;margin-top:24px;color:#fff;text-decoration:none}.other img{flex:none;border-radius:10px;box-shadow:0 0 0 1px rgba(255,255,255,.35)}.other span{flex:1}.other b,.other small{display:block}.other small{font-size:14px;color:#d9ece4}.other i{font-style:normal;font-size:24px;line-height:1}.other:hover b{text-decoration:underline;text-underline-offset:3px}
.hero .chat{border-radius:24px 24px 0 0;box-shadow:0 0 0 8px #0c1210,0 24px 60px rgba(0,0,0,.4)}
@media (min-width:860px){.cols{grid-template-columns:minmax(0,1fr) minmax(0,440px);gap:64px;padding-top:44px}.pitch{padding-bottom:56px}.pitch h1{font-size:56px}.hero .chat{align-self:end}}`;

// help: HTML for the Instructions dialog, or false for no dialog. hero: a page's own green top in place of the plain bar
// (it holds BRAND and HELP_BUTTON itself). share: link preview tags. css: styles only that page needs.
// icon: the mark in the browser tab, when it isn't the connector's.
export function page(title: any, inner: string, { help = false, script = "", hero = "", share = false, css = "", icon = MARK }: any = {}) {
  return new Response(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)}</title>
<link rel="icon" type="image/svg+xml" href="data:image/svg+xml,${encodeURIComponent(icon)}"><meta name="theme-color" content="#207c5c">
${share ? SHARE_TAGS : ""}
<style>
:root{--bg:#f4f5f2;--card:#fff;--ink:#17191a;--muted:#676d70;--line:#e1e3de;--accent:#1f7a5a;--accent-ink:#fff;--err:#b3261e}
@media (prefers-color-scheme:dark){:root{--bg:#121414;--card:#1b1e1e;--ink:#eceeec;--muted:#9aa19f;--line:#2d3231;--accent:#5cc49a;--accent-ink:#0d1a14;--err:#ff8a80}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.5 system-ui,-apple-system,sans-serif}
main{max-width:560px;margin:0 auto;padding:32px 16px 48px}h1{font-size:28px;line-height:1.2;letter-spacing:-.02em;margin:0 0 8px;text-wrap:balance}a{color:var(--accent)}p{color:var(--muted);margin:0 0 16px}
.card{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:20px}
label{display:block;font-weight:600;margin:14px 0 6px}input,select{width:100%;padding:12px;border:1px solid var(--line);border-radius:8px;background:var(--bg);color:var(--ink);font:inherit}
button{margin-top:18px;width:100%;padding:12px;border:0;border-radius:8px;background:var(--accent);color:var(--accent-ink);font:inherit;font-weight:650;cursor:pointer}button:hover{filter:brightness(1.06)}
:focus-visible{outline:3px solid #f5b800;outline-offset:2px}
.hint{font-size:13px;color:var(--muted);margin-top:6px}.ok{color:var(--accent);font-weight:600}
details.opt{margin-top:18px;border-top:1px solid var(--line);padding-top:14px}details.opt summary{cursor:pointer;font-weight:600;color:var(--accent)}details.opt.first{margin-top:0;border-top:0;padding-top:0}
label.check{display:flex;gap:10px;align-items:flex-start;font-weight:400;font-size:14px;color:var(--muted);margin-top:18px}label.check input{width:auto;margin-top:3px}.err{color:var(--err);font-weight:600}
code,.url{font-family:ui-monospace,monospace;font-size:13px;word-break:break-all}.url{display:block;padding:12px;border:1px dashed var(--line);border-radius:8px;background:var(--bg);margin:8px 0}
ol{padding-left:20px;margin:0}li{margin:6px 0}
.green{background:linear-gradient(#207c5c,#154f3b);color:#fff}.bar{display:flex;align-items:center;justify-content:space-between;gap:12px;max-width:560px;margin:0 auto;padding:12px 16px}
.brand{display:flex;align-items:center;gap:10px;font-weight:700;letter-spacing:-.01em}.brand svg{width:36px;height:36px;flex:none;border-radius:9px;box-shadow:0 0 0 1px rgba(255,255,255,.35)}
.green .ghost{color:#fff;border-color:rgba(255,255,255,.45)}
.ghost{margin:0;width:auto;padding:8px 14px;background:transparent;color:var(--accent);border:1px solid var(--line);border-radius:999px;font-size:14px}
dialog{width:min(560px,calc(100vw - 32px));max-height:calc(100dvh - 32px);padding:0;border:1px solid var(--line);border-radius:14px;background:var(--card);color:var(--ink)}
dialog::backdrop{background:rgba(0,0,0,.45)}
.dlg-head{position:sticky;top:0;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:16px 20px;border-bottom:1px solid var(--line);background:var(--card)}
.dlg-head h2{font-size:18px;margin:0}.dlg-head button{margin:0;width:auto;padding:6px 12px}
.dlg-body{padding:4px 20px 20px}.dlg-body h3{font-size:16px;margin:20px 0 6px}.dlg-body p,.dlg-body li{color:var(--ink)}
.dlg-body ul{padding-left:20px;margin:6px 0}.dlg-body .note{color:var(--muted);font-size:14px}
.users{list-style:none;padding:0;margin:16px 0 0}.users li{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 0;border-top:1px solid var(--line);margin:0}
.card>.users{margin:0}.card>.users li:first-child{border-top:0;padding-top:0}.users .who b{display:block}.users .who span{font-size:13px;color:var(--muted)}
.sec{font-size:17px;margin:28px 0 8px}
textarea{width:100%;padding:12px;border:1px solid var(--line);border-radius:8px;background:var(--bg);color:var(--ink);font:13px/1.5 ui-monospace,monospace;resize:vertical}
.row{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:12px}.row button{margin:0;width:auto;padding:10px 16px}
.link{display:inline-block;text-decoration:none}
.badge{display:inline-block;font-size:12px;font-weight:600;padding:2px 10px;border-radius:999px;border:1px solid var(--line);color:var(--muted);margin-bottom:10px}.badge.on{color:var(--accent);border-color:var(--accent)}
.danger{margin:0;width:auto;padding:8px 14px;background:transparent;color:var(--err);border:1px solid var(--line);border-radius:999px;font-size:14px}
@media (min-width:720px){h1{font-size:32px}}
${css}</style></head><body>
${hero || `<header class="green"><div class="bar">${BRAND}${help ? HELP_BUTTON : ""}</div></header>`}
<main>
${inner}
</main>
${help ? helpDialog(help) + HELP_SCRIPT : ""}
${script}
</body></html>`,
    { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-frame-options": "DENY" } }
  );
}

export const GARMIN_CONSENT =
  "I understand that Garmin's terms say a Personal API key is for my own use, and that this shared service, run by the group's admin, will store my key and use it to read my Garmin data. Garmin could revoke the key.";
