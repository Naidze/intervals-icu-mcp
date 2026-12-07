// Page shell for /train: header with navigation, shared styles (incl. zone colours for graphs).

import { HOVER_JS } from "./graph.js";
import { HeadTags } from "./pwa.js";
import { html, Raw, render, type Child } from "./jsx.js";
import { TSS_POP } from "./score.js";
import { READY_CSS } from "./readycss.js";
import { TAILWIND_CSS } from "./styles/tailwind.gen.js";

const NAV = [
  ["", "Today"],
  ["/plan", "Plan"],
  ["/workouts", "Workouts"],
  ["/progress", "Progress"],
  ["/coach", "Coach"],
  ["/settings", "Settings"],
];

const CSS = `
:root{--bg:#f4f5f2;--card:#fff;--ink:#17191a;--muted:#676d70;--line:#e1e3de;--soft:#eceee9;--accent:#1f7a5a;--accent-ink:#fff;--err:#b3261e;
--z1:#9aa0a6;--z2:#4a7fe0;--z3:#3aa565;--z4:#e2b52b;--z5:#ec8432;--z6:#d9473f;--gtext:#454b4f}
@media (prefers-color-scheme:dark){:root{--bg:#121414;--card:#1b1e1e;--ink:#eceeec;--muted:#9aa19f;--line:#2d3231;--soft:#242828;--accent:#5cc49a;--accent-ink:#0d1a14;--err:#ff8a80;
--z1:#6f767b;--z2:#5b8ff0;--z3:#4cb977;--z4:#e9c03f;--z5:#f39447;--z6:#e9594f;--gtext:#c9cfcd}}
*{box-sizing:border-box}html{-webkit-text-size-adjust:100%;overscroll-behavior:none;touch-action:manipulation}
body{margin:0;overscroll-behavior:none;background:var(--bg);color:var(--ink);font:15px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif}
a{color:inherit}
header.top{position:sticky;top:0;z-index:5;background:color-mix(in srgb,var(--bg) 88%,transparent);backdrop-filter:blur(8px);border-bottom:1px solid var(--line)}
.bar-in{max-width:880px;margin:0 auto;padding:10px 16px;display:flex;align-items:center;gap:16px}
.brand{font-weight:750;letter-spacing:-.01em;text-decoration:none;display:flex;align-items:center;gap:8px}
.brand i{width:22px;height:22px;border-radius:6px;background:linear-gradient(135deg,var(--z2),var(--z3) 55%,var(--z5))}
nav{display:flex;gap:4px;margin-left:auto;overflow-x:auto}
nav a{text-decoration:none;color:var(--muted);padding:6px 12px;border-radius:999px;font-weight:550;white-space:nowrap}
nav a.on{background:var(--soft);color:var(--ink)}
main{max-width:880px;margin:0 auto;padding:24px 16px 64px}
h1{font-size:24px;letter-spacing:-.01em;margin:0 0 4px}h2{font-size:17px;margin:28px 0 10px}
p.sub{color:var(--muted);margin:0 0 20px}
.card{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:18px}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:12px}
a.wk{display:block;text-decoration:none;background:var(--card);border:1px solid var(--line);border-radius:14px;padding:14px 14px 10px;transition:border-color .15s}
a.wk:hover{border-color:var(--accent)}
.wk h3{font-size:15px;margin:0 0 2px}.wk .meta{font-size:13px;color:var(--muted);margin-bottom:10px}
.chips{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 16px}
.chips a{text-decoration:none;font-size:13px;font-weight:550;padding:5px 12px;border-radius:999px;border:1px solid var(--line);color:var(--muted);background:var(--card)}
.chips.small{margin-top:-8px}.chips.small a{font-size:12px;padding:3px 10px}
.chips a.on{background:var(--ink);color:var(--bg);border-color:var(--ink)}
.stats{display:flex;flex-wrap:wrap;gap:8px 24px;margin:14px 0 4px}
.stats div{display:flex;flex-direction:column}.stats b{font-size:18px}.stats span{font-size:12px;color:var(--muted);text-transform:uppercase;letter-spacing:.04em}
.ghead{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:baseline;gap:4px 16px;margin-bottom:6px}
.ghead h2{margin:0;font-size:18px}.ghead span{color:var(--muted);font-size:14px}
svg.graph{display:block;width:100%;height:auto;overflow:visible}
svg.graph.compact{height:56px;border-radius:6px;background:var(--soft)}
svg .z1{fill:var(--z1)}svg .z2{fill:var(--z2)}svg .z3{fill:var(--z3)}svg .z4{fill:var(--z4)}svg .z5{fill:var(--z5)}svg .z6{fill:var(--z6)}
svg text{font:12px system-ui,sans-serif;fill:var(--gtext)}
svg .gy{text-anchor:end}svg .gx{text-anchor:middle}svg .gx[text-anchor=start]{text-anchor:start}svg .gx[text-anchor=end]{text-anchor:end}svg .gw{text-anchor:middle;font-weight:650;fill:var(--ink)}
svg .gd{text-anchor:middle;font-weight:650;fill:#fff}svg .gftpl{text-anchor:end;font-size:11px}
@media (max-width:560px){svg.graph text{font-size:20px}svg.graph .gftpl{font-size:18px}svg.graph .gw{font-size:18px}}
svg .gride{fill:none;stroke:var(--ink);stroke-width:1.6;stroke-linejoin:round;opacity:.85}svg.compact .gride{stroke-width:1.2}svg .ghr{fill:none;stroke:var(--err);stroke-width:1.4;stroke-linejoin:round;opacity:.8}svg .ghrl{fill:var(--err);font-size:11px;text-anchor:end}i.sw.hr{background:none;border-top:2px solid var(--err);height:0;border-radius:0;width:14px}i.sw.ride{background:none;border-top:2px solid var(--ink);height:0;border-radius:0;width:14px}.ridesum{margin:10px 0 0;font-size:15px}.ridesum b{font-weight:600}
svg .gftp{stroke:var(--muted);stroke-dasharray:5 5;stroke-width:1}svg .gbase{stroke:var(--line)}
ul.legend{list-style:none;padding:0;margin:12px 0 4px;display:flex;flex-wrap:wrap;gap:4px 16px;font-size:13px;color:var(--muted)}
ul.legend li{display:flex;align-items:center;gap:6px}i.sw{width:11px;height:11px;border-radius:3px;display:inline-block}
i.sw.z1{background:var(--z1)}i.sw.z2{background:var(--z2)}i.sw.z3{background:var(--z3)}i.sw.z4{background:var(--z4)}i.sw.z5{background:var(--z5)}i.sw.z6{background:var(--z6)}
ul.steps{list-style:none;padding:0;margin:12px 0 0}
.acct{display:flex;align-items:center;gap:12px}.acct .grow{flex:1;min-width:0}
ul.riders{list-style:none;padding:0;margin:0}ul.riders li{display:flex;align-items:center;gap:8px;padding:10px 0;border-top:1px solid var(--line)}ul.riders li:first-child{border-top:0;padding-top:0}ul.riders .grow{flex:1;min-width:0}
.quota-head{display:flex;align-items:baseline;justify-content:space-between;gap:12px}.quota-head b{font-size:20px;font-variant-numeric:tabular-nums}.quota-head b span{font-size:14px;font-weight:500;color:var(--muted)}.quota-head em{font-style:normal;font-weight:650;font-variant-numeric:tabular-nums;color:var(--muted)}
.quota-bar{height:10px;border-radius:999px;background:var(--soft);overflow:hidden;margin-top:10px}.quota-bar i{display:block;height:100%;border-radius:999px;background:var(--accent);min-width:2px}.quota.high .quota-bar i{background:var(--z4)}.quota.full .quota-bar i{background:var(--err)}.quota.full .quota-head em{color:var(--err)}
ul.quota-models{list-style:none;padding:10px 0 0;margin:10px 0 0;border-top:1px solid var(--line);font-size:13px;color:var(--muted)}ul.quota-models li{display:flex;justify-content:space-between;gap:12px;padding:2px 0}ul.quota-models span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}ul.quota-models em{font-style:normal;font-variant-numeric:tabular-nums}
ul.steps li{display:flex;align-items:center;gap:12px;padding:9px 0;border-top:1px solid var(--line)}
ul.steps li:first-child{border-top:0}
ul.steps i.bar{flex:none;width:4px;align-self:stretch;border-radius:4px}
ul.steps div{flex:1;min-width:0}ul.steps b{display:block;font-weight:600}ul.steps span{font-size:13px;color:var(--muted)}
ul.steps em{font-style:normal;font-weight:600;white-space:nowrap;font-variant-numeric:tabular-nums}
ul.steps li.rep{display:block;background:var(--soft);border-radius:12px;padding:10px 12px 4px;margin:8px 0;border-top:0}ul.steps li.rep+li{border-top:0}
ul.steps li.rep>.repn{display:flex;align-items:center;gap:8px;margin:0 0 2px}ul.steps li.rep>.repn b{display:inline-block;background:var(--ink);color:var(--bg);border-radius:999px;padding:2px 9px;font-size:13px;font-variant-numeric:tabular-nums}
ul.steps li.rep>.repn span{font-size:13px;color:var(--muted)}ul.steps li.rep>ul.steps{margin:0}ul.steps li.rep>ul.steps>li{padding:8px 0;border-top-color:color-mix(in srgb,var(--line) 70%,transparent)}ul.steps li.rep>ul.steps>li:first-child{border-top:0}
ul.steps li.rep li.rep{background:var(--card)}
label{display:block;font-weight:600;margin:0 0 6px}
input,select{width:100%;padding:10px 12px;border:1px solid var(--line);border-radius:10px;background:var(--bg);color:var(--ink);font:inherit;font-size:16px}
[hidden]{display:none!important}
button,.btn{display:inline-block;padding:10px 16px;border:0;border-radius:10px;background:var(--accent);color:var(--accent-ink);font:inherit;font-weight:650;cursor:pointer;text-decoration:none}
button.ghost,.btn.ghost{background:transparent;color:var(--ink);border:1px solid var(--line)}
.row{display:flex;flex-wrap:wrap;gap:10px;align-items:flex-end}.row>.grow{flex:1;min-width:160px}
.note{font-size:13px;color:var(--muted);margin-top:8px}.ok{color:var(--accent);font-weight:600}.err{color:var(--err);font-weight:600}
.flash{padding:10px 14px;border-radius:10px;margin-bottom:16px;border:1px solid var(--line);background:var(--card)}
ul.list{list-style:none;padding:0;margin:0}ul.list li{display:flex;justify-content:space-between;gap:12px;padding:10px 0;border-top:1px solid var(--line)}
ul.list li:first-child{border-top:0;padding-top:0}ul.list span{color:var(--muted);font-size:13px;white-space:nowrap}
.back{display:inline-block;color:var(--muted);text-decoration:none;font-size:14px;margin-bottom:10px}
@media (max-width:520px){.brand{font-size:0;gap:0}nav{gap:0}nav a{padding:6px 8px;font-size:14px}}
nav .ico{display:none}@media (max-width:620px){nav .lbl{display:none}nav .ico{display:inline}}
.login{max-width:380px;margin:12vh auto 0}
.ph-base{--ph:var(--z2)}.ph-build{--ph:var(--z3)}.ph-peak{--ph:var(--z5)}.ph-taper{--ph:var(--z4)}
.goalhead{display:flex;justify-content:space-between;align-items:flex-start;gap:12px}.goalhead>div:first-child{flex:1 1 220px;min-width:0}.goalhead .sub{margin-bottom:14px}
.goalhead .acts{flex:0 1 auto;display:flex;flex-wrap:wrap;justify-content:flex-end;gap:6px;padding-top:2px}
@media (max-width:640px){.goalhead.stack{flex-direction:column;gap:0}.goalhead.stack>div:first-child{flex:none}.goalhead.stack .sub{margin-bottom:12px}.goalhead.stack .acts{justify-content:flex-start;padding:0;margin-bottom:20px}}
.card.aiplan{margin-bottom:14px}.card+.card.lift{margin-top:12px}
.btn.small,button.small{padding:7px 12px;font-size:14px;white-space:nowrap}
.phases{position:relative;display:flex;gap:3px;height:28px;margin:0 0 8px}
.ph{background:color-mix(in srgb,var(--ph) 22%,var(--card));border-radius:6px;display:flex;align-items:center;justify-content:center;min-width:0;overflow:hidden}
.ph span{font-size:12px;font-weight:650;color:var(--ink);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;padding:0 4px}
.phases:has(.on) .ph:not(.on){background:color-mix(in srgb,var(--ph) 12%,var(--card))}.phases:has(.on) .ph:not(.on) span{color:var(--muted);font-weight:600}
.ph.on{background:color-mix(in srgb,var(--ph) 55%,var(--card));box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--ph) 80%,transparent)}.ph.on span{font-weight:750}
.phases .now{position:absolute;top:-4px;bottom:-4px;width:3px;margin-left:-1px;background:var(--ink);border-radius:2px}
.tag{display:inline-block;font-size:12px;font-weight:650;color:var(--muted);background:var(--soft);padding:2px 10px;border-radius:999px;margin-bottom:6px}
.ghead h2 a{text-decoration:none}
h2 .muted{color:var(--muted);font-weight:500;font-size:14px}
.week{display:grid;grid-template-columns:repeat(7,1fr);gap:6px}
.week .day{display:flex;flex-direction:column;gap:2px;min-width:0;background:var(--card);border:1px solid var(--line);border-radius:12px;padding:8px;text-decoration:none}
.week .day b{font-size:12px;color:var(--muted);font-weight:650}.week .day span{font-size:13px;font-weight:600;line-height:1.25;overflow:hidden;text-overflow:ellipsis;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}
.week .day em{font-style:normal;font-size:12px;color:var(--muted);margin-bottom:4px}.week .day .rest{color:var(--muted);font-weight:500}
.week .day svg.graph.compact{height:28px;margin-top:auto}
.week .day.today{border-color:var(--accent);box-shadow:0 0 0 1px var(--accent)}.week .day.past{opacity:.55}
@media (max-width:640px){.week{grid-template-columns:1fr}.week .day{display:grid;grid-template-columns:52px 1fr auto;align-items:center;gap:2px 10px}.week .day svg.graph.compact{grid-column:2/4;height:24px}.week .day em{margin:0}.week .day small.xtra{grid-column:2/4}}
.syncrow{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-top:24px;padding-top:14px;border-top:1px solid var(--line)}
i.dot{display:inline-block;width:10px;height:10px;border-radius:50%;background:var(--ph);flex:none}
ul.phlegend{list-style:none;padding:0;margin:10px 0 0;display:grid;gap:4px;font-size:13px;color:var(--muted)}ul.phlegend li{display:flex;gap:8px;align-items:baseline}ul.phlegend b{color:var(--ink)}
svg .lb{fill:var(--ph)}svg .lb.cur{stroke:var(--ink);stroke-width:2}svg .lb-rec{fill:url(#lb-rec);pointer-events:none}svg .lb-hatch{fill:var(--card);opacity:.45}svg g.past{opacity:.35}
.weeks{padding:4px 18px}
details.wkrow{border-top:1px solid var(--line)}details.wkrow:first-child{border-top:0}
details.wkrow summary{display:flex;align-items:center;gap:10px;padding:12px 0;cursor:pointer;list-style:none}details.wkrow summary::-webkit-details-marker{display:none}
details.wkrow summary span{color:var(--muted);font-size:14px;flex:1}details.wkrow summary em{font-style:normal;font-size:13px;color:var(--muted);white-space:nowrap}
ul.sess{list-style:none;padding:0 0 10px 2px;margin:0}ul.sess li{display:grid;grid-template-columns:32px 90px 1fr auto auto;gap:4px 12px;padding:5px 0;font-size:14px;align-items:center}ul.sess li .st{text-align:center}ul.sess li .st b.score{font-size:12px;padding:3px 5px;min-width:26px;text-align:center;vertical-align:0}ul.sess li .du{white-space:nowrap}ul.sess li .du small{font-size:12px}button.info{display:inline-grid;place-items:center;width:.85em;height:.85em;min-width:12px;min-height:12px;max-width:14px;max-height:14px;padding:0;margin:0 0 0 4px;border-radius:50%;border:1px solid currentColor;background:none;color:var(--muted);font:italic 700 9px/1 Georgia,serif;vertical-align:baseline;position:relative;top:-.05em;cursor:pointer;opacity:.9}button.info::after{content:"";position:absolute;inset:-12px}button.info:hover{color:var(--accent)}
.pop{max-width:min(380px,calc(100vw - 32px));padding:18px 20px;border:1px solid var(--line);border-radius:14px;background:var(--card);color:var(--ink);box-shadow:0 12px 40px rgba(0,0,0,.3);font-size:14px;line-height:1.5}.pop::backdrop{background:rgba(0,0,0,.35)}.pop>b{font-size:16px}.pop p{margin:8px 0 0;color:var(--muted)}.pop button{margin-top:14px}
details.tssinfo{margin:8px 0 4px;font-size:13px;color:var(--muted)}details.tssinfo summary{cursor:pointer;width:max-content}details.tssinfo p{margin:6px 0 0}
ul.sess li .d,ul.sess li span{color:var(--muted);font-size:13px}ul.sess li a{font-weight:600;text-decoration:none}ul.sess li.past{opacity:.55}ul.sess li.today a{color:var(--accent)}
@media (max-width:640px){ul.sess li{grid-template-columns:32px 76px 1fr auto;gap:4px 10px}ul.sess li .r{display:none}}
form#goal .card{margin-bottom:12px}h2.first{margin-top:0}
.opts{display:grid;gap:8px}.opts.two{grid-template-columns:1fr 1fr}table.hrz{width:100%;border-collapse:collapse;margin-top:12px;font-size:14px}table.hrz td{padding:6px 4px;border-top:1px solid var(--line);vertical-align:middle}table.hrz input{width:64px;display:inline-block;padding:6px 8px}table.hrz td:last-child{white-space:nowrap}table.hrz td.zlo{white-space:nowrap;color:var(--muted)}table.hrz td:nth-child(2){white-space:nowrap}label.opt{display:flex;gap:10px;align-items:flex-start;font-weight:400;margin:0;padding:10px 12px;border:1px solid var(--line);border-radius:10px;cursor:pointer}
label.opt input{width:auto;margin-top:4px}label.opt b{display:block;font-weight:600}label.opt small{color:var(--muted);font-size:13px}
label.opt:has(input:checked){border-color:var(--accent);background:color-mix(in srgb,var(--accent) 8%,var(--card))}
.evf{margin-top:14px}.days{display:grid;grid-template-columns:repeat(auto-fill,minmax(120px,1fr));gap:8px}
label.dayopt{margin:0;font-weight:600;font-size:13px;color:var(--muted)}label.dayopt span{display:block;margin-bottom:4px}
label.dayopt small{margin-left:6px;font-weight:500;color:var(--accent,inherit)}label.dayopt.past{opacity:.5}a.oneoff{color:inherit;text-decoration:underline dotted}
.ready{margin-top:18px}.rhead{display:flex;gap:16px;align-items:center}.rhead h2{margin:0 0 2px}
.ring{--c:var(--accent);flex:none;width:64px;height:64px;border-radius:50%;display:grid;place-items:center;background:conic-gradient(var(--c) calc(var(--v)*1%),var(--soft) 0)}
.ring b{width:50px;height:50px;border-radius:50%;background:var(--card);display:grid;place-items:center;font-size:19px}
.ring.b-ease{--c:var(--z4)}.ring.b-rest{--c:var(--z6)}
ul.why{list-style:none;padding:0;margin:12px 0 0;display:flex;flex-wrap:wrap;gap:6px}ul.why li{font-size:13px;padding:3px 10px;border-radius:999px;background:var(--soft)}
ul.why li.neg::before{content:"↓ ";color:var(--z6)}ul.why li.pos::before{content:"↑ ";color:var(--accent)}
form.checkin{margin-top:14px;padding-top:12px;border-top:1px solid var(--line);display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center}
form.refresh{margin-top:10px;display:flex;gap:8px 12px;align-items:center;justify-content:space-between;flex-wrap:wrap}form.refresh .note{margin:0}
.feels{display:flex;flex-wrap:wrap;gap:6px}button.feel{padding:6px 12px;font-size:14px;background:var(--soft);color:var(--ink);font-weight:600}button.feel.on{background:var(--accent);color:var(--accent-ink)}
label.sick{display:inline-flex;gap:8px;align-items:center;font-weight:600;font-size:14px;margin:0;padding:6px 12px 6px 8px;border-radius:10px;background:var(--soft);color:var(--ink);cursor:pointer;user-select:none}
label.sick input{-webkit-appearance:none;appearance:none;position:relative;flex:none;width:30px;height:18px;padding:0;margin:0;border:0;border-radius:999px;background:color-mix(in srgb,var(--muted) 45%,transparent);cursor:pointer;transition:background .15s}
label.sick input::before{content:"";position:absolute;top:2px;left:2px;width:14px;height:14px;border-radius:50%;background:#fff;box-shadow:0 1px 2px rgba(0,0,0,.25);transition:transform .15s}
label.sick input:checked{background:var(--z6)}label.sick input:checked::before{transform:translateX(12px)}label.sick input:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
label.sick:has(input:checked){background:color-mix(in srgb,var(--z6) 18%,var(--card))}
form.rpe{display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:space-between;margin-top:12px}
.rpes{display:flex;flex-wrap:wrap;gap:4px}.rpes button{width:34px;padding:6px 0;background:var(--soft);color:var(--ink);font-size:14px}
b.score{display:inline-block;font-size:11px;line-height:1;padding:2px 4px;border-radius:5px;color:#fff;vertical-align:1px}b.score.big{font-size:18px;padding:7px 8px;border-radius:9px;margin-right:10px;vertical-align:0}b.score.sc-hi{background:var(--accent);color:var(--accent-ink)}b.score.sc-mid{background:var(--z4);color:#222}b.score.sc-lo{background:var(--err);color:var(--card)}p.scoreline{display:flex;align-items:flex-start;margin:12px 0 4px}
i.mk{font-style:normal;font-weight:700}i.mk.ok{color:var(--accent)}i.mk.miss{color:var(--err)}i.mk.ad{color:var(--z5)}
.week .day.st-done{opacity:1}.week .day.st-missed span{text-decoration:line-through}
.chks{display:flex;flex-wrap:wrap;gap:6px}label.chk{margin:0;font-weight:600;font-size:14px;display:flex;align-items:center;gap:6px;padding:8px 12px;border:1px solid var(--line);border-radius:10px;cursor:pointer}label.chk input{width:auto}
label.chk:has(input:checked){border-color:var(--z5);background:color-mix(in srgb,var(--z5) 10%,var(--card))}
small.gym{font-size:11px;font-weight:700;color:var(--z5)}small.run{display:block;font-size:11px;font-weight:700;color:var(--z2)}.runline{color:var(--muted);margin:-6px 0 14px}ul.sess li.strength a{color:var(--z5)}ul.sess li.restday .rn{font-style:italic}ul.aiweeks{margin:6px 0 0;padding-left:18px}ul.aiweeks li{margin:2px 0}
.alts{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:8px}.alts form{margin:0}
h3.alt{font-size:13px;text-transform:uppercase;letter-spacing:.04em;color:var(--muted);margin:14px 0 8px}h3.alt:first-child{margin-top:0}
button.altbtn{width:100%;text-align:left;background:var(--bg);color:var(--ink);border:1px solid var(--line);padding:10px;display:flex;flex-direction:column;gap:2px;font-weight:400}
button.altbtn:hover{border-color:var(--accent)}button.altbtn b{font-size:14px}button.altbtn span{font-size:12px;color:var(--muted)}button.altbtn svg.graph.compact{height:28px;margin-top:4px}
.hov{position:relative;touch-action:pan-y;cursor:crosshair}.hov-line{position:absolute;top:0;bottom:22px;width:1px;background:var(--muted);pointer-events:none;opacity:.6}
.hov-tip{position:absolute;top:4px;z-index:3;background:var(--card);border:1px solid var(--line);border-radius:8px;padding:7px 10px;font-size:13px;line-height:1.45;box-shadow:0 4px 14px rgba(0,0,0,.12);pointer-events:none;white-space:nowrap}
.hov-tip>b{display:block;margin-bottom:2px}.hov-tip div{display:flex;align-items:center;gap:6px;color:var(--muted)}.hov-tip div b{color:var(--ink)}
svg .ln{fill:none;stroke-width:2.2}svg .l-ctl{stroke:var(--z2)}svg .l-atl{stroke:var(--z5)}svg .l-form{stroke:var(--z3);stroke-dasharray:4 3}
i.sw.l-ctl{background:var(--z2)}i.sw.l-atl{background:var(--z5)}i.sw.l-form{background:var(--z3)}
svg .lb.plan{fill:var(--line)}svg .lb.act{fill:var(--accent)}i.sw.plan{background:var(--line)}i.sw.act{background:var(--accent)}
.week a.day{color:inherit}
.coachnote{margin-top:12px;border-left:4px solid var(--accent)}.coachnote b{font-size:13px;text-transform:uppercase;letter-spacing:.04em;color:var(--accent)}.coachnote p{color:var(--ink);margin:4px 0 6px}.coachnote a{font-size:14px;color:var(--accent);text-decoration:none;font-weight:600}
.chat{display:flex;flex-direction:column;gap:10px;margin-bottom:14px}.msg{max-width:85%;padding:10px 14px;border-radius:14px;white-space:pre-wrap}
.msg.user{align-self:flex-end;background:var(--accent);color:var(--accent-ink);border-bottom-right-radius:4px}.msg.model{align-self:flex-start;background:var(--card);border:1px solid var(--line);border-bottom-left-radius:4px}
.msg small{display:block;margin-top:6px;font-size:12px;opacity:.75}
.msg.err{border-color:var(--err);color:var(--err)}.msg.typing{display:flex;gap:5px;align-items:center;padding:14px 16px}
.msg.typing i{width:7px;height:7px;border-radius:50%;background:var(--muted);animation:dot 1.2s infinite ease-in-out}.msg.typing i:nth-child(2){animation-delay:.15s}.msg.typing i:nth-child(3){animation-delay:.3s}
@keyframes dot{0%,80%,100%{opacity:.25;transform:translateY(0)}40%{opacity:1;transform:translateY(-3px)}}
@media (prefers-reduced-motion:reduce){.msg.typing i{animation:none;opacity:.6}}
.busy{position:fixed;inset:0;z-index:50;display:grid;place-items:center;padding:24px;background:color-mix(in srgb,var(--bg) 88%,transparent);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);animation:fadein .2s ease-out}
.busy-in{max-width:320px;text-align:center}.busy-in h2{margin:18px 0 6px;font-size:20px}.busy-in p{margin:0;color:var(--muted);min-height:3em;transition:opacity .3s}
.spin{width:44px;height:44px;margin:0 auto;border-radius:50%;border:4px solid color-mix(in srgb,var(--muted) 30%,transparent);border-top-color:var(--accent,#3fbf8f);animation:spin .9s linear infinite}
#refreshing{display:flex;gap:10px;align-items:center}#refreshing .spin{width:18px;height:18px;border-width:3px;margin:0;flex:none}
.busy-bar{height:4px;margin-top:18px;border-radius:2px;background:color-mix(in srgb,var(--muted) 25%,transparent);overflow:hidden}.busy-bar i{display:block;height:100%;width:0;background:var(--accent,#3fbf8f);transition:width 1.5s ease-out}
@keyframes spin{to{transform:rotate(360deg)}}@keyframes fadein{from{opacity:0}}
@media (prefers-reduced-motion:reduce){.spin{animation-duration:3s}.busy{animation:none}}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}button:disabled{opacity:.55;cursor:default}
.chathead{display:flex;align-items:center;justify-content:space-between;gap:12px}.chathead h1{margin-bottom:0}.clearchat button{padding:6px 12px;font-size:13px}.chathead+p.sub{margin-top:6px}
.composer{position:sticky;bottom:0;z-index:4;margin:0 -16px -64px;padding:8px 16px calc(12px + env(safe-area-inset-bottom));background:color-mix(in srgb,var(--bg) 90%,transparent);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);border-top:1px solid var(--line)}
#ask{display:flex;align-items:flex-end;gap:4px;background:var(--card);border:1px solid var(--line);border-radius:24px;padding:5px 5px 5px 5px;transition:border-color .15s}#ask:focus-within{border-color:var(--accent)}
textarea.ask{flex:1;min-width:0;padding:8px 0;border:0;outline:0;background:transparent;color:var(--ink);font:inherit;font-size:16px;line-height:1.4;resize:none;max-height:160px;overflow-y:auto}
button.send{flex:none;width:38px;height:38px;margin-bottom:1px;padding:0;border-radius:50%;display:grid;place-items:center}button.send:disabled{opacity:.35}
.sugg{display:flex;gap:6px;margin:0 -16px 8px;padding:0 16px;overflow-x:auto;scrollbar-width:none}.sugg::-webkit-scrollbar{display:none}.sugg button{flex:none;white-space:nowrap;padding:6px 12px;font-size:13px;background:var(--soft);color:var(--ink);font-weight:500;border-radius:999px}
.msg.err button.retry{display:block;margin-top:8px;padding:5px 12px;font-size:13px;background:transparent;color:var(--err);border:1px solid var(--err);border-radius:999px}
.pbtn{flex:none;width:38px;height:38px;margin:0 0 1px;border-radius:50%;display:grid;place-items:center;color:var(--muted);cursor:pointer;transition:color .15s,background .15s}.pbtn:hover{color:var(--accent);background:var(--soft)}#photo:focus-visible+.pbtn{outline:2px solid var(--accent);outline-offset:1px}
.msg img.pthumb{display:block;width:min(220px,100%);height:auto;border-radius:10px;margin:2px 0 6px}.msg.user img.pthumb:only-child{margin-bottom:2px}
.msg .tlabel{margin-left:6px;font-size:13px;color:var(--muted)}
.msg.pmsg{width:100%;max-width:640px}.pcard{white-space:normal;margin-top:12px;padding-top:12px;border-top:1px solid var(--line)}.pcard .ghead h2{font-size:16px}
ul.lifts{margin:8px 0 0;padding-left:20px}ul.lifts li{padding:3px 0}
.ghead span.pill.main{font-size:12px;font-weight:650;color:var(--accent);border:1px solid var(--accent);padding:1px 9px;border-radius:999px}form.mainpick{margin:10px 0 0}
form.psave{display:flex;flex-wrap:wrap;align-items:flex-end;justify-content:space-between;gap:10px;margin-top:14px}form.psave button{height:44px;padding:0 18px}
label.pdate{display:flex;flex-direction:column;gap:4px;flex:1 1 130px;min-width:0;max-width:220px;margin:0;overflow:hidden;font-size:13px;font-weight:400;color:var(--muted)}label.pdate input{box-sizing:border-box;width:100%;min-width:0;height:44px;margin:0;font:inherit;font-size:16px;padding:0 10px;border:1px solid var(--line);border-radius:10px;background:var(--bg);color:var(--ink);color-scheme:light dark}label.pdate input{-webkit-appearance:none;appearance:none;display:block;max-width:100%;text-align:left}label.pdate input{line-height:42px}label.pdate input::-webkit-date-and-time-value{text-align:left;margin:0;line-height:42px;min-height:42px;display:flex;align-items:center}label.pdate input::-webkit-datetime-edit{padding:0}
.pbtns{display:flex;gap:8px}p.pq{margin:12px 0 0;font-size:14px;color:var(--muted)}p.pq+form.psave{margin-top:8px}p.phint{font-size:12px;color:var(--muted);margin:8px 0 0}
p.pstate{margin:12px 0 0;font-weight:600;color:var(--muted)}p.pstate.ok{color:var(--accent)}p.perr{color:var(--err);margin:10px 0 0;font-size:14px}
.msg{animation:msgin .18s ease-out}@keyframes msgin{from{opacity:0;transform:translateY(6px)}}@media (prefers-reduced-motion:reduce){.msg{animation:none}}
@media (max-width:620px){nav a{padding:6px 7px;font-size:13px}}
button.danger{background:transparent;color:var(--err);border:1px solid var(--line)}
.card.actions{padding:0;overflow:hidden}.card.actions form+form{border-top:1px solid var(--line)}
button.act{display:flex;width:100%;align-items:center;justify-content:space-between;gap:12px;background:transparent;color:var(--ink);text-align:left;padding:14px 16px;border-radius:0;font-weight:400}
button.act:hover{background:color-mix(in srgb,var(--ink) 5%,transparent)}button.act b{display:block;font-weight:650}button.act.danger b{color:var(--err)}button.act.danger{border:0}
button.act small{display:block;font-size:13px;color:var(--muted);margin-top:2px}button.act i{font-style:normal;font-size:22px;line-height:1;color:var(--muted)}
${READY_CSS}`;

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
const BUSY_JS = `(function(){
document.addEventListener('submit',function(e){var f=e.target;if(!f||!f.dataset||!f.dataset.busy)return;
if(f.dataset.sent){e.preventDefault();return;}f.dataset.sent='1';
var ai=f.dataset.busyAi&&f.elements.builder&&f.elements.builder.value==='ai';var t;try{t=JSON.parse(ai?f.dataset.busyAi:f.dataset.busy);}catch(x){t=['Working…'];}
var o=document.createElement('div');o.className='busy';o.setAttribute('role','status');o.setAttribute('aria-live','polite');
o.innerHTML='<div class="busy-in"><div class="spin"></div><h2></h2><p></p><div class="busy-bar"><i></i></div></div>';
o.querySelector('h2').textContent=t[0];document.body.appendChild(o);
var p=o.querySelector('p'),bar=o.querySelector('.busy-bar i'),i=0;p.textContent=t.length>1?t[1]:'';
var tick=setInterval(function(){i++;var n=t.length>1?1+(i%(t.length-1)):0;p.style.opacity=0;setTimeout(function(){p.textContent=t[n]||'';p.style.opacity=1;},300);bar.style.width=Math.min(92,100*(1-Math.pow(.85,i)))+'%';},2400);
setTimeout(function(){bar.style.width='12%';},50);
f.querySelectorAll('button[type=submit]').forEach(function(b){setTimeout(function(){b.disabled=true;},0);});
addEventListener('pageshow',function(ev){if(ev.persisted){clearInterval(tick);o.remove();delete f.dataset.sent;f.querySelectorAll('button[type=submit]').forEach(function(b){b.disabled=false;});}});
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
        <style dangerouslySetInnerHTML={{ __html: CSS + TAILWIND_CSS }} />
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
        {body.includes('popovertarget="tss-pop"') ? <Raw html={TSS_POP} /> : null}
        <script dangerouslySetInnerHTML={{ __html: BUSY_JS }} />
        {body.includes('class="hov"') ? <script dangerouslySetInnerHTML={{ __html: HOVER_JS }} /> : null}
      </body>
    </html>
  );
  return new Response("<!doctype html>" + render(page), {
    status,
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-frame-options": "DENY", ...headers },
  });
}
