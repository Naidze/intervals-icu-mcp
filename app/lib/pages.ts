// Readiness, Progress and the athlete profile (PageData in src/watts/phone/apptypes.ts).
import { useCallback, useRef, useState } from "react";
import type { PageData } from "../../src/watts/phone/apptypes";
import sample from "../sample-pages.json";
import { change, getPage, lookForNews } from "./api";
import { changed } from "./changes";
import { useAsked } from "./plan";
import { SAMPLE, useSession } from "./session";

const samples = sample as unknown as Record<string, PageData>;
export type PageName = "readiness" | "progress" | "profile";

/** side: which of its sides to start on, "run". */
export function usePage(name: PageName, side = "") {
  const { token } = useSession(),
    asked = useRef(side),
    key = () => name + (asked.current ? "?s=" + asked.current : ""),
    [none, setNone] = useState(false);
  const page = useAsked<PageData>(
    () => (token === SAMPLE ? samples[key()] || samples[name] : null),
    (t) => getPage(t, key()),
    (t, s) => change<PageData>(name, t, s),
    (x, t, again) => {
      if (x.check)
        lookForNews(t)
          .then((news) => (news ? (changed(), again()) : setNone(true)))
          .catch(() => setNone(true));
    },
  );
  const { isSample, show, load } = page;
  const turn = useCallback(
    (ask: Record<string, string>) => {
      asked.current = ask.s || "";
      if (isSample) show(samples[key()] || samples[name]);
      else load();
    },
    [isSample, show, load],
  );
  /** none: we looked for newer data and there was none. */
  return { ...page, turn, none };
}
