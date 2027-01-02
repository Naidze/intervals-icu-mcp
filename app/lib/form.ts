// The forms about the plan (src/watts/plan/formdata.ts): one to fill in, and sending it.
import { useCallback, useEffect, useRef, useState } from "react";
import type { FormPage, FormSent, NoToday } from "../../src/watts/phone/apptypes";
import sample from "../sample-forms.json";
import { getForm, sendForm, Trouble } from "./api";
import { changed } from "./changes";
import { NOT_SAMPLE } from "./plan";
import { SAMPLE, useSession } from "./session";

const samples = sample.forms as unknown as Record<string, FormPage>;
export function useForm(id: string) {
  const { token, leave } = useSession(),
    isSample = token === SAMPLE;
  const [data, setData] = useState<FormPage | NoToday | null>(isSample ? samples[id] || null : null),
    [trouble, setTrouble] = useState(""),
    [busy, setBusy] = useState(false);
  const here = useRef(true);
  useEffect(() => () => void (here.current = false), []);
  // Asked for once: what's been filled in isn't written over by a second answer.
  const load = useCallback(async () => {
    if (!token || isSample) return;
    setTrouble("");
    try {
      const x = await getForm(token, id);
      if (x.state === "signedout") return leave();
      if (here.current) setData(x);
    } catch (e) {
      if (here.current) setTrouble(e instanceof Trouble ? e.message : "Something went wrong. Try again.");
    }
  }, [token, isSample, id, leave]);
  useEffect(() => void load(), [load]);
  /** Null when it wasn't taken; why is in `trouble`. */
  const send = async (values: Record<string, string>): Promise<FormSent | null> => {
    if (isSample || !token) return (setTrouble(NOT_SAMPLE), null);
    setBusy(true);
    setTrouble("");
    try {
      const x = await sendForm(token, id, values);
      changed();
      if (x.state === "signedout") return (leave(), null);
      if (x.state === "sent") return x;
      setData(x);
    } catch (e) {
      changed(); // it may have been done all the same
      setTrouble(e instanceof Trouble ? e.message : "Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
    return null;
  };
  return { data, busy, trouble, clear: () => setTrouble(""), load, send };
}
