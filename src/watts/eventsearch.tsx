// "Find your event" on the goal page: a row that opens a search (events.ts) and fills in the event's name, date, sport
// and distance. Its fields have no names, so they aren't sent with the goal form.

import { firstEventDay, lastEventDay } from "./plan.js";
import type { Day } from "../types.js";

// ISO 3166 codes; the browser says their names in English.
const COUNTRIES = "AE AR AT AU BE BG BR CA CH CL CN CO CR CY CZ DE DK EE ES FI FR GB GR HK HR HU ID IE IL IN IS IT JP KR LT LU LV MA MT MX MY NL NO NZ PE PH PL PT RO RS SE SG SI SK TH TR TW UA US VN ZA".split(" ");
export const countries = () => {
  const names = new Intl.DisplayNames(["en"], { type: "region" });
  return COUNTRIES.map((c) => [c, names.of(c) || c]).sort((a, b) => a[1].localeCompare(b[1]));
};

// Results are written with textContent only: names and places come from outside.
// A press of Enter in a field searches instead of sending the goal form.
const FIND_JS = `(function(){var x=document.getElementById('evfind'),f=document.getElementById('goal'),$=function(i){return document.getElementById(i)},list=$('evlist'),say=$('evsay'),go=$('evgo'),n=0;
function el(t,s,c){var e=document.createElement(t);if(s)e.textContent=s;if(c)e.className=c;return e}
function sport(){return f.sport.value==='run'?'run':'ride'}
function match(){$('evsport').value=sport()}
function day(d){return new Date(d+'T12:00:00Z').toLocaleDateString('en-GB',{weekday:'short',day:'numeric',month:'short',year:'numeric',timeZone:'UTC'})}
function use(e){var s=f.querySelector('input[name=sport][value='+e.sport+']');s.checked=true;
$('en').value=e.name;
if(e.sport==='run'&&e.focus.length&&e.focus.indexOf(f.rfocus.value)<0)f.querySelector('input[name=rfocus][value="'+e.focus[e.focus.length-1]+'"]').checked=true;
s.dispatchEvent(new Event('change',{bubbles:true}));$('ed').value=e.date;$('ed').dispatchEvent(new Event('change',{bubbles:true}));
x.open=false;$('evpicked').textContent='Filled in: '+e.name+', '+day(e.date)+'. Check the '+(e.sport==='run'?'distance':'kind of event')+' below.';$('en').focus({preventScroll:true})}
function row(e){var li=el('li'),d=el('div'),b=el('button','Use','ghost small'),a=el('a',e.name);b.type='button';b.setAttribute('aria-label','Use '+e.name);a.href=e.url;a.target='_blank';a.rel='noopener noreferrer';
d.appendChild(a);d.appendChild(el('small',day(e.date)+(e.place?' · '+e.place:'')));if(e.distances.length)d.appendChild(el('small',e.distances.slice(0,6).join(' · ')));
b.addEventListener('click',function(){use(e)});li.appendChild(d);li.appendChild(b);return li}
function find(){var me=++n,q=new URLSearchParams();[['sport','evsport'],['name','evname'],['country','evcountry'],['city','evcity'],['from','evfrom'],['to','evto']].forEach(function(k){var v=$(k[1]).value.trim();if(v)q.set(k[0],v)});
go.disabled=true;list.replaceChildren();say.className='note';say.textContent='Searching…';
fetch(x.dataset.url+'?'+q,{credentials:'same-origin'}).then(function(r){return r.json()}).then(function(o){if(me!==n)return;if(o.error){say.className='note err';say.textContent=o.error;return}
o.events.forEach(function(e){list.appendChild(row(e))});say.textContent=!o.events.length?'No events found. Try fewer filters, or type your event in below.':o.more?'The first '+o.events.length+' events. Add a filter to see others.':o.events.length===1?'1 event':o.events.length+' events'}).catch(function(){if(me===n){say.className='note err';say.textContent="The search didn't work. Check your connection and try again."}}).then(function(){if(me===n)go.disabled=false})}
go.addEventListener('click',find);x.addEventListener('keydown',function(e){if(e.key==='Enter'&&/^(INPUT|SELECT)$/.test(e.target.tagName)){e.preventDefault();find()}});
x.addEventListener('change',function(e){e.stopPropagation()});x.addEventListener('toggle',function(){if(x.open)match()});f.addEventListener('change',function(e){if(e.target.name==='sport')match()});match()})();`;

export function EventSearch({ base, today, run, sources }: { base: string; today: Day; run: boolean; sources: { name: string; site: string }[] }) {
  const min = firstEventDay(today), max = lastEventDay(today);
  if (!sources.length) return null;
  return (
    <>
      <details class="evfind" id="evfind" data-url={`${base}/events`}>
        <summary>
          <span>
            <b>Find your event</b>
            <small>Search running and cycling events by name, place and date.</small>
          </span>
          <i class="btn ghost small">Search</i>
        </summary>
        <div class="evgrid">
          <div>
            <label for="evsport">Type</label>
            <select id="evsport">
              <option value="ride" selected={!run}>Cycling</option>
              <option value="run" selected={run}>Running</option>
            </select>
          </div>
          <div>
            <label for="evname">Event name</label>
            <input id="evname" maxlength={80} placeholder="Any" autocomplete="off" />
          </div>
          <div>
            <label for="evcountry">Country</label>
            <select id="evcountry">
              <option value="">Any</option>
              {countries().map(([c, name]) => (
                <option value={c}>{name}</option>
              ))}
            </select>
          </div>
          <div>
            <label for="evcity">City</label>
            <input id="evcity" maxlength={60} placeholder="Any" autocomplete="off" />
          </div>
          <div>
            <label for="evfrom">From</label>
            <input id="evfrom" type="date" value={min} min={min} max={max} />
          </div>
          <div>
            <label for="evto">To</label>
            <input id="evto" type="date" value={max} min={min} max={max} />
          </div>
        </div>
        <button type="button" id="evgo">
          Search events
        </button>
        <p class="note" id="evsay" role="status" />
        <ul class="evlist" id="evlist" />
        <p class="note">
          Events from{" "}
          {sources.map((s, i) => (
            <>
              {i ? ", " : ""}
              <a href={s.site} target="_blank" rel="noopener noreferrer">
                {s.name}
              </a>
            </>
          ))}
          . Check the date with the organiser.
        </p>
      </details>
      <p class="note" id="evpicked" role="status" />
      <script dangerouslySetInnerHTML={{ __html: FIND_JS }} />
    </>
  );
}
