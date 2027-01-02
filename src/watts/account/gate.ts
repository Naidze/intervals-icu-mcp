// The phone app's way in for a new rider: agreeing to the terms and the use of their data, then waiting to be let in. The same
// words and the same rules as the website's two pages (consent.tsx, waitingPage).
//
//   GET  /api/v1/<any screen>   {state: "consent" | "waiting", text, gate}, until the rider is in
//   POST /api/v1/gate           {do: "agree", health, ai, terms} | {do: "email", email} | {do: "delete"} → the next step, or {state: "in"}
import type { Env } from "../../types.js";
import { athleteInfo } from "./owner.js";
import { API, body, json } from "../phone/api.js";
import type { Gate, NoToday } from "../phone/apptypes.js";
import { agreed, consentWords, MISSING, REMOVE, saveConsent } from "./consent.js";
import { approvalEmail, cleanEmail, riderMailReady, setApprovalEmail } from "../messages/mail.js";
import { riderEnv } from "./rider.js";
import { deleteMyData } from "./settingsroutes.js";

interface Rider {
  owner: any;
  riderId: string;
  isOwner: boolean;
  waiting?: boolean;
}
const firstName = (rec: any) =>
  String(rec?.name || "")
    .trim()
    .split(/\s+/)[0];
const remove = (waiting: boolean, title: string, button: string): Gate["remove"] => ({
  title,
  text: REMOVE[waiting ? "waiting" : "in"],
  button,
  ask: "Delete everything Watts Next keeps about you? This can't be undone.",
});

async function step(env: Env, rider: Rider): Promise<NoToday | { state: "in" }> {
  const first = firstName(rider.owner),
    waiting = !!rider.waiting;
  if (!agreed(rider.owner)) {
    const w = consentWords(waiting, first);
    return {
      state: "consent",
      text: "Before you start, read how Watts Next uses your data and agree to it, on Today.",
      gate: {
        ...w,
        links: [
          { text: "Terms of use", open: "/terms" },
          { text: "Privacy policy", open: "/privacy" },
        ],
        remove: remove(waiting, "Rather not?", "Delete my data"),
      },
    };
  }
  if (!waiting) return { state: "in" };
  const mail = riderMailReady(env) ? { email: await approvalEmail(env, rider.owner) } : undefined;
  return {
    state: "waiting",
    text: "You're on the list. You can start as soon as you're let in.",
    gate: {
      title: `Almost there${first ? `, ${first}` : ""}`,
      text: "You've asked to join. Watts Next opens here once you're approved.",
      button: "Check again",
      note: "Each rider is approved by hand, so it can take a while.",
      ...(mail
        ? {
            mail: {
              title: mail.email ? "We'll email you when you're in" : "Get an email when you're in",
              email: mail.email || "",
              note: "Only used for this. Watts Next deletes it afterwards.",
            },
          }
        : {}),
      remove: remove(true, "Changed your mind?", "Delete"),
    },
  };
}

/** Null: the rider is in, and it's another screen. */
export async function gateApi(
  request: Request,
  env: Env,
  path: string,
  base: string,
  rider: Rider,
  exec?: any,
): Promise<Response | null> {
  const mine = path === API + "gate";
  if (rider.isOwner || (!mine && !rider.waiting && agreed(rider.owner))) return mine ? json({ state: "in" }) : null;
  if (mine && request.method === "POST") {
    const o = await body(request),
      inside = agreed(rider.owner) && !rider.waiting;
    if (o.do === "delete" && !inside) {
      const renv = riderEnv(env, rider.riderId);
      await deleteMyData(request, {
        env: renv,
        sharedEnv: env,
        base,
        owner: rider.owner,
        riderId: rider.riderId,
        athlete: await athleteInfo(renv, rider.owner, exec).catch(() => null),
      });
      return json({ state: "left", text: "Your Watts Next data is deleted." });
    }
    if (o.do === "agree" && !agreed(rider.owner)) {
      const form = new FormData();
      for (const [k, v] of Object.entries(o)) form.set(k, String(v));
      const rec = await saveConsent(env, rider.riderId, form);
      if (!rec) return json({ error: MISSING }, 400);
      rider = { ...rider, owner: rec };
    }
    if (o.do === "email" && rider.waiting && agreed(rider.owner) && riderMailReady(env)) {
      const typed = String(o.email || "").trim(),
        email = cleanEmail(typed);
      if (typed && !email) return json({ error: "That doesn't look like an email address." }, 400);
      if (email !== (await approvalEmail(env, rider.owner)))
        rider = { ...rider, owner: (await setApprovalEmail(env, rider.riderId, email)) || rider.owner };
    }
    return json(await step(env, rider));
  }
  const now = await step(env, rider);
  return json(now, now.state === "in" ? 200 : 403);
}
