// About you (/about-you): what the AI coach knows about the rider, drawn as a mind map. "You" in the middle,
// six branches round it (brain.ts BRANCHES), each with its facts as leaves: the ones the rider typed, the ones the
// coach remembered from chat (marked "coach") and the ones the plan says (marked "plan", not removable here).
// Below the map: a form to tell the coach something new. The lines between the nodes are drawn by MM_JS after
// layout, so the boxes are plain HTML that wraps on any screen: three columns on wide screens (branches either
// side of "You"), one column under "You" on phones, with the lines coming down a spine on the left.

import { trainPage } from "./layout.js";
import { BRANCHES, MAX_FACTS, addFact, loadBrain, planFacts, removeFact, saveBrain, type Brain } from "./brain.js";

const redirect = (to: string) => new Response(null, { status: 303, headers: { location: to } });

// Branch colours: the zone colours, so the map matches the rest of the app in light and dark mode.
const COLOR: Record<string, string> = { goals: "var(--z5)", training: "var(--z2)", health: "var(--z6)", life: "var(--z4)", likes: "var(--z3)", gear: "var(--z1)" };

const MM_JS = `(function(){var m=document.querySelector('.mm');if(!m)return;var svg=m.querySelector('svg.mm-lines'),c=m.querySelector('.mm-you');
function draw(){var r=m.getBoundingClientRect(),cr=c.getBoundingClientRect(),bs=m.querySelectorAll('.mm-br'),p='',stack=getComputedStyle(m).getPropertyValue('--mm-stack').trim()==='1';
svg.setAttribute('viewBox','0 0 '+r.width+' '+r.height);svg.setAttribute('width',r.width);svg.setAttribute('height',r.height);
var cx=cr.left-r.left+cr.width/2,cy=cr.top-r.top+cr.height/2;
bs.forEach(function(b){var br=b.getBoundingClientRect(),col=b.style.getPropertyValue('--c'),d;
var by=br.top-r.top+Math.min(28,br.height/2),bl=br.left-r.left,brr=br.right-r.left;
if(stack){var sx=12,sy=cr.bottom-r.top;d='M'+sx+' '+sy+' L'+sx+' '+(by-10)+' Q'+sx+' '+by+' '+(sx+10)+' '+by+' L'+bl+' '+by;}
else{var left=brr<cx,ex=left?brr:bl,sx2=left?cr.left-r.left:cr.right-r.left,mx=(sx2+ex)/2;d='M'+sx2+' '+cy+' C'+mx+' '+cy+' '+mx+' '+by+' '+ex+' '+by;}
p+='<path d="'+d+'" stroke="'+col+'"/>';});svg.innerHTML=p;}
draw();addEventListener('resize',draw);if(window.ResizeObserver)new ResizeObserver(draw).observe(m);})();`;

export async function aboutPage({ env, base, athlete }: any, plan: any, msg = "") {
  const brain = await loadBrain(env);
  return trainPage(base, "About you", <About base={base} brain={brain} plan={plan} athlete={athlete} msg={msg} />, { active: "/about-you" });
}

function About({ base, brain, plan, athlete, msg }: { base: string; brain: Brain; plan: any; athlete: any; msg: string }) {
  const fromPlan = planFacts(plan, athlete);
  const count = brain.facts.length + fromPlan.length;
  const left = BRANCHES.slice(0, 3), right = BRANCHES.slice(3);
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
      <div class="card mm">
        <svg class="mm-lines" aria-hidden="true"></svg>
        <div class="mm-col">
          {left.map((b) => (
            <Branch b={b} />
          ))}
        </div>
        <div class="mm-mid">
          <div class="mm-you">
            <b>You</b>
            <small>{count === 1 ? "1 thing known" : `${count} things known`}</small>
          </div>
        </div>
        <div class="mm-col">
          {right.map((b) => (
            <Branch b={b} />
          ))}
        </div>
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
      <script dangerouslySetInnerHTML={{ __html: MM_JS }} />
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
