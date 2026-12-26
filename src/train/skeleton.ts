// Skeletons: grey shapes where the content will be, while the rider waits. Two uses:
//   - moving to a page the phone holds no copy of (pagecache.ts): SKEL_JS puts that page's shape on screen at once
//   - a page that shows before all its data is in: Readiness waiting for Garmin, Today during the day's first update
// Only for content on its way. Work the rider asked for (forms) has the loading screen instead (BUSY_JS, live.ts).

import { AT_HEADER, PAGES_CACHE } from "./pagecache.js";

const bar = (w: string, h = 14, more = "") => `<span class="sk${more && " " + more}" style="width:${w};height:${h}px"></span>`;
const times = (n: number, f: (i: number) => string) => Array.from({ length: n }, (_, i) => f(i)).join("");

const title = bar("46%", 30, "sk-t");
const hero = (ring = true) => `<div class="sk-hero"><div>${bar("38%", 13)}${bar("78%", 30)}${bar("92%")}</div>${ring ? '<span class="sk sk-ring"></span>' : ""}</div>`;
const graph = '<span class="sk sk-graph"></span>';
const stats = `<div class="sk-stats">${times(4, () => `<div>${bar("44px", 20)}${bar("58px", 11)}</div>`)}</div>`;
const rows = (n: number) => times(n, (i) => `<div class="sk-row"><div>${bar(["42%", "56%", "36%", "50%"][i % 4])}${bar(["64%", "48%", "70%"][i % 3], 11)}</div>${bar("56px", 20)}</div>`);
const cards = (n: number) => times(n, () => `<div class="sk-card">${bar("44%", 18)}${bar("88%")}${bar("66%")}</div>`);
const chat = `<div class="sk-chat">${bar("62%", 58)}${bar("44%", 40, "me")}${bar("74%", 92)}${bar("36%", 40, "me")}${bar("66%", 58)}</div>`;

const SHAPES = {
  today: hero() + graph + stats + rows(3),
  plan: title + graph + rows(7),
  coach: title + chat,
  readiness: hero() + graph + stats + rows(5),
  charts: title + graph + stats + graph,
  library: title + bar("100%", 44) + cards(5),
  detail: hero(false) + graph + stats + rows(4),
  settings: title + rows(8),
  cards: title + cards(4),
};
type Shape = keyof typeof SHAPES;

// The shape of each page. A link to anything else (files, other sites, sign-out) loads the plain way.
const PATHS: [string, Shape][] = [
  ["^/?$", "today"],
  ["^/plan$", "plan"],
  ["^/coach$", "coach"],
  ["^/readiness$", "readiness"],
  ["^/(progress|profile|year(/\\d+)?)$", "charts"],
  ["^/workouts(/exercises)?$", "library"],
  ["^/(day/[\\d-]+|workouts/(session/|exercise/)?[a-z0-9-]+)$", "detail"],
  ["^/settings$", "settings"],
  ["^/(about-you|learn|suggest/setup|plan/(new|week|thisweek|strength|whatif))$", "cards"],
];

const hidden = (inner: string) => `<div class="skw" aria-hidden="true">${inner}</div>`;
/** What Readiness is missing until Garmin answers, under its title. */
export const garminSkeleton = hidden(graph + stats + rows(5));
/** Today's readiness ring, its line of text, the compact stats and the coach's note, until the first update is done. */
export const ringSkeleton = '<span class="sk sk-ring skw" aria-hidden="true"></span>';
export const leadSkeleton = hidden(bar("90%") + bar("56%"));
export const miniSkeleton = `<div class="rmini skw" aria-hidden="true">${times(6, () => `<a>${bar("70%", 10)}${bar("46%")}</a>`)}</div>`;
export const noteSkeleton = `<div class="cnote skw" aria-hidden="true"><i>C</i><div>${bar("94%")}${bar("86%")}${bar("52%")}</div></div>`;

/** On every page with the navigation: a tapped link shows the next page's shape first, then opens it. The order
 * matters: iPhones may stop drawing the old page once the next one is loading. A page with a kept copy opens at once,
 * so it gets none (looked up as the finger goes down, so the tap itself never waits for it). Runs after every other click listener, so a link a page handles itself is left alone. */
export const SKEL_JS = (base: string) => `(function(){var B='${base}',H=${JSON.stringify(SHAPES).replace(/</g, "\\u003c")},P=${JSON.stringify(PATHS)},main=document.querySelector('main'),to='',box,y=0,pre={};
if(!main||!window.Promise)return;
function shape(p){p=p.replace(/(.)\\/$/,'$1');for(var i=0;i<P.length;i++)if(new RegExp(P[i][0]).test(p))return P[i][1];}
function kept(u){var sw=navigator.serviceWorker;if(u.search||!sw||!sw.controller||!window.caches)return Promise.resolve(false);
return Promise.race([caches.open('${PAGES_CACHE}').then(function(c){return c.match(u.pathname);}).then(function(r){if(!r)return false;var at=+r.headers.get('${AT_HEADER}'),n=Date.now();return n-at<36e5&&new Date(at).toDateString()===new Date(n).toDateString();}),new Promise(function(ok){setTimeout(ok,150,false);})]).catch(function(){return false;});}
function undo(){to='';if(!box)return;box.remove();box=null;main.classList.remove('skel-on');scrollTo(0,y);}
function show(k){if(box)box.remove();else y=scrollY;document.querySelectorAll('[popover]').forEach(function(p){try{p.hidePopover();}catch(e){}});
box=document.createElement('div');box.className='skel-go';box.setAttribute('role','status');box.innerHTML='<span class="sr">Loading</span><div aria-hidden="true">'+H[k]+'</div>';main.classList.add('skel-on');main.prepend(box);scrollTo(0,0);}
document.addEventListener('pointerdown',function(e){var a=e.target.closest&&e.target.closest('a[href]');if(!a)return;var o=pre={h:a.href,p:kept(new URL(a.href,location.href))};o.p.then(function(ok){o.ok=ok;});},{passive:true});
document.addEventListener('click',function(e){var a=e.target.closest&&e.target.closest('a[href]');
if(!a||e.defaultPrevented||e.button||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey||a.target||a.hasAttribute('download'))return;
var u=new URL(a.href,location.href);if(u.origin!==location.origin||u.pathname===location.pathname||(u.pathname+'/').indexOf(B+'/')!==0)return;
var k=shape(u.pathname.slice(B.length)||'/');if(!k)return;var o=pre.h===a.href?pre:{};pre={};if(o.ok){undo();return;}e.preventDefault();to=u.href;var h=u.href;
if(o.ok===false)return open(false);(o.p||kept(u)).then(open);function open(ok){if(to!==h)return;var go=function(){if(!go)return;go=null;if(to===h)location.href=h;};if(ok)return go();
show(k);requestAnimationFrame(function(){setTimeout(function(){go&&go();},0);});setTimeout(function(){go&&go();},120);setTimeout(function(){if(to===h)undo();},25000);}});
addEventListener('pageshow',function(e){if(e.persisted)undo();});})();`;
