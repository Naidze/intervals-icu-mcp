// Settings, Notifications: turn the coach's messages on for this device, pick which ones it sends, and try one.
// Whether this device is on is only known in the browser (PUSH_JS); the switches are the rider's, for all devices.

import { type Kind, type PushRecord, REMIND_AT, REMIND_HOURS, isOn } from "./push.js";

const GROUPS: [string, [Kind, string, string][]][] = [
  ["Your workouts", [
    ["change", "Changed workout", "Your night or a new activity changed today's workout."],
    ["tonight", "Workout reminder", "Today's workout, if it's still open."],
    ["done", "Workout done", "Your score and what stood out, minutes after upload."],
    ["big", "Big day tomorrow", "The evening before a long or hard workout: what to eat and pack."],
    ["missed", "Missed workout", "The next morning: where it still fits, or let it go."],
  ]],
  ["Your body", [
    ["ready", "Morning readiness", "Your score, the main reason and today's plan. Without a watch: a nudge to check in."],
    ["warn", "Take it easy", "Resting heart rate or HRV has been off for three days."],
    ["mob", "Mobility", "About 10 minutes on a rest day or after a hard workout, at most every third day."],
  ]],
  ["Goals and progress", [
    ["week", "Your week", "Sunday at 7 pm: how it went and what comes next."],
    ["best", "New best", "A ride with your best power in two months or more."],
    ["mile", "Milestones", "Every 100 hours in a year, 10 workouts in a row, highest fitness."],
    ["event", "Event countdown", "4 weeks, a week and a day before."],
    ["phase", "New training phase", "The day before it starts, and what changes."],
  ]],
];
const HOURS = Array.from({ length: REMIND_HOURS[1] - REMIND_HOURS[0] + 1 }, (_, i) => REMIND_HOURS[0] + i);
const KINDS = GROUPS.flatMap(([, list]) => list);

// The Settings row's value on a device that's on.
export const kindsOn = (rec: PushRecord) => {
  const n = KINDS.filter(([k]) => isOn(rec, k)).length;
  return n === KINDS.length ? "On" : n ? `${n} of ${KINDS.length} on` : "All off";
};

// s: the state shown: on, off, or why it can't be turned on here.
export const PUSH_JS = `(function(){
var c=document.getElementById("pushcard");if(!c)return;
var $=function(i){return document.getElementById(i)},B=c.dataset.base,known=JSON.parse(c.dataset.known),b=$("push-b"),t=$("push-t"),sub=null;
var ios=/iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==="MacIntel"&&navigator.maxTouchPoints>1);
var T={on:"On. The coach can reach you here.",off:"Off. Nothing is sent to this device.",
ios:"On iPhone and iPad this works from the home screen app: in Safari tap Share, then Add to Home Screen, and open Settings from there.",
no:"This browser can't show notifications.",
denied:"Blocked for Watts Next. Allow notifications in your "+(ios?"iPhone's":"phone's or browser's")+" settings, then come back."};
function show(s){$("push-s").textContent=T[s];b.hidden=s!=="on"&&s!=="off";b.disabled=false;b.textContent=s==="on"?"Turn off":"Turn on";b.className=s==="on"?"small ghost":"small";b.dataset.s=s;t.hidden=s!=="on";var v=c.closest("details");v=v&&v.querySelector("summary em");if(v)v.textContent=s==="on"?c.dataset.on:s==="denied"?"Blocked":"Off"}
function err(m){var e=$("push-e");e.textContent=m||"";e.hidden=!m}
function post(p,x){return fetch(B+"/push/"+p,{method:"POST",credentials:"same-origin",headers:{"content-type":"application/json"},body:JSON.stringify(x)}).then(function(r){return r.json()})}
function key(){var s=atob(c.dataset.key.replace(/-/g,"+").replace(/_/g,"/"));return Uint8Array.from(s,function(x){return x.charCodeAt(0)})}
var f=$("push-k"),m=$("push-m"),last=Promise.resolve(),n=0;
function save(){var x=new FormData(f),i=++n;x.set("js","1");m.className="note";m.textContent="Saving...";
last=last.then(function(){return fetch(f.action,{method:"POST",credentials:"same-origin",body:x})}).then(function(r){if(!r.ok)throw 0;return r.json()}).then(function(o){if(!o.ok)throw 0;c.dataset.on=o.on;if(b.dataset.s==="on")show("on");if(i===n){m.className="ok";m.textContent="Saved for all your devices."}}).catch(function(){if(i===n){m.className="err";m.textContent="That wasn't saved. Check your connection and try again."}})}
f.onchange=save;
$("push-all").onclick=function(){f.querySelectorAll("input[type=checkbox]").forEach(function(x){x.checked=true});save()};
if(!("serviceWorker"in navigator)||!("PushManager"in window)||!("Notification"in window))return show(ios?"ios":"no");
if(Notification.permission==="denied")return show("denied");
navigator.serviceWorker.getRegistration(B+"/").then(function(r){return r&&r.pushManager.getSubscription()}).then(function(s){sub=s;show(s&&known.indexOf(s.endpoint)>=0?"on":"off")}).catch(function(){show("off")});
async function on(){
if(await Notification.requestPermission()!=="granted")return show(Notification.permission==="denied"?"denied":"off");
var r=await navigator.serviceWorker.ready,old=await r.pushManager.getSubscription();if(old)await old.unsubscribe();
sub=await r.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key()});
if(!(await post("on",sub.toJSON())).ok)throw 0;show("on")}
async function off(){await post("off",{endpoint:sub.endpoint});await sub.unsubscribe();sub=null;show("off")}
b.onclick=function(){var was=b.dataset.s;err();b.disabled=true;b.textContent=was==="on"?"Turning off":"Turning on";
(was==="on"?off():on()).catch(function(){show(was);err("That didn't work. Check your connection and try again.")})};
$("push-tb").onclick=function(){var x=this;err();x.disabled=true;post("test",{endpoint:sub.endpoint}).then(function(o){if(o.ok){x.textContent="Sent";setTimeout(function(){x.textContent="Send"},4000);return}
if(o.gone)show("off");err(o.gone?"This device had stopped listening. Turn notifications on again.":"The message didn't get through. Try again in a minute.")}).catch(function(){err("That didn't work. Check your connection and try again.")}).then(function(){x.disabled=false})};
})()`;

export function PushCard({ base, rec, pub, url }: { base: string; rec: PushRecord; pub: string; url: URL }) {
  return (
    <div id="pushcard" data-on={kindsOn(rec)} data-base={base} data-key={pub} data-known={JSON.stringify(rec.subs.map((s) => s.endpoint))}>
      <div class="acct">
        <div class="grow">
          <b>This device</b>
          <span class="note block m-0" id="push-s">Checking...</span>
        </div>
        <button class="small" type="button" id="push-b" hidden>Turn on</button>
      </div>
      <p class="err mb-0" id="push-e" role="alert" hidden></p>
      <form method="post" action={`${base}/settings/push`} id="push-k">
        {GROUPS.map(([name, list]) => (
          <fieldset class="m-0 mt-5 p-0 border-0 min-w-0">
            <legend class="p-0 mb-2 font-semibold">{name}</legend>
            <div class="opts">
              {list.map(([k, title, sub]) => (
                <label class="opt">
                  <input type="checkbox" name={k} value="1" checked={isOn(rec, k)} />
                  <span class="grow">
                    <b>{title}</b>
                    <small>{sub}</small>
                  </span>
                  {k === "tonight" ? (
                    <select name="hour" aria-label="Time of the workout reminder" class="w-auto self-center">
                      {HOURS.map((h) => (
                        <option value={String(h)} selected={h === (rec.hour ?? REMIND_AT)}>{`${h}:00`}</option>
                      ))}
                    </select>
                  ) : null}
                </label>
              ))}
            </div>
          </fieldset>
        ))}
        <noscript>
          <button type="submit" class="mt-3">Save</button>
        </noscript>
      </form>
      <p class="ok mx-0 mt-2.5 mb-0" id="push-m" role="status">{url.searchParams.get("push") ? "Saved for all your devices." : ""}</p>
      <div class="cardfoot">
        <span>At most two reminders a day. A changed workout, a new best and Your week can come on top.</span>
        <button class="ghost small" type="button" id="push-all">Turn on all</button>
      </div>
      <div class="cardfoot" id="push-t" hidden>
        <span>See what a message looks like on this device.</span>
        <button class="ghost small" type="button" id="push-tb">Send</button>
      </div>
      <script dangerouslySetInnerHTML={{ __html: PUSH_JS }} />
    </div>
  );
}
