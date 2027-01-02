// What can be shared (a done session, a year) and the session builder's start: each asked for once, when its screen opens.
import { useCallback, useEffect, useRef, useState } from "react";
import type { BuildData, NoToday, ShareData, YearData, YearsData } from "../../src/watts/phone/apptypes";
import sample from "../sample-share.json";
import { getBuild, getShare, getYear, getYears, Trouble } from "./api";
import { changed } from "./changes";
import { SAMPLE, useSession } from "./session";

const samples = sample as unknown as {
  share: Record<string, ShareData>;
  years: YearsData;
  year: Record<string, YearData>;
  build: Record<string, BuildData>;
};
function useOnce<T extends { state: string }>(
  ready: T | undefined,
  get: (token: string) => Promise<T | NoToday>,
  missing: string,
) {
  const { token, leave } = useSession(),
    isSample = token === SAMPLE,
    [data, setData] = useState<T | NoToday | null>((isSample && ready) || null),
    [trouble, setTrouble] = useState(isSample && !ready ? missing : "");
  const here = useRef(true),
    now = useRef(get);
  now.current = get;
  const load = useCallback(async () => {
    if (!token || isSample) return;
    setTrouble("");
    try {
      const x = await now.current(token);
      if (x.state === "signedout") return leave();
      if (here.current) setData(x);
    } catch (e) {
      if (here.current) setTrouble(e instanceof Trouble ? e.message : "Something went wrong. Try again.");
    }
  }, [token, isSample, leave]);
  useEffect(() => {
    here.current = true;
    void load();
    return () => void (here.current = false);
  }, [load]);
  return { data, trouble, load, isSample };
}
export const useShare = (date: string, id: string) =>
  useOnce<ShareData>(
    samples.share[date + (id ? "/" + id : "")],
    (t) => getShare(t, date, id),
    "The sample has a few sessions to share.",
  );
export const useYears = () => useOnce<YearsData>(samples.years, getYears, "");
/** Watching it takes it off Today. */
export const useYear = (year: string) =>
  useOnce<YearData>(
    samples.year[year],
    (t) => getYear(t, year).then((x) => (changed(), x)),
    "The sample has only one year's story.",
  );
export const useBuild = (id: string, kind: string) =>
  useOnce<BuildData>(
    samples.build[id] && {
      ...samples.build[id],
      def: { ...samples.build[id].def, ...(!id && kind ? { kind: kind as "strength" } : {}) },
    },
    (t) => getBuild(t, id, kind),
    "The sample has a few sessions to change.",
  );
