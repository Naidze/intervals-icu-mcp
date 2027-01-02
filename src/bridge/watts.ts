// Watts Next's end of the link (links.ts). env.USERS reads and writes the database (withDb in src/index.ts).

import { readAccount, saveAccountToken } from "../watts/account/account.js";
import { report } from "../watts/messages/alerts.js";
import { garminOffFor } from "../watts/garmin/garminkeys.js";
import { finishWattsSignIn } from "../watts/account/signin.js";
import type { Env } from "../types.js";
import { openSecret } from "../util.js";
import type { WattsLink } from "./links.js";

// exec: the request's context, for what may go on after the answer.
export const wattsLink = (env: Env, exec: any = null): WattsLink => ({
  signedIn: (athleteId, accessToken, scope) => saveAccountToken(env, athleteId, accessToken, scope),
  async garminKey(athleteId) {
    const rec = await readAccount(env, athleteId);
    if (!rec?.garminKey || String(rec.athleteId || athleteId) !== athleteId) return null;
    const garminKey = (await openSecret(env, rec.garminKey)) as string;
    return garminKey ? { garminKey, garminSavedAt: rec.garminSavedAt } : null;
  },
  garminOff: (athleteId) => garminOffFor(env, athleteId),
  finishSignIn: (done) => finishWattsSignIn(env, done, exec),
  report: (what, message) => report(env, what, new Error(message)),
  open: (sealed) =>
    Promise.all(
      sealed.map((v) =>
        openSecret(env, v)
          .then((x) => x as string)
          .catch(() => null),
      ),
    ),
});
