// /garmin: a member adds or removes their own Garmin Personal API key. Their connector then gets the Garmin tools,
// which read only their own Garmin data with that key (see garminFor in users.ts).
// Members prove who they are by signing in with Intervals.icu; the key waits (encrypted, 15 minutes) in the
// sign-in state and is saved on the way back (finishGarminSignIn).

import { readForm } from "../../form.js";
import { APP_NAME } from "../../config.js";
import { garminExchange } from "../../garmin/api.js";
import { callbackUri, intervalsOAuthReady, startIntervalsSignIn } from "../../intervals/oauth.js";
import { GARMIN_OFF, garminOff, setGarminKey, tokenRenewed } from "../users.js";
import { openSecret, sealSecret } from "../../util.js";
import { GARMIN_CONSENT, page } from "../../pages/layout.js";
import type { Env } from "../../types.js";

// The key and consent fields, here and on the sign-in page (src/connector/oauth/authorize.tsx).
export const GarminFields = ({
  hint = "Keys expire after up to a year, then add the new one here.",
}: {
  hint?: string;
}) => (
  <>
    <label for="gkey">Garmin API key</label>
    <input id="gkey" name="gkey" type="password" autocomplete="off" />
    <div class="hint">
      Create one in{" "}
      <a href="https://connect.garmin.com/app/settings/personalApiToken" target="_blank" rel="noopener">
        Garmin Connect → Personal API
      </a>
      . {hint}
    </div>
    <label class="check">
      <input type="checkbox" name="consent" value="1" /> {GARMIN_CONSENT}
    </label>
  </>
);

// Checks the key someone typed, with Garmin too, before the sign-in round trip, so a bad key is reported right away.
// Returns { error }, or { sealed } to keep in the sign-in state and open with openGarmin on the way back.
export async function checkGarminForm(
  env: Env,
  form: FormData,
): Promise<{ error: string; sealed?: undefined } | { sealed: { key: string; token: string }; error?: undefined }> {
  if (form.get("consent") !== "1")
    return { error: "Please tick the box to confirm you understand how your key is used." };
  const key = String(form.get("gkey") || "").trim();
  if (!/^[\x21-\x7e]{8,1024}$/.test(key)) return { error: "Paste your Garmin API key." };
  try {
    const token = await garminExchange(key);
    return { sealed: { key: (await sealSecret(env, key))!, token: (await sealSecret(env, JSON.stringify(token)))! } };
  } catch (e: any) {
    return { error: e.message };
  }
}
export async function openGarmin(env: Env, sealed: any) {
  const key = await openSecret(env, sealed?.key).catch(() => null);
  const token = await openSecret(env, sealed?.token)
    .then((t: any) => JSON.parse(t))
    .catch(() => null);
  return key ? { key, token } : null;
}

// While members' keys are switched off, the page says so and keeps Remove. Its key form stays, folded away, for the owner,
// whose key still works: who it is shows once they've signed in.
async function garminForm(base: string, msg: string, ok: boolean, env: Env) {
  const ready = intervalsOAuthReady(env),
    off = await garminOff(env, "");
  const save = (
    <>
      <GarminFields />
      <button type="submit" name="action" value="save">
        Sign in with Intervals.icu and save
      </button>
      <div class="hint">Signing in shows it's you. Use the same Intervals.icu account as your connector.</div>
    </>
  );
  return page(
    "Garmin · " + APP_NAME,
    <>
      <h1>Add your Garmin data</h1>
      <p>
        Optional. Add your own Garmin Personal API key so Claude or ChatGPT can read Garmin data that Intervals.icu
        doesn't have: stress, Body Battery, and Garmin's own sleep and HRV detail. Your key is used only to read your
        own Garmin data. Read-only. It can't change anything in Garmin.
      </p>
      <p>
        Your rides, sleep, HRV and resting heart rate also come through Intervals.icu if you connect Garmin in
        Intervals.icu → Settings → Connections.
      </p>
      <div class="card">
        <form method="post" action={`${base}/garmin`}>
          {msg ? <p class={ok ? "ok" : "err"}>{msg}</p> : null}
          {ready ? (
            <>
              {off ? (
                <>
                  <p>
                    <b>{GARMIN_OFF}</b> A key you added before is kept but not used.
                  </p>
                  <details class="opt">
                    <summary>I run this connector</summary>
                    {save}
                  </details>
                </>
              ) : (
                save
              )}
              <details class="opt">
                <summary>Remove my Garmin key</summary>
                <button type="submit" name="action" value="remove" class="ghost" style="margin-top:12px" formnovalidate>
                  Sign in with Intervals.icu and remove
                </button>
              </details>
            </>
          ) : (
            <p class="err">Garmin keys can't be added here right now.</p>
          )}
        </form>
      </div>
    </>,
    { help: true },
  );
}

export async function handleGarminPage(request: Request, env: Env, base: string) {
  if (!env.USERS) return new Response("Not configured", { status: 503 });
  if (request.method === "GET") return garminForm(base, "", false, env);
  if (request.method !== "POST") return new Response("Method not allowed", { status: 405 });
  if (!intervalsOAuthReady(env)) return garminForm(base, "", false, env);
  const form = await readForm(request);
  const start = (payload: any) =>
    startIntervalsSignIn(env, callbackUri(request, base, env), { purpose: "garmin", ...payload });

  if (String(form.get("action")) === "remove") return start({ action: "remove" });

  const { error, sealed } = await checkGarminForm(env, form);
  return error ? garminForm(base, error, false, env) : start({ action: "save", ...sealed });
}

// Back from Intervals.icu (src/connector/pages/connect.ts): save or remove the key on the member who signed in.
export async function finishGarminSignIn(request: Request, env: Env, base: string, done: any) {
  if (done.error) return garminForm(base, done.error, false, env);
  // Signing in replaced the member's Intervals.icu token, so keep the new one (false: not a member).
  if (!(await tokenRenewed(env, done.athleteId, done.accessToken, done.scope))) {
    return garminForm(
      base,
      "That Intervals.icu account isn't a member yet. Join first with the invite code.",
      false,
      env,
    );
  }
  if (done.payload.action !== "remove" && (await garminOff(env, done.athleteId)))
    return garminForm(base, "Your key wasn't saved.", false, env);
  if (done.payload.action === "remove") {
    await setGarminKey(env, done.athleteId, null);
    return garminForm(base, "Your Garmin key was removed. Refresh the connector in Claude or ChatGPT.", true, env);
  }
  const mine = await openGarmin(env, done.payload);
  if (!mine || !(await setGarminKey(env, done.athleteId, mine.key, mine.token)))
    return garminForm(base, "Couldn't save the key. Try again.", false, env);
  return garminForm(
    base,
    `Garmin connected for ${done.name}. Refresh the connector in Claude or ChatGPT to see the Garmin tools.`,
    true,
    env,
  );
}
