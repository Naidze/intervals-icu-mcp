// The coach chat as data for the phone app (api.ts): the same messages, previews and words as the page (coachpage.tsx).

import type { ChatData, ChatMessage, DraftData } from "../phone/apptypes.js";
import { draftFacts, savedLine, savedNote, workoutOption } from "../ui/cards.js";
import { GARMIN_PART } from "../garmin/garmincredit.js";
import {
  chatModels,
  DAILY_EMPTY,
  DAILY_SUGGESTIONS,
  EMPTY,
  memNote,
  noteOf,
  SUGGESTIONS,
  unanswered,
} from "./coachpage.js";
import { stepLines } from "../workouts/graph.js";
import { graphData } from "../workouts/graphdata.js";
import { mdLines } from "../ui/markdown.js";
import { dayName } from "../workouts/photo.js";
import { addDays } from "../../util.js";
import type { Env } from "../../types.js";

/** How far ahead a preview can be put from the app. */
const DAYS = 28;

function draftData(d: any, id: string, today: string, error: string, back: boolean): DraftData {
  const { ride, gym, sport, u, sign, sum, say } = draftFacts(d),
    open = d.status === "pending" && !d.question,
    saved = d.status === "saved";
  const date = open && d.date < today ? today : d.date,
    days = open ? Array.from({ length: DAYS }, (_, i) => addDays(today, i)) : [];
  if (open && !days.includes(date)) days.push(date);
  return {
    id,
    status: d.status,
    ...(back && open ? { optionId: d.workoutId } : {}),
    sign,
    name: d.name,
    text: sum,
    saved: saved ? savedLine(d, today) : "",
    more: saved ? savedNote(d).more : "",
    graph: ride ? graphData(d.steps, u) : null,
    steps: ride ? stepLines(d.steps, u, sport) : [],
    exercises: ride
      ? []
      : gym
        ? d.items.map((i: any) => ({
            id: i.id || "",
            name: i.n,
            text: [i.dose, i.note].filter(Boolean).join(" · "),
            said: i.other ? i.said : "",
          }))
        : d.exercises.map((name: string) => ({ id: "", name, text: "", said: "" })),
    say,
    error,
    date,
    days: days.map((x) => ({
      date: x,
      day: dayName(x, today).replace(/^(\w)(\w+) \(.*$/, (_, a, b) => a.toUpperCase() + b),
    })),
  };
}

const written = (text: string) => (text ? [{ mark: "", words: [{ text }] }] : []);

/** failed: the preview that couldn't be saved just now, and why. problem: the message just sent wasn't taken. */
export function chatData(
  env: Env,
  msgs: any[],
  today: string,
  {
    failed,
    problem = "",
    credit = false,
    daily = false,
  }: {
    /** On daily suggestions, without a plan. */ daily?: boolean;
    failed?: { id: string; error: string };
    problem?: string;
    /** Garmin data goes into the answers. */ credit?: boolean;
  } = {},
): ChatData {
  const u = unanswered(msgs),
    asked = new Map(msgs.filter((m) => m.role === "user" && m.cid).map((m) => [m.cid, m]));
  const again = (m: any) => (m && m.photo === undefined && m.text ? { retry: m.text as string } : {});
  const messages: ChatMessage[] = msgs.map((m, i) => {
    const mine = m.role === "user",
      cid = m.cid || "";
    return {
      cid,
      mine,
      lines: mine ? written(m.text) : mdLines(m.text),
      ...(m.photo !== undefined ? { photo: m.photo } : {}),
      error: !!m.error,
      ...(m.error && i === msgs.length - 1 ? again(asked.get(cid)) : {}),
      notes: mine
        ? []
        : [m.changes?.length ? `Changed: ${m.changes.join(" ")}` : "", memNote(m), noteOf(m)].filter(Boolean),
      card: m.draft
        ? draftData(m.draft, cid, today, failed && failed.id === cid ? failed.error : "", m.choices?.length > 1)
        : null,
      ...(!m.draft && m.choices?.length ? { choices: m.choices.map(workoutOption) } : {}),
    };
  });
  if (u && !u.typing)
    messages.push({
      cid: u.m.cid,
      mine: false,
      lines: written(u.text),
      error: true,
      ...again(u.m),
      notes: [],
      card: null,
    });
  return {
    state: "plan",
    date: today,
    about: [
      `Answers come from ${chatModels(env)}.`,
      "It uses your plan, recovery data and what it knows about you, and only changes your plan when you ask.",
    ],
    ...(credit ? { credit: GARMIN_PART } : {}),
    empty: daily ? DAILY_EMPTY : EMPTY,
    ...(daily ? { photos: false } : {}),
    suggestions: daily ? DAILY_SUGGESTIONS : SUGGESTIONS,
    messages,
    waiting: u?.typing ? u.m.cid : "",
    problem,
  };
}
