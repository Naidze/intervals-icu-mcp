// Shared HTML page shell and the Instructions dialog.

import { LOGO_URL } from "../config.js";
import { escapeHtml } from "../util.js";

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

// help: HTML for the Instructions dialog, or false for no dialog.
export function page(title: any, inner: string, { help = false, script = "" }: any = {}) {
  return new Response(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" type="image/png" sizes="192x192" href="${LOGO_URL}"><title>${escapeHtml(title)}</title>
<style>
:root{--bg:#f7f7f5;--card:#fff;--ink:#1d1d1b;--muted:#6b6b66;--line:#e2e2dc;--accent:#2f6fde;--err:#b3261e}
@media (prefers-color-scheme:dark){:root{--bg:#161615;--card:#1f1f1d;--ink:#ececea;--muted:#9a9a94;--line:#33332f;--accent:#7aa7ff;--err:#ff8a80}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.5 system-ui,-apple-system,sans-serif}
main{max-width:520px;margin:0 auto;padding:32px 16px}h1{font-size:22px;margin:0 0 8px}p{color:var(--muted);margin:0 0 16px}
.card{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:20px}
label{display:block;font-weight:600;margin:14px 0 6px}input,select{width:100%;padding:12px;border:1px solid var(--line);border-radius:8px;background:var(--bg);color:var(--ink);font:inherit}
button{margin-top:18px;width:100%;padding:12px;border:0;border-radius:8px;background:var(--accent);color:#fff;font:inherit;font-weight:600}
.hint{font-size:13px;color:var(--muted);margin-top:6px}.ok{color:var(--accent);font-weight:600}
details.opt{margin-top:18px;border-top:1px solid var(--line);padding-top:14px}details.opt summary{cursor:pointer;font-weight:600;color:var(--accent)}details.opt.first{margin-top:0;border-top:0;padding-top:0}
label.check{display:flex;gap:10px;align-items:flex-start;font-weight:400;font-size:14px;color:var(--muted);margin-top:18px}label.check input{width:auto;margin-top:3px}.err{color:var(--err);font-weight:600}
code,.url{font-family:ui-monospace,monospace;font-size:13px;word-break:break-all}.url{display:block;padding:12px;border:1px dashed var(--line);border-radius:8px;background:var(--bg);margin:8px 0}
ol{padding-left:20px;margin:0}li{margin:6px 0}
.top{display:flex;justify-content:flex-end;margin-bottom:12px}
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
.connect{background:#e6492d}.connect:hover{filter:brightness(1.05)}
.danger{margin:0;width:auto;padding:8px 14px;background:transparent;color:var(--err);border:1px solid var(--line);border-radius:999px;font-size:14px}
</style></head><body><main>
${help ? `<div class="top"><button type="button" class="ghost" id="open-help">Instructions</button></div>` : ""}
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
