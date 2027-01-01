import assert from "node:assert/strict";
import { garminReadiness } from "./src/watts/garminready.js";
import { loadScore, readinessV2 } from "./src/watts/readiness-v2.js";
import { recoveryDemand } from "./src/watts/recovery.js";

// Synthetic borderline Go case with several recovery warnings.
const date = "2026-04-04";
const d = n => "2026-04-0" + n;
const snap = {
  date, form: { now: -10 }, hrv: { d: date, last: 60, week: 62, lo: 65, hi: 100 },
  sleep: { lastNight: true, score: 76, nights: [94, 86, 81, 76].map((score, i) => ({ d: d(i+1), score })) },
  bb: { high: 38, overnight: 33 },
  stress: { roll: 39, days: [42,40,46,31].map((v,i) => [d(i+1),v]) },
};
const form = { ctl: 40, atl: 50 };
const gym = { type: "WeightTraining", moving_time: 3600, start_date_local: d(3)+"T17:00:00" };
const score = (patch = {}, activities = [gym], checkin = null) => readinessV2({ ...snap, ...patch }, form, activities, checkin);
assert.equal(garminReadiness(snap).score, 65);
assert.equal(garminReadiness(snap).band, "go");
const result = score();
assert.ok(result.score <= 59);
assert.equal(result.caps.combined, 59);
assert.equal(result.parts.history, 87);
assert.equal(result.parts.stress, 54.7);
assert.equal(score({}, [gym], {feel: 5}).score, 59);
assert.ok(score({}, [], {sick: true}).score <= 44);
assert.ok(result.score < score({stress:null}, []).score);
assert.equal(score({bb:{high:90, wake:31}}).parts.battery, 31);
assert.equal(score({hrv:{...snap.hrv, d:d(3)}}).parts.hrv, undefined);
assert.equal(score({sleep:null, hrv:null}), null);
assert.ok(score({}, null).missing.includes("recovery"));
assert.equal(score({}, null).confidence, "low");
assert.ok(loadScore(30,40) < loadScore(80,90));
assert.ok(loadScore(22,42) - loadScore(22,43) < 3);
assert.equal(loadScore(0,0), 80);
const now = Date.parse(date+"T08:00:00Z");
const remaining = (acts, offset=0) => recoveryDemand(acts, now + offset*3600000);
assert.ok(remaining([gym]) > remaining([gym], 6));
assert.ok(remaining([gym]) > remaining([{...gym, type:"Ride", icu_intensity:60}]));
assert.ok(remaining([gym,{...gym,start_date_local:d(3)+"T08:00:00"}]) > remaining([gym]));
assert.equal(remaining([gym], 73), 0);
assert.equal(remaining([gym], -16), 0);
assert.equal(remaining([{}]), null);
console.log("Readiness V2 shadow replay passed", result.score);

import { nightSignals } from "./src/watts/garminsent.js";
import { saveComparison } from "./src/watts/readiness-history.js";
const rows = [[d(2), 50, 55, 53, 93], [d(3), 49, 54, 53, 93]];
const sustained = score({hrv:{...snap.hrv, nights: rows}});
assert.equal(sustained.signals.lowNights, 3);
assert.equal(score({hrv:{...snap.hrv, days: rows}}).parts.hrv, result.parts.hrv - 10);
assert.equal(score({hrv:{...snap.hrv, nights: rows.slice(0,1)}}).signals.lowNights, 1);
const curtailed = score({sleep:{...snap.sleep, nights:snap.sleep.nights.map(n=>({...n,secs:6*3600}))}});
assert.equal(curtailed.signals.debt, 6);
assert.equal(curtailed.parts.sleep, 66);
assert.equal(curtailed.parts.history, 63);
const start = 100000;
const pts = [[start, 7],[start+7200, 40]];
const readings = Array.from({length:8},(_,i)=>[start+i*900, 48]);
const night = (pts, readings) => nightSignals([
  [d(3), {stress:{pts:pts.slice(0,1), readings:readings.slice(0,3)}}],
  [date,{sleep:{start,secs:7200},stress:{pts:pts.slice(1), readings:readings.slice(3)}}]
], date);
assert.deepEqual(night(pts,readings),{day:date,wake:40,recharge:33,stress:48});
assert.equal(night(pts.slice(1),readings.slice(0,2)).recharge,null);
assert.equal(night(pts,readings.slice(0,2)).stress,null);
const recoveryNights = [55,42,29].map((recharge,i)=>({day:d(i+2),wake:34,recharge,stress:48}));
const trend = score({recoveryNights});
assert.ok(trend.signals.falling && trend.parts.battery < result.parts.battery);
assert.ok(trend.parts.stress < result.parts.stress);
assert.equal(score({recoveryNights:recoveryNights.slice(1)}).signals.falling,false);
const saved = new Map();
const env = {USERS:{get:async k=>saved.get(k),put:async(k,v,opts)=>{
  assert.equal(opts.expirationTtl,60*86400);
  saved.set(k,v);
}}};
const pair = {date,at:"08:00",source:"garmin",score:65,band:"go",shadow:trend};
await saveComparison(env,pair);
await saveComparison(env,{...pair,score:90});
await saveComparison(env,{...pair,date:d(5)});
assert.equal(saved.size,2);
assert.equal(JSON.parse(saved.get("watts:comparison:"+date)).score,65);
console.log("Readiness trends and history passed");

import { sleepDebt } from "./src/watts/sleep-debt.js";
import { snapRows, icuRows } from "./src/watts/readypage.js";
import { readinessData } from "./src/watts/numbersdata.js";
const nights = [7, 9, 6, 7.5].map((h,i) => ({d:d(i+1),secs:h*3600,score:75}));
const sleep = {...nights.at(-1), lastNight:true,nights};
assert.deepEqual(sleepDebt(nights, date), {minutes:150, count:4, average:443, naps:0});
assert.equal(sleepDebt(nights, date, true).minutes, 120);
assert.equal(sleepDebt(nights.slice(0,2), date).minutes,0);
assert.equal(sleepDebt([nights[0],nights[0],{d:d(2),secs:0},{d:"2026-03-28",secs:18000},{d:d(5),secs:18000}],date), null);
assert.equal(score({sleep}).signals.debt, 2);
assert.equal(score({sleep:{...sleep,score:null},hrv:null,bb:null}).confidence,"low");
for (const rows of [snapRows,icuRows]) {
  const debt = rows({sleep,date}).find(r => r.id === "sleep-debt");
  assert.equal(debt.v,"2h 30m");
  assert.match(debt.sub,/4 of 7 nights/);
  assert.equal(rows({sleep,date},true).find(r=>r.id==="sleep-debt").v,"2h 00m");
}
const app = readinessData({env:{},athlete:{timezone:"UTC"}},null,{date,sleep},null,date,false);
assert.equal(app.blocks.find(b=>b.of?.id==="sleep-debt").of.value, "2h 30m");
console.log("Sleep balance, web and app checks passed");

import { napSeconds, parseTarget, learnedTarget, sleepAdvice } from "./src/watts/sleep-debt.js";
assert.equal(parseTarget("7:50"),470);
assert.equal(parseTarget("7:60"),null);
assert.equal(parseTarget("12:01"),null);
assert.equal(napSeconds(0,[{napStartTimeInSeconds:1,napDurationInSeconds:1200}]),0);
assert.equal(napSeconds(undefined,[{napStartTimeInSeconds:1,napDurationInSeconds:-5}]),undefined);
const napNights = nights.map((n,i)=>({...n,napSecs:i===1 ? 1800 : 0}));
const rested = {date,sleep:{...sleep,nights:napNights}};
assert.equal(sleepDebt(napNights,date).minutes,120);
assert.equal(sleepAdvice(rested,470).debt.minutes,80);
assert.equal(sleepAdvice(rested,470).tonight,485);
assert.equal(sleepAdvice(rested,470,false,20).tonight,505);
assert.equal(sleepAdvice({...rested,hrv:{days:[...rows,[date,49,51,53,93]]}},470).tonight,495);
assert.equal(sleepAdvice({...rested,hrv:{days:rows}},470,true).hrvExtra,0);
const previous = Array.from({length:7},(_,i)=>({d:"2026-03-"+(20+i),score:88,secs:28200}));
const normal = previous.map(n=>[n.d,65,65,52,80]);
assert.equal(learnedTarget(previous,normal,date),470);
assert.equal(learnedTarget(previous,normal.slice(1),date),null);
assert.equal(learnedTarget(previous.map((n,i)=>i?n:{...n,score:60}),normal,date),null);
const learned = {...rested,sleep:{...rested.sleep,learned:470}};
assert.equal(sleepAdvice(learned).baseline,470);
assert.equal(sleepAdvice(learned,500).baseline,500);
const manual = readinessV2({...snap,...rested},form,[gym],null,470);
assert.equal(manual.signals.baseline,470);
assert.equal(manual.signals.debt,1);
assert.ok(manual.signals.training > 0);
assert.ok(icuRows(learned,false,470).find(r=>r.id==="sleep-debt").parts.some(p=>p.note?.includes("30m of recorded naps")));
console.log("Personal sleep estimates and naps passed");
import { sleepTrainingMinutes } from "./src/watts/sleep-debt.js";
const ride = {start_date_local:date+"T10:00:00",icu_training_load:60};
assert.equal(sleepTrainingMinutes([ride],date,30),10);
assert.equal(sleepTrainingMinutes([ride],d(5),30),5);
assert.equal(sleepTrainingMinutes([ride],d(3),30),0);
const suggestion = readinessData({env:{},athlete:{timezone:"UTC",sleepTarget:470}},null,null,{...learned,sleepTraining:10},date,false);
const card = suggestion.blocks.find(b=>b.of?.id==="sleep-debt").of;
assert.equal(card.value,"1h 20m");
assert.equal(card.inside[0].text,"Tonight · 8h 15m");

import { activeModel, selectReadiness } from "./src/watts/readiness-model.js";
const standard = {score:65,band:"go",reasons:[],form:-10};
assert.equal(await activeModel({USERS:{scope:"watts:u:test:",get:async()=>"v1"}}),"v2");
assert.equal(await activeModel({USERS:{get:async()=>null}}),"v2");
assert.equal(await activeModel({USERS:{get:async()=>"v1"}}),"v1");
assert.equal(selectReadiness("v1",standard,result),standard);
assert.equal(selectReadiness("v2",standard,null).model,"fallback");
const selected = selectReadiness("v2",standard,result);
assert.equal(selected.band,"ease");
assert.equal(selected.form,-10);
assert.ok(selected.reasons.some(r=>r.text.includes("HRV")));
assert.equal(selectReadiness("v2",standard,score({},[],{sick:true})).band,"rest");

import { breakdown, readinessLevel, summarize, review } from "./src/watts/readiness-review.js";
import { addDays } from "./src/util.js";
assert.equal(new Set([0,25,45,55,65,85].map(readinessLevel)).size,6);
assert.equal(breakdown({shadow:trend}),null);
assert.match(breakdown({model:"fallback"}).hint,/unavailable/);
assert.ok(breakdown({model:"v2",shadow:result}).notes.some(x=>x.includes("maximum 59")));
const trialRows = Array.from({length:60},(_,i)=>({
  date:addDays(date,i-59),pair:[0,32,53,55,59].includes(i)?{...pair,usedCheckin:i!==59,shadow:{...trend,confidence:"medium",score:55}}:null,
  watch:i===59?43:null,check:{feel:1}
}));
const trialPlan = {weeks:[{sessions:[{date,status:"done",actual:{score:8.5,rpe:6}}]}]};
const summary = summarize(trialRows,trialPlan);
assert.deepEqual(summary.charts.map(c=>c.lines[0].count),[3,4]);
assert.equal(summary.charts[0].lines[0].pieces.length,3);
assert.equal(summary.outcomes.length,5);
assert.match(summary.outcomes[0].text,/Garmin 43.*execution 8.5.*RPE 6/);
assert.match(summary.notes.join(" "),/1 of 1 later.*V1 1 · V2 0.*V1 22.0 points · V2 12.0.*8.5\/10/);
assert.equal(await review({USERS:{scope:"rider"}},true,trialPlan,date),null);
const view = readinessData({env:{}},{...trialPlan,readiness:{date,score:55,band:"ease",model:"v2",shadow:result}},null,null,date,false,summary);
const graphs = view.blocks.find(b=>b.name==="Morning comparisons").inside.filter(b=>b.kind==="chart");
assert.deepEqual(graphs.map(b=>b.chart.points.length),[7,28]);
assert.equal(graphs[0].chart.dots.length,7);
console.log("Owner readiness review passed");
