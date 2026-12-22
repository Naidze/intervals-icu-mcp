// Settings, Notifications: turn the coach's messages on for this device, pick which ones it sends, and try one.
// Whether this device is on is only known in the browser (PUSH_JS); the switches are the rider's, for all devices.

import type { Kind, PushRecord } from "./push.js";

const KINDS: [Kind, string, string][] = [
  ["change", "Changed workout", "Your night or a new activity changed today's workout."],
  ["best", "New best", "A ride with your best power in two months or more."],
  ["week", "Your week", "Sunday at 7 pm: how it went and what comes next."],
];

// The Settings row's value on a device that's on.
export const kindsOn = (rec: PushRecord) => {
  const n = KINDS.filter(([k]) => !(rec.off || []).includes(k)).length;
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
  const off = new Set(rec.off || []);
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
      <form method="post" action={`${base}/settings/push`} class="mt-[14px]">
        <div class="opts">
          {KINDS.map(([k, title, sub]) => (
            <label class="opt">
              <input type="checkbox" name={k} value="1" checked={!off.has(k)} onchange="this.form.requestSubmit()" />
              <span>
                <b>{title}</b>
                <small>{sub}</small>
              </span>
            </label>
          ))}
        </div>
        <noscript>
          <button type="submit" class="mt-3">Save</button>
        </noscript>
      </form>
      {url.searchParams.get("push") ? <p class="ok mx-0 mt-2.5 mb-0">Saved for all your devices.</p> : null}
      <div class="cardfoot" id="push-t" hidden>
        <span>See what a message looks like on this device.</span>
        <button class="ghost small" type="button" id="push-tb">Send</button>
      </div>
      <script dangerouslySetInnerHTML={{ __html: PUSH_JS }} />
    </div>
  );
}
