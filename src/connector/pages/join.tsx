// /join: self-service sign-up, behind the invite code.
//
// Enter the invite code and press "Connect Intervals.icu": sign in on intervals.icu and allow the app; the member's
// record keeps the OAuth token (src/intervals/oauth.js). Then they add <base>/mcp to Claude or ChatGPT and sign in
// with Intervals.icu there too (src/connector/oauth/). There are no personal connector URLs and no API-key sign-up any more.
// Joining doesn't ask for a Garmin key: members add their own later at /garmin.

import { readForm } from "../../form.js";
import { APP_NAME, LOGO_URL, MCP_URL, OLD_HOST, WATTS_HOST } from "../../config.js";
import { callbackUri, intervalsOAuthReady, startIntervalsSignIn } from "../../intervals/oauth.js";
import { resourceOf } from "../oauth/common.js";
import { CHAT_CSS, CONNECTED_CSS, HERO_CSS, JOIN_CSS } from "../../styles/styles.gen.js";
import { timingSafeEqual } from "../../util.js";
import { ChatArt } from "../../pages/art.js";
import { Brand, HelpButton, page } from "../../pages/layout.js";
import type { Env } from "../../types.js";

// The way to Watts Next: under the form on wide screens; on phones below everything about the connector, so it isn't the
// first thing people meet.
const WattsRow = ({ where }: { where: string }) => (
  <a class={`other ${where}`} href={`https://${WATTS_HOST}/`}>
    <img src={LOGO_URL} width="40" height="40" alt="" />
    <span>
      <b>Want a full training plan?</b>
      <small>Try Watts Next. It adapts to you every morning. Each rider is approved by hand.</small>
    </span>
    <i aria-hidden="true">›</i>
  </a>
);

export function joinForm(base: string, error = "", env: Partial<Env> = {}) {
  const hero = (
    <header class="green hero">
      <div class="bar">
        <Brand />
        <HelpButton />
      </div>
      <div class="in cols">
        <div class="pitch">
          <h1>
            Your training, in your <em>chat</em>
          </h1>
          <p>
            Connect Intervals.icu to Claude or ChatGPT. Ask how your training is going, or send a photo of a workout and
            have it on your calendar.
          </p>
          <form class="signup" method="post" action={`${base}/join`}>
            {error ? (
              <p class="err" role="alert">
                {error}
              </p>
            ) : null}
            {intervalsOAuthReady(env) ? (
              <>
                <label for="invite">Invite code</label>
                <input id="invite" name="invite" autocomplete="off" autocapitalize="none" required />
                <button type="submit" name="via" value="intervals">
                  Connect Intervals.icu
                </button>
                <div class="hint">
                  You'll sign in on intervals.icu and allow this app to read your activities, wellness and settings and
                  to manage your planned workouts. You can disconnect it any time in Intervals.icu settings.
                </div>
              </>
            ) : (
              <p class="err">Sign-up isn't open right now.</p>
            )}
          </form>
          <WattsRow where="high" />
        </div>
        <ChatArt />
      </div>
    </header>
  );
  return page(
    "Join · " + APP_NAME,
    <>
      <h2>Things you can ask</h2>
      <ul class="three ask">
        <li>
          <q>How were my last 2 weeks?</q>
          <p>Your hours, hard days, and whether fitness and form are going up or down.</p>
        </li>
        <li>
          <q>Suggest tomorrow's ride</q>
          <p>Picked from your form, your recovery and what's already planned.</p>
        </li>
        <li>
          <q>Move Saturday's ride to Sunday</q>
          <p>You see the change first. It's saved when you say yes.</p>
        </li>
      </ul>
      <h2>How to join</h2>
      <ol class="three num">
        <li>
          <b>Connect Intervals.icu</b>
          <p>
            Enter the invite code you were given and sign in. New to it?{" "}
            <a href="https://intervals.icu" target="_blank" rel="noopener">
              Make a free account
            </a>{" "}
            first.
          </p>
        </li>
        <li>
          <b>Add it to Claude or ChatGPT</b>
          <p>The next page gives you one address to paste, and the steps for each app.</p>
        </li>
        <li>
          <b>Send your first message</b>
          <p>Saved workouts go on to Zwift, Garmin or Wahoo if you've connected them in Intervals.icu.</p>
        </li>
      </ol>
      <WattsRow where="card low" />
      <div class="foot">
        <p>
          Already joined? You don't need the code again: add <b>{MCP_URL}</b> in Claude or ChatGPT and sign in.
        </p>
        <p>
          <a href={`${base}/privacy`}>What is stored and who handles it</a>
        </p>
      </div>
    </>,
    { help: true, hero, share: true, css: CHAT_CSS + HERO_CSS + JOIN_CSS },
  );
}

const COPY_JS = `
(function () {
  var b = document.getElementById("copy");
  if (!navigator.clipboard) return;
  b.hidden = false;
  b.addEventListener("click", function () {
    navigator.clipboard.writeText(document.querySelector(".addr .url").textContent).then(function () {
      b.textContent = "Copied";
      setTimeout(function () {
        b.textContent = "Copy";
      }, 2000);
    });
  });
})();
`;

// The "You're in" page: the one connector URL everyone uses, and how to add it.
export function connectorPage(
  request: Request,
  base: string,
  { name, garmin = false, garminOff = false }: { name: string; garmin?: boolean; garminOff?: boolean },
) {
  const url = new URL(request.url).hostname === OLD_HOST ? MCP_URL : resourceOf(request.url, base); // new connections use the new address
  const hero = (
    <header class="green">
      <div class="bar">
        <Brand />
        <HelpButton />
      </div>
      <div class="in">
        <h1>You're in, {name}</h1>
        <p>Now add this address to Claude or ChatGPT. It's the same for everyone; signing in is what makes it yours.</p>
        <div class="addr">
          <span class="url">{url}</span>
          <button type="button" id="copy" hidden>
            Copy
          </button>
        </div>
      </div>
    </header>
  );
  return page(
    "Your connector · " + APP_NAME,
    <>
      <div class="apps">
        <section class="card">
          <h2>Claude</h2>
          <ol>
            <li>
              On{" "}
              <a href="https://claude.ai" target="_blank" rel="noopener">
                claude.ai
              </a>
              , open Settings → Connectors → <b>Add custom connector</b>.
            </li>
            <li>
              Name it <b>Intervals.icu</b>, paste the address, and save. Leave the OAuth fields empty.
            </li>
            <li>
              Press <b>Connect</b>, then <b>Sign in with Intervals.icu</b>.
            </li>
          </ol>
        </section>
        <section class="card">
          <h2>ChatGPT</h2>
          <ol>
            <li>
              On{" "}
              <a href="https://chatgpt.com" target="_blank" rel="noopener">
                chatgpt.com
              </a>{" "}
              in a web browser, open Settings → Plugins → Add → <b>Add custom MCP server</b>.
            </li>
            <li>
              Name it <b>Intervals.icu</b>, paste the address, choose <b>OAuth</b>, and save.
            </li>
            <li>
              Press <b>Sign in with Intervals.icu</b> when it asks.
            </li>
          </ol>
        </section>
      </div>
      <h2>Then</h2>
      <ul class="then">
        <li>
          In Intervals.icu Settings → Connections, connect <b>Garmin</b> (and Zwift or Wahoo if you use them). Your
          rides, sleep, HRV and resting heart rate then come in through Intervals.icu, and planned workouts go out to
          your devices.
        </li>
        <li>Send a photo of a workout and say which date you want it on.</li>
      </ul>
      {garminOff ? null : (
        <div class="card more">
          {garmin ? (
            <div>
              <h2>Garmin key</h2>
              <p>Your key was kept from before, so stress, Body Battery and detailed sleep still work.</p>
            </div>
          ) : (
            <div>
              <h2>
                Want more from Garmin? <span>Optional</span>
              </h2>
              <p>Stress, Body Battery and detailed sleep need your own Garmin key. You can add it any time.</p>
            </div>
          )}
          <a class="btn" href={`${base}/garmin`} target="_blank" rel="noopener">
            {garmin ? "Manage" : "Add key"}
          </a>
        </div>
      )}
    </>,
    { help: true, hero, css: CONNECTED_CSS, script: COPY_JS },
  );
}

export async function handleJoin(request: Request, env: Env, base: string) {
  if (!env.USERS || !env.INVITE_CODE) return new Response("Sign-up is not configured", { status: 503 });
  const read = request.method === "GET" || request.method === "HEAD"; // HEAD: apps that look at a link before showing it
  if (!read && request.method !== "POST") return new Response("Method not allowed", { status: 405 });
  if (read) return joinForm(base, "", env);

  const form = await readForm(request);
  const invite = String(form.get("invite") || "").trim();
  if (!timingSafeEqual(invite, env.INVITE_CODE)) return joinForm(base, "That invite code isn't right.", env);
  if (!intervalsOAuthReady(env)) return joinForm(base, "", env);
  return startIntervalsSignIn(env, callbackUri(request, base, env), { purpose: "join" });
}
