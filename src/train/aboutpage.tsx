// About you (/about-you): what the AI coach knows about the rider. On top a 3D knowledge graph (KG_JS): "You" in
// the middle, six branches round it (brain.ts BRANCHES) and every fact as a node on its branch: the ones the rider
// typed, the ones the coach remembered from chat and the ones the plan says (hollow dots). Below it the same facts
// as cards per branch, where they can be removed, and a form to tell the coach something new.

import { trainPage } from "./layout.js";
import { BRANCHES, MAX_FACTS, addFact, loadBrain, planFacts, removeFact, saveBrain, type Brain } from "./brain.js";

const redirect = (to: string) => new Response(null, { status: 303, headers: { location: to } });

// Branch colours: the zone colours, so the map matches the rest of the app in light and dark mode.
const COLOR: Record<string, string> = { goals: "var(--z5)", training: "var(--z2)", health: "var(--z6)", life: "var(--z4)", likes: "var(--z3)", gear: "var(--z1)" };

// The 3D knowledge graph: "You" in the middle, the branches round it on a sphere, each fact a small node further
// out on its branch's side. Drawn on a canvas with a plain perspective projection (no library): turns slowly on its
// own (not with reduced motion), drag to turn it, tap a node to read it. Data comes from the page (#kg-data).
const KG_JS = `(function(){var cv=document.getElementById('kg');if(!cv)return;var D=JSON.parse(document.getElementById('kg-data').textContent),info=document.getElementById('kg-info');
var ctx=cv.getContext('2d'),N=[],L=[],W=0,H=0,dpr=Math.min(2,window.devicePixelRatio||1),ry=0.6,rx=-0.25,auto=!matchMedia('(prefers-reduced-motion: reduce)').matches,drag=null,sel=null,hover=null,css=getComputedStyle(document.documentElement);
function col(v){return css.getPropertyValue(v).trim()||'#888';}
function h(s){var x=2166136261;for(var i=0;i<s.length;i++){x^=s.charCodeAt(i);x=Math.imul(x,16777619);}x^=x>>>16;x=Math.imul(x,2246822507);x^=x>>>13;x=Math.imul(x,3266489909);x^=x>>>16;return (x>>>0)/4294967296;}
var you={x:0,y:0,z:0,r:22,label:'You',kind:'you',c:col('--accent')};N.push(you);
var dirs=[[-.75,.55,.35],[-.85,-.1,-.5],[-.45,-.7,.55],[.75,.55,-.35],[.85,-.1,.5],[.45,-.7,-.55]];
D.branches.forEach(function(b,i){var d=dirs[i%6],l=Math.hypot(d[0],d[1],d[2]),R=1.05,n={x:d[0]/l*R,y:d[1]/l*R,z:d[2]/l*R,r:11,label:b.name,kind:'branch',c:col(b.color),b:b};N.push(n);L.push([you,n,n.c,2]);
b.facts.forEach(function(f,j){var a=h(f.text+j)*Math.PI*2,e=(h(f.text+'e')-.5)*1.4,ox=Math.cos(a)*Math.cos(e),oy=Math.sin(e),oz=Math.sin(a)*Math.cos(e),k=.45+h(f.text+'k')*.3;
var fx=n.x+(n.x*.3+ox*.7)*k,fy=n.y+(n.y*.3+oy*.7)*k,fz=n.z+(n.z*.3+oz*.7)*k,m={x:fx,y:fy,z:fz,r:f.plan?4.5:6,label:f.text,kind:'fact',plan:f.plan,by:f.by,c:n.c,branch:b.name};N.push(m);L.push([n,m,n.c,1]);});});
var P=[];for(var i=0;i<70;i++){var a1=h('a'+i)*6.283,a2=Math.acos(2*h('b'+i)-1),rr=.6+h('c'+i)*1.5;P.push({x:rr*Math.sin(a2)*Math.cos(a1),y:rr*Math.cos(a2),z:rr*Math.sin(a2)*Math.sin(a1)});}
var MR=Math.max.apply(null,N.map(function(n){return Math.hypot(n.x,n.y,n.z);}).concat([1.2]));
function size(){var r=cv.getBoundingClientRect();W=r.width;H=r.height;cv.width=W*dpr;cv.height=H*dpr;ctx.setTransform(dpr,0,0,dpr,0,0);}
function proj(n){var cy=Math.cos(ry),sy=Math.sin(ry),cx=Math.cos(rx),sx=Math.sin(rx);var x=n.x*cy+n.z*sy,z=-n.x*sy+n.z*cy,y=n.y*cx-z*sx;z=n.y*sx+z*cx;var s=Math.min(W,H)*.42/MR,f=4/(4+z*.6);n.px=W/2+x*s*f;n.py=H/2-y*s*f;n.pz=z;n.pf=f;}
function draw(){ctx.clearRect(0,0,W,H);N.forEach(proj);P.forEach(proj);var ink=col('--ink'),muted=col('--muted'),card=col('--card');ctx.fillStyle=muted;P.forEach(function(p){ctx.globalAlpha=Math.max(.05,.35-p.pz*.2);ctx.beginPath();ctx.arc(p.px,p.py,1.3*p.pf,0,7);ctx.fill();});
L.slice().sort(function(a,b){return (b[0].pz+b[1].pz)-(a[0].pz+a[1].pz);}).forEach(function(l){var d=(l[0].pz+l[1].pz)/2;ctx.globalAlpha=Math.max(.12,.55-d*.25);ctx.strokeStyle=l[2];ctx.lineWidth=l[3]*((l[0].pf+l[1].pf)/2);ctx.beginPath();ctx.moveTo(l[0].px,l[0].py);ctx.lineTo(l[1].px,l[1].py);ctx.stroke();});
N.slice().sort(function(a,b){return b.pz-a.pz;}).forEach(function(n){var a=Math.max(.35,Math.min(1,1-n.pz*.35)),r=n.r*n.pf;ctx.globalAlpha=a;
if(n.kind!=='fact'){var g=ctx.createRadialGradient(n.px,n.py,r*.5,n.px,n.py,r*2.6);g.addColorStop(0,n.c);g.addColorStop(1,'transparent');ctx.globalAlpha=a*.35;ctx.fillStyle=g;ctx.beginPath();ctx.arc(n.px,n.py,r*2.6,0,7);ctx.fill();ctx.globalAlpha=a;}
ctx.fillStyle=n.plan?card:n.c;ctx.strokeStyle=n.c;ctx.lineWidth=2;ctx.beginPath();ctx.arc(n.px,n.py,r,0,7);ctx.fill();if(n.plan)ctx.stroke();
if(n===sel||n===hover){ctx.strokeStyle=ink;ctx.lineWidth=2;ctx.beginPath();ctx.arc(n.px,n.py,r+4,0,7);ctx.stroke();}
var show=n.kind!=='fact'||n===sel||n===hover||false;if(show){var t=n.kind==='fact'&&n.label.length>34?n.label.slice(0,32)+'…':n.label;ctx.font=(n.kind==='you'?'700 15px':n.kind==='branch'?'650 13px':'12px')+' system-ui,-apple-system,sans-serif';ctx.textAlign='center';ctx.fillStyle=n.kind==='you'?col('--accent-ink'):n.kind==='branch'?ink:muted;ctx.fillText(t,n.px,n.kind==='you'?n.py+5:n.py-r-7);}});ctx.globalAlpha=1;}
function loop(){if(auto&&!drag&&!sel)ry+=.0035;draw();requestAnimationFrame(loop);}
function at(e){var r=cv.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top,best=null,bd=1e9;N.forEach(function(n){var d=Math.hypot(n.px-x,n.py-y);if(d<Math.max(14,n.r*n.pf+6)&&n.pz<bd){bd=n.pz;best=n;}});return best;}
function tell(n){sel=n;if(!n){info.hidden=true;return;}info.hidden=false;info.querySelector('b').textContent=n.kind==='fact'?n.label:n.kind==='branch'?n.label:'You';
info.querySelector('span').textContent=n.kind==='fact'?(n.branch+(n.plan?' · from your plan':n.by==='coach'?' · the coach remembered this from chat':' · you added this')):n.kind==='branch'?(n.b.facts.length?n.b.facts.length+(n.b.facts.length===1?' thing':' things')+' your coach knows':n.b.hint):D.count+' things your coach knows about you';}
cv.addEventListener('pointerdown',function(e){drag={x:e.clientX,y:e.clientY,ry:ry,rx:rx,moved:false};cv.setPointerCapture(e.pointerId);});
cv.addEventListener('pointermove',function(e){if(!drag){var n=at(e);hover=n;cv.style.cursor=n?'pointer':'grab';return;}var dx=e.clientX-drag.x,dy=e.clientY-drag.y;if(Math.abs(dx)+Math.abs(dy)>4)drag.moved=true;ry=drag.ry+dx*.008;rx=Math.max(-1.2,Math.min(1.2,drag.rx+dy*.006));});
cv.addEventListener('pointerup',function(e){if(drag&&!drag.moved)tell(at(e));drag=null;});cv.addEventListener('pointerleave',function(){hover=null;});
addEventListener('resize',size);size();if(window.KG_STILL){draw();}else loop();})();`;

export async function aboutPage({ env, base, athlete }: any, plan: any, msg = "") {
  const brain = await loadBrain(env);
  return trainPage(base, "About you", <About base={base} brain={brain} plan={plan} athlete={athlete} msg={msg} />, { active: "/about-you" });
}

function About({ base, brain, plan, athlete, msg }: { base: string; brain: Brain; plan: any; athlete: any; msg: string }) {
  const fromPlan = planFacts(plan, athlete);
  const count = brain.facts.length + fromPlan.length;
  const kgData = JSON.stringify({
    count,
    branches: BRANCHES.map((b) => ({
      name: b.name,
      hint: b.hint,
      color: COLOR[b.id].replace(/^var\((.*)\)$/, "$1"),
      facts: [...fromPlan.filter((f) => f.branch === b.id).map((f) => ({ text: f.text, plan: true })), ...brain.facts.filter((f) => f.branch === b.id).map((f) => ({ text: f.text, by: f.by }))],
    })),
  });
  const Branch = ({ b }: { b: (typeof BRANCHES)[number] }) => {
    const mine = brain.facts.filter((f) => f.branch === b.id);
    const auto = fromPlan.filter((f) => f.branch === b.id);
    return (
      <section class="mm-br" style={`--c:${COLOR[b.id]}`} aria-label={b.name}>
        <h2>
          <i aria-hidden="true"></i>
          {b.name}
        </h2>
        {mine.length || auto.length ? (
          <ul>
            {auto.map((f) => (
              <li class="auto">
                <span>{f.text}</span>
                <em>plan</em>
              </li>
            ))}
            {mine.map((f) => (
              <li>
                <span>{f.text}</span>
                {f.by === "coach" ? <em>coach</em> : null}
                <form method="post" action={`${base}/about-you`}>
                  <input type="hidden" name="del" value={f.id} />
                  <button type="submit" class="mm-x" aria-label={`Remove: ${f.text}`} title="Remove">
                    ×
                  </button>
                </form>
              </li>
            ))}
          </ul>
        ) : (
          <p class="mm-hint">{b.hint}</p>
        )}
      </section>
    );
  };
  return (
    <>
      <h1>About you</h1>
      <p class="sub">What your coach knows about you. It reads this before every chat answer, daily note and plan change. Tell it something here, or just mention it in the chat.</p>
      {msg ? <p class="err">{msg}</p> : null}
      <div class="card kg">
        <canvas id="kg" role="img" aria-label={`A 3D map of the ${count} things your coach knows about you`}></canvas>
        <p class="kg-tip">Drag to turn it, tap a dot to read it.</p>
        <div class="kg-info" id="kg-info" hidden>
          <b></b>
          <span></span>
        </div>
      </div>
      <script type="application/json" id="kg-data" dangerouslySetInnerHTML={{ __html: kgData.replace(/</g, "\\u003c") }} />
      <h2 class="kg-h">Everything your coach knows</h2>
      <div class="mm">
        {BRANCHES.map((b) => (
          <Branch b={b} />
        ))}
      </div>
      <form class="card mm-add" method="post" action={`${base}/about-you`}>
        <label for="fact">Tell your coach something</label>
        <input id="fact" name="fact" maxlength={160} required placeholder="e.g. My left knee hurts on long climbs" autocomplete="off" />
        <div class="cardfoot">
          <select name="branch" aria-label="Where it goes">
            <option value="">Branch: pick for me</option>
            {BRANCHES.map((b) => (
              <option value={b.id}>{b.name}</option>
            ))}
          </select>
          <button type="submit" class="ghost">
            Add
          </button>
        </div>
        <p class="note">Up to {MAX_FACTS} things. Facts marked "plan" come from your plan and Intervals.icu; change those in Plan or Settings.</p>
      </form>
      <script dangerouslySetInnerHTML={{ __html: KG_JS }} />
    </>
  );
}

// POST /about-you: add a fact (fact, branch) or remove one (del).
export async function aboutPost(ctx: any, form: any, plan: any) {
  const { env, base } = ctx;
  const brain = await loadBrain(env);
  const del = String(form.get("del") || "");
  if (del) {
    if (removeFact(brain, del)) await saveBrain(env, brain);
    return redirect(base + "/about-you");
  }
  const { error } = addFact(brain, String(form.get("branch") || ""), form.get("fact"), "you");
  if (error) return aboutPage(ctx, plan, error);
  await saveBrain(env, brain);
  return redirect(base + "/about-you");
}
