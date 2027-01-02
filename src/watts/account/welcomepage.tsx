// What someone sees before they're in: the home page for signed-out visitors (what Watts Next is, how to join, and
// Sign in), and the page while they wait for approval. Same look as the picture in shared links (link-preview.jpg).
// The app's own pictures come from the portfolio demo: scripts/welcome/shots.mjs.

import { MCP_URL, OLD_HOST } from "../../config.js";
import { ActRow, wattsPage } from "../ui/layout.js";
import { Film } from "./film.js";
import { maxRiders } from "./rider.js";
import { riderMailReady } from "../messages/mail.js";
import { intervalsOAuthReady } from "../../intervals/oauth.js";
import type { Child } from "../../jsx.js";
import type { Env } from "../../types.js";

// Browsers keep the pictures for good (public/_headers): raise this when they change.
const PICS_V = "?v=1";
const DEMO = `https://${OLD_HOST}/portfolio/watts-next/`;

export const LOGIN_ERRORS = {
  waiting: "Too many riders are waiting to be approved right now. Try again in a few days.",
  denied: "You didn't allow access on Intervals.icu, so you're not signed in.",
  failed: "Intervals.icu didn't complete the sign-in. Try again.",
};
export const TOKEN_ERR = "That token doesn't match.";

/** A picture of the app, 390 px wide at normal size, light or dark like the page. */
function Shot({ name, height, alt, lazy = true }: { name: string; height: number; alt: string; lazy?: boolean }) {
  const src = (mode: string) => `/watts-next/welcome/${name}-${mode}.webp${PICS_V}`;
  return (
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset={src("dark")} />
      <img src={src("light")} width="390" height={String(height)} alt={alt} loading={lazy ? "lazy" : undefined} />
    </picture>
  );
}

export const Brand = ({ base }: { base: string }) => (
  <a class="brand" href={`${base}/`}>
    <i></i>Watts Next
  </a>
);

/** foot: the picture is cut off below, so it stands on the frame's bottom edge. */
function Feature({
  title,
  children,
  shot,
  foot = false,
}: {
  title: string;
  children: Child;
  shot: Child;
  foot?: boolean;
}) {
  return (
    <li>
      <div class={foot ? "w-shot foot" : "w-shot"}>{shot}</div>
      <h3>{title}</h3>
      <p>{children}</p>
    </li>
  );
}

/** The way to the MCP: under the sign-in on wide screens; on phones below everything about Watts Next, so it isn't the
 *  first thing people meet. */
const McpRow = ({ where }: { where: "high" | "low" }) => (
  <a class={`w-other ${where}`} href={`${MCP_URL}/join`}>
    <img src={`${MCP_URL}/mark.svg`} width="40" height="40" alt="" />
    <span>
      <b>Only want your training in an AI chat?</b>
      <small>Use the MCP with Claude or ChatGPT instead. You need an invite code.</small>
    </span>
    <i aria-hidden="true">›</i>
  </a>
);

export const Foot = ({ base }: { base: string }) => (
  <footer class="w-foot">
    <span>You can delete your data in Settings at any time.</span>
    <span class="w-links">
      <a href={`${base}/terms`}>Terms of use</a>
      <a href={`${base}/privacy`}>Privacy policy</a>
    </span>
  </footer>
);

/** Next to every sign-in button: what signing in gives access to and what for, before Intervals.icu asks to allow it
 *  (its API terms want that). Agreeing comes right after, see consent.tsx. */
const SignInNote = ({ base }: { base: string }) => (
  <p class="w-fine">
    Signing in lets Watts Next read and change your training, sleep and recovery data on Intervals.icu, to plan your
    training. AI companies process some of it. You're asked to agree before it's used.{" "}
    <a href={`${base}/privacy`}>Privacy policy</a>
  </p>
);

// Everyone, the owner too, signs in with Intervals.icu (the owner is recognised by the account picked in settings,
// see isOwner). The admin token form isn't shown: it's only at <base>/?owner=1, as a fallback for the owner
// (or the only way in while no Intervals.icu app is set up).
export function loginPage(
  base: string,
  env: Env,
  err = "",
  status = 200,
  cookie: string | null = null,
  url: URL | null = null,
) {
  const oauth = intervalsOAuthReady(env);
  const showToken = !oauth || url?.searchParams.get("owner") === "1" || err === TOKEN_ERR;
  const signIn = oauth ? (
    <a class="btn w-go" href={`${base}/login/intervals`}>
      Sign in with Intervals.icu
    </a>
  ) : null;
  return wattsPage(
    base,
    "Know your next workout",
    <>
      <section class="w-hero">
        <div class="w-in">
          <div class="w-text">
            <Brand base={base} />
            <h1>
              Know your <em>next</em> workout
            </h1>
            <p class="w-lede">A cycling and running plan that adapts to you every morning.</p>
            {err ? (
              <p class="w-err" role="alert">
                {err}
              </p>
            ) : null}
            <div class="w-acts">
              {signIn}
              <a class="w-demo" href={DEMO}>
                Look around the demo
              </a>
            </div>
            {signIn ? <SignInNote base={base} /> : null}
            {showToken ? (
              <form class="card" method="post" action={`${base}/login`}>
                <label for="t" class="mt-0">
                  Admin token
                </label>
                <input
                  id="t"
                  name="token"
                  type="password"
                  autocomplete="current-password"
                  required
                  autofocus={!oauth}
                />
                <div class="mt-[14px]">
                  <button type="submit" class={oauth ? "ghost" : undefined}>
                    Sign in
                  </button>
                </div>
              </form>
            ) : null}
            <McpRow where="high" />
          </div>
          <div class="w-phone">
            <Shot
              name="today"
              height={800}
              lazy={false}
              alt="Today in Watts Next: ready to train, 84 out of 100, with a sweet spot ride planned and last night's sleep and recovery"
            />
          </div>
        </div>
      </section>
      <section class="w-sec">
        <h2>See it in 40 seconds</h2>
        <Film />
      </section>
      <section class="w-sec">
        <h2>From this morning to race day</h2>
        <ul class="w-feats">
          <Feature
            title="A plan built around your week"
            shot={
              <Shot
                name="plan"
                height={284}
                alt="A 19-week plan as bars, from base to taper, with race day at the end"
              />
            }
          >
            Pick a race or an FTP goal and the days you can train. If you slept badly, today can get easier. No goal?
            Get one suggestion a day.
          </Feature>
          <Feature
            foot
            title="Every ride looked back on"
            shot={
              <Shot
                name="after"
                height={340}
                alt="A finished ride drawn over its plan, scored 10 out of 10, with three moments marked"
              />
            }
          >
            Your ride is drawn over the plan and scored out of 10, with the moments that mattered marked on the graph.
          </Feature>
          <Feature
            foot
            title="A coach you can write to"
            shot={
              <Shot
                name="coach"
                height={330}
                alt="Asking the coach for a threshold run on Friday, and the run it built"
              />
            }
          >
            Short on time, away for the weekend, or want a run instead? Ask, look at what it suggests, and save it if
            you like it.
          </Feature>
          <Feature
            title="Strength and stretching too"
            shot={<Shot name="strength" height={336} alt="The 3D athlete doing a goblet squat with a dumbbell" />}
          >
            A 3D athlete shows you every move from any side, in sessions that fit the equipment you have.
          </Feature>
        </ul>
      </section>
      {oauth ? (
        <section class="w-sec">
          <h2>How to join</h2>
          <ol class="w-steps">
            <li>
              <b>Sign in with Intervals.icu</b>
              <span>
                Your rides, sleep and recovery come from there, and your workouts go on its calendar. New to it?{" "}
                <a href="https://intervals.icu">Make an account</a> and{" "}
                <a href={`${base}/connect`}>connect your devices</a> first.
              </span>
            </li>
            <li>
              <b>Wait to be let in</b>
              <span>
                There's room for {maxRiders(env)} riders, and each one is approved by hand.{" "}
                {riderMailReady(env) ? "You can get an email when you're in." : "Come back here to check."}
              </span>
            </li>
            <li>
              <b>Set your goal</b>
              <span>Choose your days and hours, and your first week is ready.</span>
            </li>
          </ol>
          {signIn}
          <SignInNote base={base} />
        </section>
      ) : null}
      <div class="w-sec w-low">
        <McpRow where="low" />
      </div>
      <Foot base={base} />
    </>,
    { status, headers: cookie ? { "set-cookie": cookie } : {}, welcome: true },
  );
}

// Signed in, not approved yet. mail: the address (from Intervals.icu, or one they typed) for the "You're in" email (bad: one that can't be right);
// null when that email isn't set up.
export function waitingPage(base: string, rec: any, mail: { email: string | null; bad?: string } | null = null) {
  const first = String(rec?.name || "")
    .trim()
    .split(/\s+/)[0];
  return wattsPage(
    base,
    "Waiting for approval",
    <>
      <section class="w-hero w-short">
        <div class="w-in">
          <div class="w-text">
            <Brand base={base} />
            <h1>Almost there{first ? `, ${first}` : ""}</h1>
            <p class="w-lede">You've asked to join. Watts Next opens here once you're approved.</p>
            <div class="w-acts">
              <a class="btn w-go" href={`${base}/`}>
                Check again
              </a>
            </div>
          </div>
        </div>
      </section>
      <section class="w-sec">
        {!mail ? null : mail.email ? (
          <div class="w-mail">
            <h2>We'll email you when you're in</h2>
            <details>
              <summary class="w-to">
                <b>{mail.email}</b>
                <span class="btn ghost small">Change</span>
              </summary>
              <form method="post" action={`${base}/notify`}>
                <div class="w-field">
                  <input
                    name="email"
                    type="email"
                    autocomplete="email"
                    maxlength={254}
                    required
                    value={mail.email}
                    aria-label="Email address"
                  />
                  <button type="submit">Save</button>
                </div>
              </form>
              <form method="post" action={`${base}/notify`}>
                <button class="w-no" type="submit" name="email" value="">
                  Don't email me
                </button>
              </form>
            </details>
            <p class="note">Only used for this. Watts Next deletes it afterwards.</p>
          </div>
        ) : (
          <form class="w-mail" method="post" action={`${base}/notify`}>
            <h2>
              <label for="email">Get an email when you're in</label>
            </h2>
            <div class="w-field">
              <input
                id="email"
                name="email"
                type="email"
                autocomplete="email"
                maxlength={254}
                required
                placeholder="you@example.com"
                value={mail.bad}
                aria-describedby="email-note"
                aria-invalid={mail.bad ? "true" : undefined}
              />
              <button type="submit">Email me</button>
            </div>
            <p class="note" id="email-note">
              {mail.bad ? <b class="w-bad">That doesn't look like an email address. </b> : null}
              Only used for this. Watts Next deletes it afterwards.
            </p>
          </form>
        )}
        <ol class="w-steps">
          <li class="w-ok">
            <b>Sign in with Intervals.icu</b>
            <span>Done. You'll stay signed in on this device.</span>
          </li>
          <li>
            <b>Wait to be let in</b>
            <span>
              Each rider is approved by hand, so it can take a while.{" "}
              {mail?.email ? "You can close this page." : "Come back to this page later."}
            </span>
          </li>
          <li class="later">
            <b>Set your goal</b>
            <span>Choose your days and hours, and your first week is ready.</span>
          </li>
        </ol>
        <div class="w-rows">
          <ActRow
            title="Connect your devices while you wait"
            sub="Garmin, Wahoo, Zwift, MyWhoosh and others, step by step."
            button="Show me how"
            href={`${base}/connect`}
          />
          <ActRow
            title="Look around"
            sub="The demo shows the whole app with a made-up rider."
            button="Open demo"
            href={DEMO}
          />
          <ActRow
            title="Sign out"
            sub="Your request stays, so you can sign in again later."
            button="Sign out"
            action={`${base}/logout`}
          />
          <ActRow
            title="Changed your mind?"
            sub="Deletes your request and everything Watts Next keeps about you."
            button="Delete"
            action={`${base}/settings/delete`}
          />
        </div>
      </section>
      <Foot base={base} />
    </>,
    { welcome: true },
  );
}
