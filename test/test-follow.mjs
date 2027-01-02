// Following a session in the phone app (app/lib/follow.ts), without a screen: what comes after what, and what's logged.
import { follow, sameSession, stepsOf } from "../app/lib/follow.ts";

let n = 0;
const assert = (c, m) => {
  if (!c) {
    console.error("FAIL:", m);
    process.exit(1);
  }
  n++;
};
const ex = (o) => ({
  id: "goblet",
  n: "Goblet squat",
  sets: 2,
  reps: 8,
  rest: 60,
  hold: 0,
  side: 0,
  cue: ["Chest up", "Knees out"],
  load: 1,
  each: 0,
  bar: 0,
  ...o,
});
const d = {
  id: "s",
  n: "Session",
  date: "2026-12-28",
  kind: "strength",
  min: 20,
  how: "",
  x: [
    ex(),
    ex({ id: "plank", n: "Plank", sets: 1, reps: 30, hold: 1, load: 0, rest: 0 }),
    ex({ id: "sideplank", n: "Side plank", sets: 1, reps: 20, hold: 1, side: 1, load: 0, rest: 0 }),
    ex({ id: "calf", n: "Calf raise", sets: 1, side: 1, each: 1, rest: 45 }),
  ],
  last: [{ kg: 12, text: "Last time: 2 × 8 · 12 kg." }, null, null, { kg: 8, text: "" }],
};
const F = follow(d);
assert(stepsOf(d).length === 7 && F.all === 5, "two sides are two steps but one set");

let now = 1e12,
  s = F.begin(now);
const next = (secs = 0) => {
  now += secs * 1000;
  s = F.advance(s, now);
};
assert(
  s.mode === "ready" && F.timed(s) && F.left(s, now) === 5000 && F.say(s).title === "Get ready",
  "five seconds to get ready",
);
next(5);
assert(
  s.mode === "work" && !F.timed(s) && F.goal(s) === 8 && F.kg(s) === 12 && F.say(s).next === "Set done",
  "a set of reps waits for a tap, with last time's weight",
);
assert(F.say(s).cue.startsWith("Last time"), "the first set says what last time was");
assert(F.say(s).how.join() === "Chest up,Knees out", "and how to do it, all of it");
s = F.stepKg(s, 1);
assert(F.kg(s) === 14.5, "from 10 kg the steps are 2.5");
s = F.stepKg(F.setKg(s, 10), -1);
assert(F.kg(s) === 9 && F.kg(F.setKg(s, 900)) === 500 && F.kg(F.setKg(s, -3)) === 0, "below it 1, never past the ends");
s = F.reps(F.setKg(s, 14.5), -2);
next(40);
assert(
  s.mode === "rest" && s.tot === 60 && F.say(s).text.startsWith("Next: Goblet squat · set 2 of 2") && F.goal(s) === 8,
  "then the rest, and the plan's reps again",
);
assert(F.say(s).how.length === 2, "how to do it stays there in the rest");
s = F.more(s);
assert(s.tot === 75 && F.left(s, now) === 75000, "15 s more");
s = F.pause(s, now + 10000, true);
now += 100000;
assert(F.left(s, now) === 65000 && F.say(s).cue.startsWith("Paused"), "a pause stops the clock");
s = F.pause(s, now, false);
next(65);
next(30);
assert(
  s.mode === "rest" && s.tot === 60 && F.say(s).text.includes("Plank · set 1 of 1 · 30 s"),
  "another exercise: its rest",
);
next(60);
assert(s.mode === "work" && s.tot === 30 && F.say(s).next === "Done early", "a hold counts down");
next(12);
assert(
  s.log[2][0] === 12 && s.mode === "rest" && s.tot === 15,
  "ended early it counts what was held; 15 s to get to the next",
);
next(15);
next(20);
assert(s.mode === "switch" && s.tot === 5 && F.say(s).left, "the other side after a hold");
next(5);
assert(F.sets(s) === 3 && F.bars(s).join() === "on,on,now,", "half a set isn't one yet");
next(14);
assert(F.sets(s) === 4 && F.log(s)[2][1][0][0] === 14, "both sides: the weaker one counts");
next(15);
next(30);
assert(s.mode === "work" && F.S[s.k].d === 1, "reps go straight on to the other side");
next(30);
assert(s.ended && F.sets(s) === F.all && F.bars(s).every((b) => b === "on"), "the end");
assert(
  JSON.stringify(F.log(s)) === "[[0,[[6,14.5],[8,14.5]]],[1,[[12,0]]],[2,[[14,0]]],[3,[[8,8]]]]",
  "what the server gets",
);
assert(
  F.setsLine(F.log(s)[0]) === "6, 8 · 14.5\u00a0kg" &&
    F.setsLine(F.log(s)[1]) === "12 s" &&
    F.setsLine(F.log(s)[3]) === "8 · 8\u00a0kg each, each side",
  "and in words",
);
assert(
  F.minutes(s) === Math.round((5 + 40 + 10 + 65 + 30 + 60 + 12 + 15 + 20 + 5 + 14 + 15 + 30 + 30) / 60),
  "the pause isn't counted",
);

// Skipping, going back, stopping, and the app closed in between.
s = F.advance(F.begin(now), now);
s = F.skip(s, now);
assert(F.S[s.k].i === 1 && s.mode === "rest" && s.tot === 10, "an exercise skipped");
s = F.previous(F.advance(F.advance(s, now), now), now);
assert(F.S[s.k].i === 1 && !s.log[2], "back: that set is done again");
s = F.asleep(F.advance(s, now), now + 4000);
assert(s.paused && s.left === 26000 && s.act === 4000, "closed: the time it was away doesn't count");
now += 3600e3;
s = F.again(s, now);
assert(!s.paused && F.left(s, now) === 26000, "and it goes on where it was");
s = F.finish(s, now + 6000);
assert(s.ended && s.left === 20000 && F.left(F.again(s, now), now) === 20000, "ended in the middle, and on again");
s = F.again(s, now);
while (!s.ended) s = F.skip(s, now);
assert(F.sets(s) === 0, "skipped to the end");
s = F.again(s, now);
assert(s.k === 0 && s.mode === "rest", "on again: at the first set not done");
assert(
  sameSession(d, { ...d, date: "2026-12-29" }) && !sameSession(d, { ...d, x: d.x.slice(1) }),
  "kept only for the same exercises",
);
console.log(`all ${n} follow tests passed`);
