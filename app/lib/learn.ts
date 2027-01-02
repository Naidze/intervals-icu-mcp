// The setup guide and the lessons, and the sums behind what there is to try in them: the same as in the website's scripts
// (LEARN_JS in src/watts/learn/learntry.tsx, PRACTICE_JS in practice.tsx).
import { useCallback, useEffect, useRef } from "react";
import { AppState } from "react-native";
import type { LearnData, LearnPart, SetupData } from "../../src/watts/phone/apptypes";
import sample from "../sample-learn.json";
import { change, getLearn, getSetup } from "./api";
import { useAsked } from "./plan";
import { SAMPLE, useSession } from "./session";

const samples = sample as unknown as { setup: SetupData; learn: Record<"ride" | "run", LearnData> };
/** Read again when the rider comes back from Intervals.icu or Garmin, so what they connected shows. */
export function useSetup() {
  const { token } = useSession();
  const all = useAsked<SetupData>(
      () => (token === SAMPLE ? samples.setup : null),
      getSetup,
      (t, s) => change<SetupData>("setup", t, s),
    ),
    { load } = all;
  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") load();
    });
    return () => sub.remove();
  }, [load]);
  return all;
}
export function useLearn() {
  const { token } = useSession(),
    sport = useRef("");
  const all = useAsked<LearnData>(
      () => (token === SAMPLE ? samples.learn.ride : null),
      (t) => getLearn(t, sport.current),
      (t, s) => change<LearnData>("learn", t, { ...s, s: sport.current }),
    ),
    { isSample, show, load } = all;
  const turn = useCallback(
    (to: "ride" | "run") => {
      sport.current = to;
      if (isSample) show(samples.learn[to]);
      else load();
    },
    [isSample, show, load],
  );
  return { ...all, turn };
}

type Threshold = Extract<LearnPart, { kind: "threshold" }>;
export const pace = (secs: number) => {
  const s = Math.round(secs);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};
/** Each zone's range for a threshold. */
export const ranges = ({ by, tops }: Pick<Threshold, "by" | "tops">, n: number) =>
  tops.map((a, i) => {
    const b = i ? tops[i - 1]! : 0;
    if (by === "pace")
      return a == null
        ? `faster than ${pace(n / b)}`
        : i
          ? `${pace(n / b)} to ${pace(n / a)}`
          : `slower than ${pace(n / a)}`;
    return a == null
      ? `over ${Math.round(n * b)}`
      : i
        ? `${Math.round(n * b) + 1}-${Math.round(n * a)}`
        : `up to ${Math.round(n * a)}`;
  });
export const tss = (mins: number, how: number) => Math.round((mins / 60) * how * how * 100);
export const hours = (m: number) =>
  [m >= 60 ? `${Math.floor(m / 60)} h` : "", m % 60 ? `${m % 60} min` : ""].filter(Boolean).join(" ");

export interface Verdict {
  tone: "ok" | "no" | "";
  name: string;
  text: string;
}
/** A week hard every day but the ones to rest: how strong you are after each, from 0, and what that says. */
export function restWeek(rest: boolean[]): { line: number[] } & Verdict {
  let tired = 0,
    fit = 0;
  const line = [0];
  for (const off of rest) {
    if (off) {
      const got = Math.min(tired, 1.5);
      if (tired <= 3) fit += got * 0.9;
      tired -= got;
    } else tired++;
    line.push(fit - tired);
  }
  const end = line[7],
    [tone, name, text]: [Verdict["tone"], string, string] = rest.every(Boolean)
      ? ["", "Fresh, but no fitter", "With no training there's nothing to rest from."]
      : end <= -2
        ? ["no", "Worn out", "The hard days pile up faster than you recover."]
        : end <= 0
          ? ["no", "Still tired", "A little more rest and the training pays off."]
          : end < 1.5
            ? ["ok", "A little fitter", "There's room for more, with rest after it."]
            : ["ok", "Fitter than on Monday", "Each hard day had time to pay off."];
  return { line, tone, name, text };
}
/** A week of rest (0), easy (1) and hard (2) days. */
export function goodWeek(
  days: number[],
  tssOf: number[],
  from: number,
): { fit: number[]; tired: number[]; tss: number } & Verdict {
  const fit = [from],
    tired = [from],
    n = (k: number) => days.filter((x) => x === k).length;
  let sum = 0;
  for (const k of days) {
    const x = tssOf[k];
    sum += x;
    fit.push(fit.at(-1)! + (x - fit.at(-1)!) / 42);
    tired.push(tired.at(-1)! + (x - tired.at(-1)!) / 7);
  }
  const [tone, name, text]: [Verdict["tone"], string, string] =
    n(0) === 7
      ? ["", "A week off.", "You lose a little fitness. Now and then that does no harm."]
      : days.some((x, i) => x === 2 && days[i + 1] === 2)
        ? [
            "no",
            "Hard days too close together.",
            "You'd still be tired for the second one. Put an easy or a rest day between them.",
          ]
        : n(2) > 3
          ? ["no", "Too many hard days.", "Two or three are enough, also for good riders."]
          : !n(0)
            ? ["no", "No day off.", "Give the week's work a day to pay off."]
            : !n(2)
              ? ["ok", "An easy week.", "Good when you're new or tired. A hard day or two makes you faster."]
              : n(1) < 2
                ? ["", "Room for more.", "Easy days build endurance without tiring you much."]
                : ["ok", "A good week.", "Hard days with easy ones and rest between them."];
  return { fit, tired, tss: sum, tone, name, text };
}
