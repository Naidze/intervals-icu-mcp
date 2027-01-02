// Today and keeping it up to date: when the app opens or comes back, while the server works on it, and after a tap.
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import type { DailyData, Send, TodayData } from "../../src/watts/phone/apptypes";
import forms from "../sample-forms.json";
import sample from "../sample.json";
import { getToday, lookForNews, tap, type Today, Trouble, updateDone } from "./api";
import { changed, changes } from "./changes";
import { sendNights } from "./health";
import { keep, kept } from "./kept";
import { NOT_SAMPLE } from "./plan";
import { SAMPLE, useSession } from "./session";
import { during } from "./wait";

const AGAIN_MS = 60000,
  ASK_MS = 2500,
  ASKS = 18;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
export const samples = sample as unknown as Record<"before" | "after", TodayData>;
export const dailySample = forms.daily as unknown as DailyData;

export function useToday() {
  const { token, leave } = useSession();
  const isSample = token === SAMPLE;
  const [day, setDay] = useState<Today | null>(() => (isSample ? samples.before : kept("today")));
  const [busy, setBusy] = useState(false),
    [trouble, setTrouble] = useState("");
  const [updating, setUpdating] = useState(false);
  // Only the newest question counts: an answer that comes after a later tap is thrown away.
  const turn = useRef(0),
    at = useRef(0),
    seen = useRef(changes());

  const show = useCallback(
    (d: Today) => {
      if (d.state === "signedout") return leave();
      setDay(d);
      if (d.state === "plan") keep("today", d);
    },
    [leave],
  );

  // What the server is still doing, or may have missed, then Today once more.
  const follow = useCallback(
    async (d: Today, mine: number) => {
      if (d.state !== "plan" || !token) return;
      const still = () => mine === turn.current;
      let news = false;
      if (d.updating) {
        setUpdating(true);
        for (let i = 0; i < ASKS && still() && !news; i++) {
          await wait(ASK_MS);
          news = still() && (await updateDone(token, d.updating).catch(() => false));
        }
        if (still()) setUpdating(false);
      } else if (d.check) news = await lookForNews(token).catch(() => false);
      if (!news || !still()) return;
      const next = await getToday(token).catch(() => null);
      if (next && still()) show(next);
    },
    [token, show],
  );

  const ask = useCallback(
    async (question: () => Promise<Today>) => {
      const mine = ++turn.current;
      setBusy(true);
      setUpdating(false);
      try {
        const d = await question();
        if (mine !== turn.current) return;
        setTrouble("");
        seen.current = changes();
        show(d);
        follow(d, mine);
      } catch (e) {
        if (mine === turn.current) setTrouble(e instanceof Trouble ? e.message : "Something went wrong. Try again.");
      } finally {
        if (mine === turn.current) setBusy(false);
        at.current = Date.now();
      }
    },
    [show, follow],
  );

  const load = useCallback(
    () => (token && !isSample ? ask(() => sendNights(token).then(() => getToday(token))) : Promise.resolve()),
    [token, isSample, ask],
  );
  const send = useCallback(
    (s: Send) =>
      isSample
        ? setTrouble(NOT_SAMPLE)
        : token
          ? void ask(async () => {
              const d = await during(s, (x) => tap(token, x));
              changed();
              return d;
            })
          : undefined,
    [token, isSample, ask],
  );

  useEffect(() => {
    load();
    const sub = AppState.addEventListener(
      "change",
      (s) => s === "active" && Date.now() - at.current > AGAIN_MS && load(),
    );
    return () => {
      sub.remove();
      turn.current++;
    };
  }, [load]);
  // Follow note rewrites without locking the workout controls. Sleep can arrive via a webhook.
  useFocusEffect(
    useCallback(() => {
      if (!token || isSample || day?.state !== "plan" || busy || updating) return;
      const delay = day.note?.stale ? 4000 : day.note?.waiting ? AGAIN_MS : 0;
      if (!delay) return;
      const mine = turn.current;
      let active = true;
      const timer = setInterval(async () => {
        if (AppState.currentState !== "active" || turn.current !== mine) return;
        const next = await getToday(token).catch(() => null);
        if (active && next && turn.current === mine) {
          show(next);
          if (next.state === "plan" && next.updating) follow(next, mine);
        }
      }, delay);
      return () => {
        active = false;
        clearInterval(timer);
      };
    }, [day, token, isSample, busy, updating, show, follow]),
  );
  // Back from the plan or a day where something was changed.
  useFocusEffect(
    useCallback(() => {
      if (seen.current !== changes()) load();
    }, [load]),
  );
  return { day, setDay, busy, updating, trouble, clear: () => setTrouble(""), load, send, isSample };
}
