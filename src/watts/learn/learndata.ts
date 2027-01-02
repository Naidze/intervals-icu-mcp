import { wellnessChart } from "./wellnessCharts.js";
// The Learn page for the phone app (api.ts): the lessons, what there is to try in each, the questions and practice, from the
// same words and numbers as the website (learn.tsx, learntry.tsx, practice.tsx). The app works out what a tap or a slider does.

import { wellness } from "./wellnessLessons.js";
import type { LearnData, LearnPart, LearnZone, Marked, Quiz } from "../phone/apptypes.js";
import type { Day, Plan } from "../../types.js";
import { ALL_DONE, GROUPS, LEARN_SUB, LEARN_TITLE, LESSONS, lessonsOn, unknownText, type Learn } from "./learn.js";
import {
  byOf,
  hrSets,
  IF,
  listFor,
  questionsFor,
  REST_NOTE,
  SAME_SEVEN,
  setsNote,
  TALK,
  testParts,
  threshNote,
  threshold,
  TITLES,
  UNIT,
  ZONES_OF,
  zoneList,
  zoneTabs,
  type By,
  type Question,
  type Sport,
  type Zone,
} from "./learntry.js";
import {
  CLUES,
  lastGraph,
  PRACTICE,
  PRACTICE_ICON,
  situations,
  START_FIT,
  START_WEEK,
  WEEK_NOTE,
  WEEK_TITLE,
  weekTss,
  type Lately,
} from "./practice.js";
import { startSession } from "../workouts/starttest.js";

const text = (t: string, more: Partial<Marked> = {}): LearnPart => ({ kind: "text", text: t, ...more });
const zone = ({ name, feel, trains, range, c }: Zone): LearnZone => ({ name, feel, trains, range, c });
export const quizOf = (qs: Question[], name = "Question", across = false): Quiz => ({
  name,
  ...(across ? { across } : {}),
  of: qs.map(({ facts, q, a, order }) => ({
    ...(facts ? { facts } : {}),
    q,
    a: order.map((k) => ({ text: a[k][0], say: a[k][1], right: !k })),
  })),
});

type Of = { sport: Sport; thr: any; zones: Zone[]; unknown: string };
function tryOf(id: string, { sport, thr, zones, unknown }: Of): LearnPart {
  const topic = wellness.find((x) => x.id === id);
  if (topic) return wellnessChart(id);
  if (id === "easy")
    return {
      kind: "talk",
      title: TITLES.talk,
      steps: TALK.map(([say, name, note], i) => ({ say, name, text: note, ok: i < 2 })),
      at: 1,
    };
  if (id === "test") return { kind: "test", title: TITLES.test, parts: testParts(sport, thr) };
  if (id === "load") return { kind: "tss", title: TITLES.tss, of: IF[sport] };
  if (id === "rest") return { kind: "rest", title: TITLES.rest, note: REST_NOTE };
  if (id === "threshold") {
    const { by, now, min, max, tops, name, own } = threshold(sport, thr);
    return {
      kind: "threshold",
      title: TITLES.thr,
      name,
      by,
      unit: UNIT[by],
      now,
      min,
      max,
      tops,
      colours: tops.map((_, i) => zones[i]?.c || i + 1),
      note: threshNote(own),
    };
  }
  return {
    kind: "zones",
    title: TITLES.zones,
    tabs: zoneTabs(sport, thr).map((t) => {
      const [sp, by] = t.split("-") as [Sport, By];
      if (by === "hr") {
        const { mine, counts, sets } = hrSets(sp, thr),
          { text: note, link } = setsNote(mine, unknown);
        return {
          name: ZONES_OF[t],
          sets: sets.map((z, i) => ({ name: `${counts[i]} zones`, zones: z.map(zone) })),
          at: counts.indexOf(mine || 5),
          notes: [{ text: `${note} ${link}`, links: [{ text: link, open: "/settings#hrzones" }] }],
        };
      }
      const list = listFor(sp, by, thr);
      return {
        name: ZONES_OF[t],
        sets: [{ name: "", zones: list.map(zone) }],
        at: 0,
        notes: [...(list[0].range ? [] : [{ text: unknown }]), ...(by === "power" ? [{ text: SAME_SEVEN }] : [])],
      };
    }),
  };
}

/** The last workout: three values of it for each pixel would be too many, so it's thinned to at most 240. */
function last(sport: Sport, thr: any, done: Lately | null): LearnPart[] {
  const g = lastGraph(sport, thr, done),
    n = g.v.length,
    step = Math.max(1, n / 240),
    r3 = (x: number) => Math.round(x * 1000) / 1000;
  const line = Array.from({ length: Math.min(n, 240) }, (_, i) => {
    const part = g.v.slice(Math.floor(i * step), Math.max(Math.floor(i * step) + 1, Math.floor((i + 1) * step)));
    return r3(g.of(part.reduce((a, b) => a + b, 0) / part.length));
  });
  return [
    g.w.ex ? text(g.text) : text(`${g.text} Open it`, { links: [{ text: "Open it", open: `/day/${g.w.date}` }] }),
    {
      kind: "ride",
      tag: g.tag,
      title: g.w.name,
      label: g.label,
      line,
      dash: r3(g.of(g.now)),
      parts: (g.parts || []).map((p) => ({ x: r3(p.at / n), wide: r3(g.len / n) })),
      foot: g.foot,
    },
    { kind: "quiz", ...quizOf(g.qs) },
  ];
}

export function learnData(
  thr: any,
  plan: Plan | null,
  { own, sport }: { own: Sport; sport: Sport },
  l: Learn | null,
  today: Day,
  done: Lately | null,
): LearnData {
  const run = sport === "run",
    zones = zoneList(sport, thr),
    of: Of = { sport, thr, zones, unknown: unknownText(sport === own ? startSession(plan) : null, today) },
    on = lessonsOn(l);
  return {
    state: "plan",
    title: LEARN_TITLE,
    text: LEARN_SUB,
    allDone: ALL_DONE,
    sport,
    groups: GROUPS.map(([title, ids]) => ({
      title,
      lessons: ids
        .map((id) => LESSONS.find((x) => x.id === id)!)
        .map((x) => ({
          id: x.id,
          title: x.title(run),
          done: !!l?.read.includes(x.id),
          parts: [
            text(x.short(run)),
            tryOf(x.id, of),
            ...x.more(run).map((t) => text(t)),
            ...(x.see ? [text(x.see.text, { links: [x.see] })] : []),
            { kind: "quiz" as const, ...quizOf(questionsFor(x.id, sport, byOf(sport, thr), zones.length)) },
          ],
        })),
    })),
    practice: {
      title: PRACTICE.title,
      text: PRACTICE.text,
      of: [
        { id: "last", title: PRACTICE.last(sport), icon: PRACTICE_ICON.last, parts: last(sport, thr, done) },
        {
          id: "pick",
          title: PRACTICE.pick,
          icon: PRACTICE_ICON.pick,
          parts: [{ kind: "quiz", ...quizOf(situations(), "Situation", true) }],
        },
        {
          id: "week",
          title: PRACTICE.week,
          icon: PRACTICE_ICON.week,
          parts: [
            {
              kind: "week",
              title: WEEK_TITLE,
              start: START_WEEK,
              tss: weekTss(sport),
              fit: START_FIT,
              note: WEEK_NOTE,
            },
          ],
        },
        {
          id: "guess",
          title: PRACTICE.guess,
          icon: PRACTICE_ICON.guess,
          parts: [
            {
              kind: "guess",
              title: "Which zone is this?",
              clues: zones.flatMap((z, i) => CLUES[z.kind].map((c) => ({ text: c, zone: i }))),
              zones: zones.map(zone),
            },
          ],
        },
      ],
    },
    today: {
      title: "Lessons on Today",
      text: `${on ? "On" : "Off"}. One lesson at a time, then a quick question a day.`,
      button: on ? "Turn off" : "Turn on",
      send: { do: on ? "off" : "on" },
    },
  };
}
