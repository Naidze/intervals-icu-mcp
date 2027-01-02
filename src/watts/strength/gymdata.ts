// The strength and mobility sessions of a day as data for the phone app: the cards of gympages.tsx (GymRows, GymTip).

import { dayLabel } from "../days.js";
import type { ExerciseData, GymCard, Offer } from "../phone/apptypes.js";
import type { Exercise, Kit } from "./exercises.js";
import { GYM, SPORT_TEXT, type GymSession, gymItems, gymMinutes, gymOn, kindText } from "./gym.js";
import { canRecord, type Past } from "./gymlog.js";
import { inPairs, logName, logText, setsText } from "./gymtext.js";
import type { Day, Plan } from "../../types.js";

const page = (id: string) => "/workouts/session/" + id;
const start = (id: string, text: string): Offer => ({
  text,
  button: "Start",
  send: { do: "open" },
  open: page(id) + "/go",
});

export const gymCards = (plan: Plan, date: Day, today: Day): GymCard[] =>
  gymOn(plan, date).map(({ s, e }) => {
    const d = e.done;
    return {
      id: s.id,
      sign: s.kind,
      name: s.n,
      text: d
        ? `${d.sets === d.of ? "Done" : `${d.sets} of ${d.of} sets`} · ${d.min} min${d.rpe ? ` · effort ${d.rpe}/10` : ""}`
        : `${kindText(s)} · ${e.min} min`,
      done: !!d,
      stills: e.x.slice(0, 4),
      log: (d?.log || []).map((l) => ({ name: logName(l), text: logText(l) })),
      open: page(s.id),
      offers: [
        ...(canRecord(plan, date, s, e, today)
          ? [
              {
                text: "Didn't record it on a watch? Add it to Intervals.icu",
                button: "Add",
                send: { do: "record", id: s.id, date },
              },
            ]
          : []),
        ...(date === today && !d ? [start(s.id, "Follow it set by set")] : []),
      ],
    };
  });

/** Something light that would do good today (gymplan.ts mobilityTip). */
export function tipCard({ s, why }: { s: GymSession; why: string }, kit: Kit[] | null): GymCard {
  const items = gymItems(s, kit || []);
  return {
    id: s.id,
    sign: s.kind,
    name: s.n,
    text: `${kindText(s)} · ${gymMinutes(s, items)} min`,
    done: false,
    stills: items.slice(0, 4).map((i) => i.x.id),
    log: [],
    open: page(s.id),
    offers: [start(s.id, why)],
  };
}

/** The library's sessions with an exercise, not as one of many to pick from. */
export const usedIn = (x: Exercise) =>
  GYM.filter((s) => s.x.some(([ids]) => ids[0] === x.id || (ids.includes(x.id) && ids.length < 5))).slice(0, 5);
export const lastTimes = (x: Exercise, past: Past[]) =>
  past.slice(0, 6).map((p) => ({ day: dayLabel(p.d), text: setsText({ s: p.s, hold: x.hold }, inPairs(x)) }));
export const exerciseData = (x: Exercise, past: Past[], who: ExerciseData["who"]): ExerciseData => ({
  state: "plan",
  who,
  last: lastTimes(x, past),
  sessions: usedIn(x).map((s) => ({ name: s.n, text: SPORT_TEXT[s.sport], open: `/workouts/session/${s.id}` })),
});
