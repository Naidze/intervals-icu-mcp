// "Your 2026": the year as story-size cards (1080×1920) to swipe through, share or save.
//
// One request to Intervals.icu for the year's activities (only the fields needed), nothing saved. yearStats works the
// numbers out here; the page draws the cards on canvases, so the picture shared is exactly the one on screen.
// Past years (/year) lists every finished year with enough training in it, from one request too.

import { intervals } from "../intervals/api.js";
import { addDays } from "../util.js";
import { isCommute, isRun } from "./adapt.js";
import { ActRow, trainPage } from "./layout.js";

const FIELDS = "id,type,name,start_date_local,moving_time,distance,total_elevation_gain,icu_training_load,icu_ftp,icu_ctl,commute";
const isRide = (a: any) => /Ride$|^Cyclocross$|^Velomobile$/.test(a.type || "");
const mondayOf = (d: string) => addDays(d, -((new Date(d + "T12:00:00Z").getUTCDay() + 6) % 7));
const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** The year on offer: this one in December, last one through January, else null. */
export const recapYear = (today: string): number | null => {
  const y = Number(today.slice(0, 4)), m = Number(today.slice(5, 7));
  return m === 12 ? y : m === 1 ? y - 1 : null;
};

/** Fewer sessions than this and there's nothing to look back on. */
const MIN_SESSIONS = 5;

export interface YearStats {
  year: number;
  /** The year isn't over yet. */
  soFar: boolean;
  sessions: number;
  hours: number;
  km: number;
  climb: number;
  rides: number;
  runs: number;
  rideKm: number;
  runKm: number;
  activeDays: number;
  /** Weeks in a row with at least one session. */
  streak: number;
  commutes: number;
  sports: [string, number][];
  /** Hours per week (Monday), split in rides, runs and the rest. */
  weeks: { start: string; ride: number; run: number; other: number }[];
  /** Hours on each day of the year, from 1 January. */
  days: number[];
  topDay: string;
  topMonth: { name: string; hours: number } | null;
  bigWeek: { start: string; hours: number } | null;
  longRide: { date: string; km: number; time: number; name: string } | null;
  longRun: { date: string; km: number; time: number; name: string } | null;
  bigClimb: { date: string; m: number; name: string } | null;
  ftp: { first: number; best: number; bestDate: string; last: number } | null;
  /** Fitness (CTL) at the end of each week that had a session. */
  fit: { start: string; ctl: number }[];
}

const SPORT_NAMES: [RegExp, string][] = [
  [/Ride$|^Cyclocross$|^Velomobile$/, "Cycling"],
  [/Run$/, "Running"],
  [/^WeightTraining$|^Workout$|^Crossfit$|^HighIntensityIntervalTraining$/, "Strength"],
  [/Swim$/, "Swimming"],
  [/^Walk$/, "Walking"],
  [/^Hike$/, "Hiking"],
  [/Ski$/, "Skiing"],
  [/Row(ing)?$/, "Rowing"],
];
const sportName = (t: string) => SPORT_NAMES.find(([re]) => re.test(t))?.[1] || String(t || "Other").replace(/([a-z])([A-Z])/g, (_, a, b) => `${a} ${b.toLowerCase()}`);

export function yearStats(list: any, year: number, today: string): YearStats | null {
  const from = `${year}-01-01`, end = `${year}-12-31`, to = today < end ? today : end;
  const acts = (Array.isArray(list) ? list : [])
    .map((a: any) => ({ ...a, day: String(a?.start_date_local || "").slice(0, 10), h: (Number(a?.moving_time) || 0) / 3600, dist: (Number(a?.distance) || 0) / 1000 }))
    .filter((a) => a.day >= from && a.day <= to && a.h > 0)
    .sort((a, b) => String(a.start_date_local).localeCompare(String(b.start_date_local)));
  if (acts.length < MIN_SESSIONS) return null;
  const sum = (l: any[], k: (a: any) => number) => l.reduce((t, a) => t + (k(a) || 0), 0);
  const max = (l: any[], k: (a: any) => number) => l.reduce((m: any, a) => ((k(a) || 0) > (m ? k(m) : 0) ? a : m), null);
  const rides = acts.filter(isRide), runs = acts.filter(isRun);

  const weeks: YearStats["weeks"] = [];
  for (let d = mondayOf(from); d <= to; d = addDays(d, 7)) weeks.push({ start: d, ride: 0, run: 0, other: 0 });
  const at = new Map(weeks.map((w) => [w.start, w]));
  const n = Math.round((Date.parse(end) - Date.parse(from)) / 864e5) + 1;
  const days = new Array(n).fill(0), byDow = new Array(7).fill(0), byMonth = new Array(12).fill(0);
  const sports = new Map<string, number>();
  const fit = new Map<string, number>();
  for (const a of acts) {
    const w = at.get(mondayOf(a.day))!;
    w[isRide(a) ? "ride" : isRun(a) ? "run" : "other"] += a.h;
    days[Math.round((Date.parse(a.day) - Date.parse(from)) / 864e5)] += a.h;
    byDow[(new Date(a.day + "T12:00:00Z").getUTCDay() + 6) % 7] += a.h;
    byMonth[Number(a.day.slice(5, 7)) - 1] += a.h;
    sports.set(sportName(a.type), (sports.get(sportName(a.type)) || 0) + a.h);
    if (Number.isFinite(a.icu_ctl)) fit.set(w.start, Math.round(a.icu_ctl * 10) / 10);
  }
  const hoursOf = (w: YearStats["weeks"][number]) => w.ride + w.run + w.other;
  let streak = 0, run = 0;
  for (const w of weeks) streak = Math.max(streak, (run = hoursOf(w) > 0 ? run + 1 : 0));
  const big = weeks.reduce((m, w) => (hoursOf(w) > hoursOf(m) ? w : m));
  const top = (l: number[]) => l.indexOf(Math.max(...l));
  const lr = max(rides, (a) => a.dist), ln = max(runs, (a) => a.dist), cl = max(rides, (a) => a.total_elevation_gain);
  const ftps = rides.filter((a) => a.icu_ftp > 0);
  const best = max(ftps, (a) => a.icu_ftp);
  const long = (a: any) => (a ? { date: a.day, km: a.dist, time: Math.round(a.h * 3600), name: String(a.name || "") } : null);
  return {
    year, soFar: today < end,
    sessions: acts.length, hours: sum(acts, (a) => a.h),
    // Distance on foot and by bike only: a golf round or kayak trip would muddle it.
    km: sum([...rides, ...runs], (a) => a.dist), climb: sum([...rides, ...runs], (a) => Number(a.total_elevation_gain)),
    rides: rides.length, runs: runs.length, rideKm: sum(rides, (a) => a.dist), runKm: sum(runs, (a) => a.dist),
    activeDays: days.filter((h) => h > 0).length, streak, commutes: rides.filter(isCommute).length,
    sports: [...sports].sort((a, b) => b[1] - a[1]),
    weeks, days, topDay: DAYS[top(byDow)], topMonth: { name: MONTHS[top(byMonth)], hours: Math.max(...byMonth) },
    bigWeek: { start: big.start, hours: hoursOf(big) },
    longRide: long(lr), longRun: long(ln), bigClimb: cl ? { date: cl.day, m: Math.round(cl.total_elevation_gain), name: String(cl.name || "") } : null,
    ftp: best ? { first: ftps[0].icu_ftp, best: best.icu_ftp, bestDate: best.day, last: ftps[ftps.length - 1].icu_ftp } : null,
    fit: [...fit].map(([start, ctl]) => ({ start, ctl })),
  };
}

// ---- the cards ----

const num = (v: number) => Math.round(v).toLocaleString("en-GB");
const dm = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" });
const hm = (s: number) => {
  const m = Math.round(s / 60);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}`;
};
const times = (v: number) => (v >= 10 ? String(Math.round(v)) : v.toFixed(1).replace(/\.0$/, ""));

/** What one card shows. big counts up from 0 when the card comes into view; unit follows it. */
export interface YearCard {
  look: "night" | "blue" | "yellow" | "green" | "orange";
  kicker: string;
  big: number | null;
  unit: string;
  head: string;
  rows: [string, string][];
  art: "weeks" | "road" | "days" | "fit" | "none";
  /** weeks: [ride, run, other] hours; days: hours; fit: values; road: height profile (0-1). */
  data: any[];
  /** Weekday of 1 January (0 = Monday), for the days art. */
  first?: number;
  legend?: string[];
}

export function yearCards(y: YearStats): YearCard[] {
  const so = y.soFar ? " so far" : "";
  const out: YearCard[] = [];
  const anyRun = y.weeks.some((w) => w.run), anyOther = y.weeks.some((w) => w.other);
  out.push({
    look: "night", kicker: `Your ${y.year}${so}`, big: Math.round(y.hours), unit: "hours", head: `of training, in ${num(y.sessions)} sessions. Each bar is one of your weeks.`,
    rows: y.sports.slice(0, 3).map(([n, h]) => [n, `${num(h)} h`]),
    art: "weeks", data: y.weeks.map((w) => [w.ride, w.run, w.other].map((v) => Math.round(v * 10) / 10)), legend: ["Rides", ...(anyRun ? ["Runs"] : []), ...(anyOther ? ["Everything else"] : [])],
  });
  if (y.km >= 50) {
    // The Tour de France is about 3,400 km, Paris-Roubaix about 260 km.
    const tours = y.km / 3400;
    const like = tours >= 1 ? `The length of ${times(tours)} ${times(tours) === "1" ? "Tour" : "Tours"} de France.` : `Like riding Paris-Roubaix ${times(y.km / 260)} times.`;
    out.push({
      look: "blue", kicker: "The distance", big: Math.round(y.km), unit: "km", head: like,
      rows: [
        ...(y.rides ? [[`${num(y.rides)} ${y.rides === 1 ? "ride" : "rides"}`, `${num(y.rideKm)} km`] as [string, string]] : []),
        ...(y.runs ? [[`${num(y.runs)} ${y.runs === 1 ? "run" : "runs"}`, `${num(y.runKm)} km`] as [string, string]] : []),
        ...(y.climb >= 500 ? [["Climbed", `${num(y.climb)} m`] as [string, string], ...(y.climb >= 8849 ? [["Mount Everest", `${times(y.climb / 8849)} times`] as [string, string]] : [])] : []),
      ],
      art: "road", data: y.weeks.map((w) => Math.round((w.ride + w.run) * 10) / 10),
    });
  }
  const bigs: [string, string][] = [];
  if (y.longRide && y.longRide.km >= 5) bigs.push([`Longest ride, ${dm(y.longRide.date)}`, `${num(y.longRide.km)} km in ${hm(y.longRide.time)}`]);
  if (y.longRun && y.longRun.km >= 2) bigs.push([`Longest run, ${dm(y.longRun.date)}`, `${y.longRun.km.toFixed(1)} km in ${hm(y.longRun.time)}`]);
  if (y.bigClimb && y.bigClimb.m >= 200) bigs.push([`Most climbing, ${dm(y.bigClimb.date)}`, `${num(y.bigClimb.m)} m`]);
  if (y.topMonth) bigs.push(["Biggest month", `${y.topMonth.name}, ${num(y.topMonth.hours)} h`]);
  if (y.bigWeek) out.push({ look: "yellow", kicker: "Your biggest days", big: Math.round(y.bigWeek.hours * 10) / 10, unit: "hours", head: `in your biggest week, starting ${dm(y.bigWeek.start)}.`, rows: bigs, art: "none", data: [] });
  out.push({
    look: "green", kicker: "You showed up", big: y.activeDays, unit: "days", head: `with training in them. ${y.topDay} was your day.`,
    rows: [["Weeks in a row", String(y.streak)], ...(y.commutes >= 5 ? [["Rides to work", num(y.commutes)] as [string, string]] : []), ...(y.sports.length > 2 ? [["Different sports", String(y.sports.length)] as [string, string]] : [])],
    art: "days", data: y.days.map((h) => Math.round(h * 10) / 10), first: (new Date(`${y.year}-01-01T12:00:00Z`).getUTCDay() + 6) % 7,
  });
  if (y.fit.length >= 8) {
    const peak = y.fit.reduce((m, f) => (f.ctl > m.ctl ? f : m));
    out.push({
      look: "orange", kicker: "Your best shape", big: Math.round(peak.ctl), unit: "fitness", head: `Your peak, in the week of ${dm(peak.start)}.`,
      rows: y.ftp ? [["Highest FTP", `${num(y.ftp.best)} W`], ...(y.ftp.last > y.ftp.first ? [["Gained since the start", `+${num(y.ftp.last - y.ftp.first)} W`] as [string, string]] : [])] : [],
      art: "fit", data: y.fit.map((f) => f.ctl),
    });
  }
  return out;
}
const say = (c: YearCard) => `${c.kicker}: ${c.big == null ? "" : `${num(c.big)} ${c.unit} `}${c.head} ${c.rows.map(([k, v]) => `${k}: ${v}.`).join(" ")}`;

export async function yearPage({ base, owner }: any, year: number, today: string) {
  const list = owner ? await intervals(owner.cred, `/athlete/0/activities?oldest=${year}-01-01&newest=${today < `${year}-12-31` ? today : `${year}-12-31`}&fields=${FIELDS}`).catch(() => null) : null;
  const stats = yearStats(list, year, today);
  // The year on offer has its own row on Progress; the others are opened from Past years.
  const back =
    year === recapYear(today) ? (
      <a class="back" href={`${base}/progress`}>
        ← Progress
      </a>
    ) : (
      <a class="back" href={`${base}/year`}>
        ← Past years
      </a>
    );
  if (!stats) {
    return trainPage(
      base,
      `Your ${year}`,
      <>
        {back}
        <h1>Your {year}</h1>
        <div class="card">
          <p class="note m-0">{list ? `There isn't enough training in Intervals.icu for ${year} to look back on yet.` : "Intervals.icu couldn't be reached. Try again in a minute."}</p>
        </div>
      </>,
      { active: "/progress" }
    );
  }
  const cards = yearCards(stats);
  const json = JSON.stringify({ year, cards }).replace(/</g, "\\u003c");
  return trainPage(
    base,
    `Your ${year}`,
    <>
      {back}
      <h1>Your {year}</h1>
      <div class="yr" id="yr" tabindex={0} role="group" aria-label={`Your ${year}, ${cards.length} cards to swipe through`}>
        {cards.map((c) => (
          <canvas width="540" height="960" role="img" aria-label={say(c)}></canvas>
        ))}
      </div>
      <div class="yrnav">
        <button type="button" class="ghost small" id="yrprev" aria-label="Previous card">‹</button>
        <span id="yrdots" aria-hidden="true">
          {cards.map((_, i) => (
            <i class={i ? "" : "on"}></i>
          ))}
        </span>
        <button type="button" class="ghost small" id="yrnext" aria-label="Next card">›</button>
      </div>
      <div class="card rowcard">
        <div class="cardfoot">
          <span id="yrmsg" role="status" aria-live="polite">Share the card you're on. It's the size of a story.</span>
          <button type="button" class="ghost small" id="yrsave">Save</button>
          <button type="button" class="ghost small" id="yrshare" hidden>Share</button>
        </div>
      </div>
      <script type="application/json" id="yr-data" dangerouslySetInnerHTML={{ __html: json }} />
      <script dangerouslySetInnerHTML={{ __html: YEAR_JS }} />
    </>,
    { active: "/progress" }
  );
}

// ---- past years ----

export interface PastYear {
  year: number;
  sessions: number;
  hours: number;
  km: number;
}
/** The finished years with enough training to have cards, newest first. Counts the same sessions as yearStats. */
export function pastYears(list: any, today: string): PastYear[] {
  const now = Number(today.slice(0, 4)), years = new Map<number, PastYear>();
  for (const a of Array.isArray(list) ? list : []) {
    const year = Number(String(a?.start_date_local || "").slice(0, 4)), h = (Number(a?.moving_time) || 0) / 3600;
    if (!(year >= 2000 && year < now) || h <= 0) continue;
    const y = years.get(year) || { year, sessions: 0, hours: 0, km: 0 };
    y.sessions++;
    y.hours += h;
    if (isRide(a) || isRun(a)) y.km += (Number(a.distance) || 0) / 1000;
    years.set(year, y);
  }
  return [...years.values()].filter((y) => y.sessions >= MIN_SESSIONS).sort((a, b) => b.year - a.year);
}

export async function pastYearsPage({ base, owner }: any, today: string) {
  const list = owner ? await intervals(owner.cred, `/athlete/0/activities?oldest=2000-01-01&newest=${Number(today.slice(0, 4)) - 1}-12-31&fields=type,start_date_local,moving_time,distance`).catch(() => null) : null;
  const years = pastYears(list, today);
  return trainPage(
    base,
    "Past years",
    <div class="tday">
      <a class="back" href={`${base}/progress`}>
        ← Progress
      </a>
      <h1>Past years</h1>
      {years.length ? (
        years.map((y) => (
          <ActRow title={String(y.year)} sub={[`${num(y.hours)} h`, ...(y.km >= 1 ? [`${num(y.km)} km`] : []), `${num(y.sessions)} sessions`].join(" · ")} button="Open" label={`Open your ${y.year}`} href={`${base}/year/${y.year}`} />
        ))
      ) : (
        <p class="note">{list ? "No past years yet. Each year shows up here once it's over, if Intervals.icu has training from it." : "Intervals.icu couldn't be reached. Try again in a minute."}</p>
      )}
    </div>,
    { active: "/progress" }
  );
}

/** The rows on Progress: the year on offer in December and January, and the past years all year round. */
export const YearRow = ({ base, today }: { base: string; today: string }) => {
  const y = recapYear(today);
  return (
    <>
      {y ? <ActRow title={`Your ${y}`} sub="Hours, distance and best days, as cards to share." button="Open" label={`Open your ${y}`} href={`${base}/year/${y}`} /> : null}
      <ActRow title="Past years" sub="Look back on any earlier year." button="Open" label="Open past years" href={`${base}/year`} />
    </>
  );
};

// Draws a card in units of 1080×1920; t (0-1) is how far its opening animation is.
export const YEAR_JS = `(function(){
var D=JSON.parse(document.getElementById('yr-data').textContent),box=document.getElementById('yr'),cvs=[].slice.call(box.querySelectorAll('canvas'));
var FONT='system-ui,-apple-system,"Segoe UI",Roboto,sans-serif';
var LOOK={night:{bg:'#1d2122',ink:'#f2f4f3',mute:'#9aa19f',line:'#363c3c',a:'#5b8ff0',b:'#4cb977',c:'#e9c03f'},
blue:{bg:'#2f62c4',ink:'#fff',mute:'#d3e0fb',line:'rgba(255,255,255,.28)',a:'#fff',b:'#1c4597'},
yellow:{bg:'#e9c03f',ink:'#17191a',mute:'#4d4213',line:'rgba(23,25,26,.22)',a:'#17191a',b:'#17191a'},
green:{bg:'#12402c',ink:'#eef8f2',mute:'#a5cdb8',line:'rgba(255,255,255,.18)',a:'#5fe0a2',b:'#1e5a40'},
orange:{bg:'#c9501f',ink:'#fff',mute:'#ffdccb',line:'rgba(255,255,255,.3)',a:'#fff',b:'#a53d13'}};
var still=window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches;
function f(c,w,s){c.font=w+' '+s+'px '+FONT;}
function wrap(c,t,max){var w=t.split(' '),o=[],l='';w.forEach(function(x){var s=l?l+' '+x:x;if(l&&c.measureText(s).width>max){o.push(l);l=x;}else l=s;});o.push(l);return o;}
function rr(c,x,y,w,h,r){r=Math.max(0,Math.min(r,w/2,h/2));c.beginPath();c.moveTo(x+r,y);c.arcTo(x+w,y,x+w,y+h,r);c.arcTo(x+w,y+h,x,y+h,r);c.arcTo(x,y+h,x,y,r);c.arcTo(x,y,x+w,y,r);c.closePath();}
var ART={
weeks:function(c,K,L,x,y,w,h,t){var n=K.data.length,m=Math.max.apply(null,K.data.map(function(v){return v[0]+v[1]+v[2];}))||1,b=w/n;
K.data.forEach(function(v,i){var k=Math.max(0,Math.min(1,t*1.8-i/n*0.8)),yy=y+h;[L.a,L.b,L.c].forEach(function(col,j){var q=v[j]/m*h*k;if(q<=0)return;c.fillStyle=col;c.fillRect(x+i*b+b*0.12,yy-q,b*0.76,q);yy-=q;});if(!(v[0]+v[1]+v[2])){c.fillStyle=L.line;c.fillRect(x+i*b+b*0.12,y+h-4,b*0.76,4);}});},
road:function(c,K,L,x,y,w,h,t){var d=K.data,n=d.length,s=d.map(function(_,i){var a=d.slice(Math.max(0,i-1),i+2);return a.reduce(function(p,q){return p+q;},0)/a.length;}),m=Math.max.apply(null,s)||1;
c.save();c.beginPath();c.rect(0,y-40,1080*t,h+900);c.clip();c.beginPath();c.moveTo(0,1920);s.forEach(function(v,i){var px=i/(n-1)*1080,py=y+h-v/m*h;if(!i){c.lineTo(px,py);return;}var qx=(i-1)/(n-1)*1080,qy=y+h-s[i-1]/m*h,mx=(px+qx)/2;c.bezierCurveTo(mx,qy,mx,py,px,py);});c.lineTo(1080,1920);c.closePath();c.fillStyle=L.b;c.fill();c.restore();},
days:function(c,K,L,x,y,w,h,t){var d=K.data,cols=Math.ceil((d.length+K.first)/7),g=w/cols,rows=7,s=Math.min(g,h/rows),m=2.5;
d.forEach(function(v,i){var k=i+K.first,cx=x+Math.floor(k/7)*g+g/2,cy=y+(k%7)*s*1.9+s;var on=i/d.length<=t;c.fillStyle=v>0&&on?L.a:L.b;c.globalAlpha=v>0&&on?0.45+0.55*Math.min(1,v/m):1;rr(c,cx-s*0.4,cy-s*0.8,s*0.8,s*1.6,s*0.3);c.fill();});c.globalAlpha=1;},
fit:function(c,K,L,x,y,w,h,t){var d=K.data,n=d.length,lo=Math.min.apply(null,d)*0.8,hi=Math.max.apply(null,d),top=d.indexOf(hi);function X(i){return x+i/(n-1)*w;}function Y(v){return y+h-(v-lo)/(hi-lo||1)*h;}
c.save();c.beginPath();c.rect(0,y-60,x+w*t+30,h+120);c.clip();c.beginPath();d.forEach(function(v,i){i?c.lineTo(X(i),Y(v)):c.moveTo(X(i),Y(v));});c.strokeStyle=L.a;c.lineWidth=9;c.lineJoin='round';c.lineCap='round';c.stroke();
c.lineTo(X(n-1),y+h);c.lineTo(X(0),y+h);c.closePath();c.fillStyle=L.b;c.globalAlpha=.55;c.fill();c.globalAlpha=1;c.beginPath();c.arc(X(top),Y(hi),20,0,7);c.fillStyle=L.a;c.fill();c.lineWidth=8;c.strokeStyle=L.bg;c.stroke();c.restore();},
none:function(){}};
function draw(cv,K,t){var c=cv.getContext('2d'),L=LOOK[K.look],P=90,W=900;t=still?1:t;var e=1-Math.pow(1-t,3);
c.setTransform(cv.width/1080,0,0,cv.height/1920,0,0);c.fillStyle=L.bg;c.fillRect(0,0,1080,1920);c.textBaseline='alphabetic';c.textAlign='left';
if(K.art==='road')ART.road(c,K,L,P,1330,W,330,e);
c.fillStyle=L.ink;f(c,700,44);c.fillText(K.kicker,P,250);
var dec=K.big%1?1:0,txt=(K.big*e).toLocaleString('en-GB',{minimumFractionDigits:dec,maximumFractionDigits:dec}),full=K.big.toLocaleString('en-GB',{minimumFractionDigits:dec,maximumFractionDigits:dec});
var s=330;f(c,800,s);while(c.measureText(full).width>W&&s>120){s-=10;f(c,800,s);}
if('letterSpacing' in c)c.letterSpacing=(-s*0.03)+'px';c.fillText(txt,P-s*0.04,300+s*0.86);if('letterSpacing' in c)c.letterSpacing='0px';
var y=300+s*0.86+100;f(c,800,84);c.fillText(K.unit,P,y);y+=78;f(c,500,46);c.fillStyle=L.mute;wrap(c,K.head,W).forEach(function(l){c.fillText(l,P,y);y+=62;});
var rowH=112,rows=K.rows.length,foot=1690;
if(K.art==='none'){y+=70;K.rows.forEach(function(r){c.fillStyle=L.line;c.fillRect(P,y,W,3);c.fillStyle=L.mute;f(c,500,40);c.fillText(r[0],P,y+68);c.fillStyle=L.ink;f(c,750,60);c.fillText(r[1],P,y+142);y+=190;});}
else{var ry=K.art==='road'?y+30:foot-60-rows*rowH;K.rows.forEach(function(r,i){var q=ry+i*rowH;c.fillStyle=L.line;c.fillRect(P,q,W,3);c.fillStyle=L.mute;f(c,500,42);c.fillText(r[0],P,q+72);c.fillStyle=L.ink;f(c,750,48);c.textAlign='right';c.fillText(r[1],P+W,q+72);c.textAlign='left';});
if(K.art!=='road'){var lg=K.legend&&K.legend.length>1?80:0,ay=y+10,ah=ry-70-ay-lg;if(K.art==='days')ah=Math.min(ah,330);ART[K.art](c,K,L,P,K.art==='days'?ay+Math.max(0,(ry-70-ay-7*Math.min(W/54,ah/7)*1.9)/2):ay,W,ah,e);
if(lg){var lx=P,cols={Rides:L.a,Runs:L.b,'Everything else':L.c};f(c,500,36);K.legend.forEach(function(n){c.fillStyle=cols[n];rr(c,lx,ry-92,28,28,8);c.fill();c.fillStyle=L.mute;c.fillText(n,lx+42,ry-66);lx+=42+c.measureText(n).width+48;});}}}
var g=c.createLinearGradient(P,1745,P+56,1801);g.addColorStop(0,'#5b8ff0');g.addColorStop(.55,'#4cb977');g.addColorStop(1,'#f39447');c.fillStyle=K.look==='night'?g:L.ink;rr(c,P,1745,56,56,15);c.fill();
c.fillStyle=L.ink;f(c,700,42);c.fillText('Watts Next',P+76,1788);c.textAlign='right';c.fillStyle=L.mute;c.fillText(String(D.year),P+W,1788);c.textAlign='left';}
var seen=[];
function play(i){if(seen[i])return;seen[i]=1;if(still){draw(cvs[i],D.cards[i],1);return;}var t0=null;requestAnimationFrame(function go(t){if(t0==null)t0=t;var k=Math.min(1,(t-t0)/1100);draw(cvs[i],D.cards[i],k);if(k<1)requestAnimationFrame(go);});}
function at(){var m=box.scrollLeft+box.clientWidth/2,b=0,bd=1e9;cvs.forEach(function(c,i){var d=Math.abs(c.offsetLeft-box.offsetLeft+c.offsetWidth/2-m);if(d<bd){bd=d;b=i;}});return b;}
var dots=[].slice.call(document.querySelectorAll('#yrdots i')),prev=document.getElementById('yrprev'),next=document.getElementById('yrnext'),cur=0;
function sync(){cur=at();dots.forEach(function(d,i){d.className=i===cur?'on':'';});prev.disabled=cur===0;next.disabled=cur===cvs.length-1;play(cur);}
function to(i){i=Math.max(0,Math.min(cvs.length-1,i));var c=cvs[i];box.scrollTo({left:c.offsetLeft-box.offsetLeft-(box.clientWidth-c.offsetWidth)/2,behavior:still?'auto':'smooth'});}
box.addEventListener('scroll',function(){requestAnimationFrame(sync);},{passive:true});
box.addEventListener('keydown',function(e){if(e.key==='ArrowRight'){e.preventDefault();to(cur+1);}if(e.key==='ArrowLeft'){e.preventDefault();to(cur-1);}});
prev.addEventListener('click',function(){to(cur-1);});next.addEventListener('click',function(){to(cur+1);});
cvs.forEach(function(c,i){draw(c,D.cards[i],still?1:0);});sync();
var msg=document.getElementById('yrmsg'),share=document.getElementById('yrshare'),save=document.getElementById('yrsave');
function file(){return new Promise(function(ok){var c=document.createElement('canvas');c.width=1080;c.height=1920;draw(c,D.cards[cur],1);c.toBlob(ok,'image/png');});}
var name=function(){return 'watts-next-'+D.year+'-'+(cur+1)+'.png';};
share.hidden=!(navigator.canShare&&navigator.canShare({files:[new File([''],'x.png',{type:'image/png'})]}));
share.addEventListener('click',function(){file().then(function(b){return navigator.share({files:[new File([b],name(),{type:'image/png'})]});}).catch(function(e){if(e&&e.name!=='AbortError')msg.textContent="Sharing didn't work here. Use Save, then post it from your photos.";});});
save.addEventListener('click',function(){file().then(function(b){var a=document.createElement('a');a.href=URL.createObjectURL(b);a.download=name();document.body.appendChild(a);a.click();setTimeout(function(){URL.revokeObjectURL(a.href);a.remove();},1000);});});
})();`;
