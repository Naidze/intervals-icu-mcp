// The one email to every rider that Garmin can be connected (its text is in mail.tsx). The owner sends it from Settings, Riders.

import { credOf } from "../../credentials.js";
import { garminAppReady } from "../../garmin/connect.js";
import { intervals } from "../../intervals/api.js";
import type { Env } from "../../types.js";
import { readAccount, updateAccount } from "../account/account.js";
import { cleanEmail, garminMail, reason, riderMailReady, sendToRider } from "../messages/mail.js";
import { listRiders } from "../account/rider.js";

/** Who gets the email about it: riders who train here, haven't connected and weren't written to. rec: their account. */
const needsGarminMail = (rec: any) => !!rec && !rec.garminLink && !rec.garminMail;
const trainingRiders = async (env: Env) =>
  Object.entries<any>(await listRiders(env))
    .filter(([, r]) => r.approved)
    .map(([id]) => id);
export async function garminMailLeft(env: Env): Promise<number> {
  if (!riderMailReady(env) || !garminAppReady(env)) return 0;
  const recs = await Promise.all((await trainingRiders(env)).map((id) => readAccount(env, id)));
  return recs.filter(needsGarminMail).length;
}

/** Write to each of them, once. none: no confirmed address on Intervals.icu. What fails can be sent again. */
export async function tellOfGarmin(env: Env): Promise<{ sent: number; none: number; failed: number }> {
  const out = { sent: 0, none: 0, failed: 0 };
  if (!riderMailReady(env) || !garminAppReady(env)) return out;
  const ids = await trainingRiders(env),
    recs = await Promise.all(ids.map((id) => readAccount(env, id)));
  for (const [i, rec] of recs.entries()) {
    if (!needsGarminMail(rec)) continue;
    try {
      const me: any = await intervals((await credOf(env, rec)) as any, "/athlete/0"),
        to = me?.icu_email_verified ? cleanEmail(me.email) : null;
      if (to)
        await sendToRider(env, to, garminMail(rec.name, !!(rec.hadGarminKey || rec.garminKey)), "garmin-" + ids[i]);
      await updateAccount(env, ids[i], (old) => ({
        ...old,
        garminMail: { at: new Date().toISOString(), ...(to ? {} : { none: true }) },
      }));
      out[to ? "sent" : "none"]++;
    } catch (e) {
      out.failed++;
      console.log("Garmin email not sent:", reason(e));
    }
  }
  return out;
}
