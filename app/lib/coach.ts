// The coach chat. A message shows at once and goes out when the one before it has its answer. Answers take up to a minute and are
// worked out to the end on the server, so when the connection drops (or the app was left) the app asks for the answer afterwards.
import * as Crypto from "expo-crypto";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ChatData, ChatMessage } from "../../src/watts/phone/apptypes";
import sample from "../sample-coach.json";
import { answered, askCoach, change, getCoach, type Message, Trouble } from "./api";
import { changed } from "./changes";
import { keep, kept } from "./kept";
import { NOT_SAMPLE, useAsked } from "./plan";
import { SAMPLE, useSession } from "./session";

const POLL_MS = 4000,
  TRIES = 8,
  WAITS = 32;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** A message of yours the server's chat doesn't have yet, or has no answer to. failed: why. */
export interface Mine extends Message {
  failed?: string;
}

/** Asks until that message has its answer. Null: the server couldn't be reached at all. */
async function follow(token: string, cid: string, tries: number, on: () => boolean): Promise<boolean | null> {
  let reached = false;
  for (let i = 0; i < tries && on(); i++) {
    try {
      if (await answered(token, cid)) return true;
      reached = true;
    } catch {}
    await wait(POLL_MS);
  }
  return reached ? false : null;
}

export function useCoach() {
  const { token, leave } = useSession();
  const chat = useAsked<ChatData>(
    () => (token === SAMPLE ? (sample as unknown as ChatData) : kept("coach")),
    getCoach,
    (t, s) => change<ChatData>("coach", t, s),
  );
  const { data, show, load, say, isSample } = chat,
    d = data?.state === "plan" ? data : null;
  const [queue, setQueue] = useState<Mine[]>([]),
    working = useRef(false),
    here = useRef(true);
  const sent = useRef(new Map<string, Mine>()); // with their photos, which the server doesn't keep
  const next = queue.find((m) => !m.failed);

  useEffect(() => {
    here.current = true;
    return () => void (here.current = false);
  }, []);
  useEffect(() => {
    if (d && !isSample) keep("coach", d);
  }, [d, isSample]);

  const answer = useCallback(
    async (t: string, m: Mine) => {
      let failed = "";
      try {
        let r = await askCoach(t, m).catch(async (e) => {
          if (!(e instanceof Trouble) || !e.offline) throw e;
          const done = await follow(t, m.cid, TRIES, () => here.current);
          if (done) return getCoach(t);
          throw new Trouble(
            done === null
              ? "Couldn't reach the coach. Check your connection and try again."
              : "The coach didn't answer in time. If you asked for a change, check your plan before trying again.",
          );
        });
        // Sent twice, and the first one is still being answered.
        if (r.state === "plan" && r.waiting === m.cid && (await follow(t, m.cid, WAITS, () => here.current)))
          r = await getCoach(t);
        if (!here.current) return;
        if (r.state === "signedout") return leave();
        changed(); // the coach may have changed the plan
        if (r.state === "plan") failed = r.problem;
        show(r);
      } catch (e) {
        failed = e instanceof Trouble ? e.message : "Something went wrong. Try again.";
      }
      if (here.current)
        setQueue((q) =>
          failed ? q.map((x) => (x.cid === m.cid ? { ...x, failed } : x)) : q.filter((x) => x.cid !== m.cid),
        );
    },
    [leave, show],
  );
  useEffect(() => {
    if (!next || !token || working.current) return;
    working.current = true;
    answer(token, next).finally(() => {
      working.current = false;
      if (here.current) setQueue((q) => [...q]); // the one after it
    });
  }, [next, token, answer, queue]);

  // Back in the app while the coach is still answering something sent before.
  const waiting = d && !queue.length ? d.waiting : "";
  useEffect(() => {
    if (!waiting || !token || isSample) return;
    let on = true;
    follow(token, waiting, WAITS, () => on).then(() => {
      if (on) load();
    });
    return () => void (on = false);
  }, [waiting, token, isSample, load]);

  const add = (m: Mine) => {
    sent.current.set(m.cid, m);
    setQueue((q) => [...q.filter((x) => x.cid !== m.cid), m]);
  };
  /** Sends it; false when it can't be. */
  const ask = (text: string, photo?: { photo: string; thumb: string }) => {
    if (isSample) return (say(NOT_SAMPLE), false);
    add({ text: text.trim(), cid: Crypto.randomUUID().replace(/-/g, "").slice(0, 16), ...photo });
    return true;
  };
  const again = (m: { cid: string; retry?: string | boolean }) => {
    const was = sent.current.get(m.cid) || (typeof m.retry === "string" ? { cid: m.cid, text: m.retry } : null);
    if (isSample || !was) return isSample ? say(NOT_SAMPLE) : undefined;
    add({ ...was, failed: undefined, retry: true });
  };
  // What's being asked (again) stands at the end, whatever the server has of it, until it has a proper answer.
  const has = (cid: string) => !!d?.messages.some((m) => m.cid === cid && !m.mine && !m.error);
  const mine = queue.filter((m) => !has(m.cid));
  const messages: ChatMessage[] = (d?.messages || []).filter((m) => !m.cid || !mine.some((x) => x.cid === m.cid));
  return {
    ...chat,
    d,
    messages,
    mine,
    typing: next && !has(next.cid) ? next : waiting ? { photo: undefined } : null,
    ask,
    again,
    canRetry: (m: ChatMessage) => m.error && !!m.cid && (!!m.retry || sent.current.has(m.cid)),
  };
}
