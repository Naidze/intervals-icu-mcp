# intervals-mcp (multi-user)

A remote MCP server on Cloudflare Workers that connects **Claude** or **ChatGPT** to your Intervals.icu account. It can read your training history, fitness, fatigue, form and wellness, answer questions about them, suggest workouts, and add workouts to your calendar, including straight from a photo of a gym whiteboard. Zwift, Garmin and Wahoo then sync planned workouts from each person's Intervals account.

Everyone adds the same connector URL, **`https://watts-next.cc/mcp`**, and signs in with Intervals.icu (OAuth); new members also give the invite code. The same URL works in both apps. On that domain everything below is under `/mcp` (`/mcp/join`, `/mcp/garmin`, `/mcp/admin`, ...). The earlier address `https://naidzinavicius.dev/intervals-mcp/mcp`, with its pages at `/intervals-mcp/...`, keeps working for everyone who connected there.

| Path | What it is |
| --- | --- |
| `/garmin` | Any member: add or remove your own Garmin key (Watts Next keeps its own, in its Settings); you sign in with Intervals.icu to show it's you. Your connector then gets the Garmin tools, reading only your own Garmin data. |
| `/join` | Sign-up page. Enter the invite code and press **Connect Intervals.icu**; the next page shows the connector URL and how to add it. The page has an **Instructions** button. |
| `/intervals/callback` | Where Intervals.icu sends people back after Connect Intervals.icu. See **Connect Intervals.icu** below. |
| `/mcp` | The connector, with OAuth sign-in (Sign in with Intervals.icu). See **Tools** and **OAuth** below. |
| `/mcp/<token>` | Retired personal connector URLs: answer 410 with how to switch to `/mcp`. |
| `/authorize`, `/token`, `/register`, `/.well-known/oauth-*` | The OAuth endpoints behind `/mcp`. |
| `/admin` | Admin page (needs `ADMIN_TOKEN`). Shows members with Remove buttons. |
| `/admin/users` | JSON endpoint behind the admin page (Bearer `ADMIN_TOKEN`). |

Personal `/mcp/<token>` URLs and API-key sign-in were removed (OAuth only). Members who joined with an API key keep their record and just sign in with Intervals.icu once. OAuth grants made earlier through the legacy single-user setup (`PATH_TOKEN` + `INTERVALS_API_KEY`) keep working until they expire.

## Tools

| Tool | What it does |
| --- | --- |
| `create_workout` | Adds or replaces a planned workout. |
| `update_workout` | Changes a planned workout: moves its date, renames it, replaces its steps, or changes its type. Only fields you pass change. |
| `delete_workout` | Deletes a planned workout. |
| `get_training_overview` | One call for suggestions: FTP and zones, the last N days of activities (default 14), the 6-week fitness/fatigue/form trend, and the next 7 days of plans. |
| `get_athlete` | Profile and per-sport settings: FTP, indoor FTP, LTHR, max HR, power and HR zones. |
| `list_activities` | Activity history. `list` gives one line per activity (up to 120 days). `weekly` gives one line per week (up to about 3 years). Optional `type` filter. |
| `get_activity` | One activity in detail: description, interval summary, time in power and HR zones, every interval (power, HR, cadence, zone, decoupling), and every other stored field (device, calories, temperature, …). |
| `get_wellness` | Daily fitness (CTL), fatigue (ATL), form and ramp rate, plus **every** wellness value recorded that day: HRV, resting HR, sleep, weight, readiness, VO2max, SpO2, respiration, steps, body fat, blood pressure, feel scores, notes. Up to 1 year. |
| `query_intervals` | Read-only escape hatch. Gets any Intervals.icu API path under `/athlete/0` or `/activity/<id>` and returns raw JSON, truncated at about 60k characters. Covers power curves, second-by-second streams, and single raw records. |
| `list_events` | Planned events in a date range. Each line ends with the event id used by `update_workout` and `delete_workout`. |
| `add_calendar_entry` | Adds a note, a race (A/B/C) or a sick, injured or holiday day or period. |
| `update_calendar_entry` | Changes a note, race or sick/injured/holiday entry (dates, title, text). Never a workout. |
| `delete_calendar_entry` | Deletes a note, race or sick/injured/holiday entry. Never a workout. |
| `update_activity` | Edits a finished activity: name, description, feel (1-5), RPE (1-10), and/or adds a comment. |
| `log_wellness` | Saves how you feel (soreness, fatigue, stress, mood, motivation, injury, sleep quality, 1-4) and nutrition for a day. Never touches device data. |
| `get_workout_library` | Your saved library workouts by folder (and plans), optionally with their steps. |
| `save_workout_to_library` | Saves a workout to a library folder. Same format and run HR/pace rules as `create_workout`. |

All read tools are marked read-only, so ChatGPT doesn't ask for approval to read. Only the write tools change anything. Their descriptions tell the AI to show what will change and wait for a yes. `update_workout` and `delete_workout` only touch **planned workouts**; `update_calendar_entry` and `delete_calendar_entry` only touch notes, races and sick/injured/holiday entries. No tool deletes a completed activity.

Sign-in asks for activity, wellness, calendar, settings and library write access, so every member can use every tool. A member whose Intervals.icu token was granted before that (activity and wellness read only) gets a message to reconnect for `update_activity`, `log_wellness` and the library tools; signing in with Intervals.icu again fixes it.

When a workout saved by the connector is moved to another date, it gets a new internal id, so a later `create_workout` for its old date won't overwrite it. Output is compact text with one line per item, so long histories fit in the chat.

The AI gets two instruction texts, kept in `src/texts.ts`:
- **Reading photos** (`GUIDE`): the shorthand and zone mapping for whiteboards.
- **Suggesting workouts** (`COACH`): how to read fitness, fatigue, form, sessions and wellness, answer common questions, keep hard days apart, and only save a workout after the user says yes.

Both are sent as the connector's instructions. The coaching text is also included in `get_training_overview`'s description, for apps that ignore server instructions.

## Connect Intervals.icu (OAuth)

Members sign in on intervals.icu and allow the app. It's the only way in: API-key sign-up and personal URLs were removed. It uses the same Intervals.icu app as Watts Next's webhook.

- **Setup:** on intervals.icu, open the app's **Manage App** page and add the redirect URIs `https://watts-next.cc/mcp/intervals/callback` and `https://naidzinavicius.dev/intervals-mcp/intervals/callback` (the earlier address; Watts Next has its own two, see **Own domain** below). The Worker reads `INTERVALS_CLIENT_ID` and `INTERVALS_CLIENT_SECRET` (Cloudflare secrets). Until both are set, nobody can join or sign in. `INTERVALS_REDIRECT_URI` overrides the second one, never the one on watts-next.cc.
- **Scopes asked for:** `ACTIVITY:WRITE,WELLNESS:WRITE,CALENDAR:WRITE,SETTINGS:WRITE,LIBRARY:WRITE`. That covers reading and editing activities, reading and logging wellness, FTP and zones, planned workouts and calendar entries, the workout library, and (Watts Next) updating FTP and LTHR from Garmin when the rider asks. WRITE includes READ. Tokens granted earlier keep their old, narrower scope until the member signs in again.
- **Flow:** authorization code with PKCE (S256). The state lives in KV for 15 minutes (`ioauth:<sha256(state)>`), and each one works once. Intervals.icu returns a Bearer token that doesn't expire. The Worker looks up the athlete with `/athlete/0`, so the member gets the same id (`i12345`) whether they used a key or OAuth. The token is stored on the member's record as `accessToken`, and every Intervals.icu call uses `Authorization: Bearer <token>`.
- **On `/join`:** the invite code is still required. Joining again replaces the old credential (a saved Garmin key is kept). The page after shows the `/mcp` URL and how to add it.
- **On the OAuth sign-in page** (when Claude or ChatGPT connects to `/mcp`): **Sign in with Intervals.icu** works for members, and for new people too when they give the invite code first.
- **Old API-key members:** their record keeps working with the stored key until they sign in with Intervals.icu, which adds a token that is used from then on.
- **Revoked access:** if a member disconnects the app in Intervals.icu, tools answer with a message to connect again.
- **Watts Next:** Connect in `/watts-next/settings` now asks for the same scopes, because authorising again replaces the athlete's token on Intervals.icu. The new token is saved on both sides (`src/bridge/links.ts`).

## Garmin Connect (each member's own key)

Garmin's Personal API key is for its owner's own use, so every key here is used only by the member who saved it, to read their own Garmin data. One member's key never serves another member. Everyone can also connect Garmin in **Intervals.icu → Settings → Connections**, so their rides, sleep, HRV and resting heart rate come in through Intervals.icu.

The connector and Watts Next keep separate Garmin keys. To use Garmin in both, add your key in both; saving, replacing or removing it in one changes nothing in the other. (Keys saved before 23 December 2026 were shared. They're copied over once, so nobody has to add theirs again.)

Any member can add their own [Garmin Connect Personal API](https://developer.garmin.com/gc-developer-program/personal/personal-faq/) key (create one at [connect.garmin.com/app/settings/personalApiToken](https://connect.garmin.com/app/settings/personalApiToken)), so Claude or ChatGPT can also read Garmin data that Intervals.icu doesn't have.

- **Connector members** (the owner too) add, replace or remove their key at **`/garmin`** by signing in with Intervals.icu (it proves who they are), after ticking the consent box. It's kept on their member record. Joining again keeps it. The join form doesn't ask for a Garmin key.
- **Watts Next** (the owner and riders): add, replace or remove the key under **Garmin** in Watts Next Settings; riders tick a consent box. It's kept on their Watts Next record (`watts:rider:<athleteId>`), and signing in again keeps it. Removing a rider, or Delete my data, deletes it. Garmin's Body Battery and sleep score feed the daily readiness.
- **Connector Garmin tools:** a member with a key gets the 5 `garmin_*` tools (`garminFor` in `src/users.ts`), which read only with that key. Members without a key see just the Intervals.icu tools. The cached Garmin token is per athlete and side (`garmin_token:<athleteId>`, `watts_garmin_token:<athleteId>` for Watts Next).
- **Switching riders' keys off:** Watts Next Settings, Owner, **Riders' Garmin keys** (`src/watts/garminoff.tsx`, `watts:garmin-off`). While it's off only the owner's key is used, in Watts Next and in the connector (which asks over the link, `garminOff`), and no new ones are taken. Riders see a notice and get Intervals.icu's numbers. Saved keys are kept and work again once it's back on; riders can still remove theirs.
- **Encryption at rest:** set a `CREDENTIALS_KEY` secret in Cloudflare (any long random string) and every stored credential (Intervals.icu API keys and OAuth tokens on member and rider records, and Garmin keys) is saved AES-GCM encrypted (`enc:v1:…`). Without the secret nothing is saved: signing in and adding a key fail with an error. Records saved before the secret was set are encrypted the first time they're read. Don't change or delete the secret afterwards: encrypted records stop working, and members and riders have to sign in (or add their Garmin key) again.
- **Backup for Intervals.icu (Watts Next):** if Intervals.icu leaves out Garmin data (activities as stubs without time or load, or a day without HRV, resting HR or sleep while Garmin has them), Watts Next fills the gaps from the rider's Garmin key (`src/watts/garminfill.ts`). Intervals.icu's own values are never overwritten. Normally this costs no extra requests; HRV and the activity list are fetched from Garmin only when missing.
- **Admin:** the `/admin` members list shows who has Garmin connected. Connector keys are managed at `/garmin`.

Only that member's connector gets five extra read-only tools:

| Tool | What it does |
| --- | --- |
| `garmin_daily` | Daily summary, stress, Body Battery, sleep totals and overnight HRV for up to 28 days. |
| `garmin_sleep` | One night combined: totals and scores (stage minutes, sleep score, SpO2, respiration, average sleep stress, sleep need), heart rate across the sleep window (every ~2 min), and Body Battery points plus the sleep charge. Garmin's Personal API has **no sleep-stage timeline or stress timeline**, so there's no true hypnogram. |
| `garmin_activities` | Garmin's activity list for a date range, with training effect, load and zones (up to 100 per call). |
| `garmin_activity` | One Garmin activity in detail. |
| `garmin_query` | GETs any Personal API path (`/<name>-service/...`). File downloads are blocked. |

How it works:
- **Checking keys:** a key is checked with Garmin before it's saved.
- **Storage:** a member's key is stored in their own user record and is never shown back.
- **Token handling:** the Worker swaps each key for a 24-hour token, caches it per member (`garmin_token:<athleteId>`), and renews it automatically. Removing a member deletes their token.
- **Output:** responses are Garmin's own JSON, trimmed. Empty fields are dropped. Long time series follow a `samples` setting on each Garmin tool:
  - `"none"` gives a count only. This is the default for the 28-day `garmin_daily`.
  - A number thins the series evenly to that many points, keeping the first and last. The default is 500 for `garmin_sleep` and 200 for `garmin_activity` and `garmin_query`.
  - `"all"` passes everything through.

  Output is still cut at about 60,000 characters.
- **Not in the Personal API:** VO2max, training readiness, training status and race predictions return 404. Writing, such as sending workouts to the watch, isn't possible.
- **Garmin's terms:** they say a Personal API key is for its owner's own use. The `/garmin` page requires each member to confirm they understand that this shared service stores and uses their key, and that Garmin could revoke it.

## OAuth

`https://watts-next.cc/mcp` (also `https://naidzinavicius.dev/intervals-mcp/mcp` and `<worker>.workers.dev/mcp`) follows the [MCP authorization spec](https://modelcontextprotocol.io/specification/2025-06-18/basic/authorization). An app that supports it (Claude custom connectors, ChatGPT, MCP Inspector, Cursor, …) can be given that one URL; it registers itself, opens a sign-in page, and gets its own tokens. It's the only connector URL: the old personal `/mcp/<token>` URLs answer `410` with a message to switch.

- **Sign-in page** (`/authorize`): the member presses **Sign in with Intervals.icu** (see **Connect Intervals.icu**). Someone who isn't a member yet adds the invite code there and is signed up (they show up in `/admin`). Anyone can also add their own Garmin key on that page, with the same check and consent box as `/garmin`; left empty, a saved key stays.
- **Discovery:** an unauthenticated request to `/mcp` gets `401` with `WWW-Authenticate: Bearer resource_metadata="…/.well-known/oauth-protected-resource"`. Protected-resource metadata (RFC 9728) and authorization-server metadata (RFC 8414) are served under the `/intervals-mcp` prefix and at the root, path-inserted URLs (`/.well-known/oauth-protected-resource/intervals-mcp/mcp`, `/.well-known/oauth-authorization-server/intervals-mcp`). The root ones need the two extra routes in `wrangler.toml`. On watts-next.cc, the issuer is `https://watts-next.cc/mcp` and its endpoints are `/mcp/authorize`, `/mcp/token` and `/mcp/register`, so they can't clash with Watts Next's pages (`connectorRoute` in `src/address.ts`).
- **Clients:** dynamic client registration (RFC 7591), public clients only (`token_endpoint_auth_method: none`). Redirect URIs must be https, http loopback, or an app scheme.
- **Flow:** authorization code with PKCE (S256 only, required). Codes last 10 minutes and are single use. Access tokens last 1 hour, refresh tokens 90 days and are rotated on every use. Tokens are bound to the `/mcp` URL they were issued for (RFC 8707 `resource`).
- **Members:** tokens point at the athlete, so re-joining keeps OAuth connections working. Removing a member in `/admin` cuts off their tokens. Codes and tokens are stored only as SHA-256 hashes (`oauth_code:`, `oauth_at:`, `oauth_rt:`; clients under `oauth_client:`).
- **CORS** is open on `/mcp` and the OAuth endpoints so browser-based clients work.

## Earlier address: naidzinavicius.dev/intervals-mcp

The Worker also answers at **`https://naidzinavicius.dev/intervals-mcp/...`** and at the old `*.workers.dev` address. Any other path on the domain stays on GitHub Pages.

- `wrangler.toml` holds the route `naidzinavicius.dev/intervals-mcp*` and `workers_dev = true`, so a Git deploy sets both up. The domain's DNS must be on Cloudflare.
- The code strips an optional `/intervals-mcp` prefix (`BASE_PATH` in `src/config.ts`). Every link it generates (join form, the connector URL, admin calls) keeps whichever address the request came in on.
- Sign-ups through `naidzinavicius.dev/intervals-mcp/join` are shown the new address, `https://watts-next.cc/mcp`. OAuth tokens are bound to the address they were issued for.

Pages:

| What | URL |
| --- | --- |
| Join | `https://watts-next.cc/mcp/join` |
| Admin | `https://watts-next.cc/mcp/admin` |

## Auto-deploy from GitHub

Every push to `main` runs the tests and then deploys, using Cloudflare **Workers Builds**. No Cloudflare keys are stored in GitHub. A separate GitHub Action also runs the tests on every push and pull request.

**One-time setup**

1. **Check the KV ID in `wrangler.toml`.** The `[[kv_namespaces]]` block already holds the ID of the `intervals-users` namespace. If you deploy to your own Cloudflare account, replace it with your namespace's ID, found under *Storage & Databases → KV → intervals-users* (the ID column), and push the change.
   This matters because a Git deploy uses `wrangler.toml` as the source of truth for bindings, so a missing or wrong ID would remove or misdirect the `USERS` binding.
2. **Check the Worker name.** It must match `name` in `wrangler.toml` (`watts-next`). If you named the Worker something else, change it in the file.
3. **Connect the repo.** In Cloudflare, open *Workers & Pages → watts-next → Settings → Builds → Connect*, then pick GitHub and `Naidze/intervals-icu-mcp`. Set:
   - **Branch:** `main`
   - **Build command:** `npm test`
   - **Deploy command:** `npx wrangler deploy`
   - **Root directory:** leave empty
4. **Push a commit.** Then watch the build under *Settings → Builds* or the Worker's **Deployments** tab.

Secrets (`INVITE_CODE`, `ADMIN_TOKEN`, `PATH_TOKEN`, `INTERVALS_API_KEY`, `INTERVALS_CLIENT_ID`, `INTERVALS_CLIENT_SECRET`) stay in Cloudflare. Deploys keep them, and they never go in the repo.

**Day to day**: edit, run `npm test` locally, commit, then push to `main` and it's live about a minute later. If the tests fail, nothing is deployed.

### Two Workers

Watts Next is the Worker `watts-next` (`wrangler.toml`) and the connector is `intervals-mcp` (`wrangler.mcp.toml`), both from this repo. They reach each other only through service bindings, which aren't on the internet, and only for what `src/bridge/links.ts` lists. Each has its own secrets, `CREDENTIALS_KEY` included.

Each address goes straight to the Worker it belongs to (the routes in both files). A connector request that still reaches `watts-next` is passed on, and the other way round. `/status` at `intervals-mcp`'s workers.dev address says whether its secrets are in place and whether it reaches `watts-next`.

`intervals-mcp` is built like `watts-next` (above), with the deploy command `npx wrangler deploy -c wrangler.mcp.toml` and no builds for other branches. Its secrets are listed at the end of `wrangler.mcp.toml`.

Sign-ins stored before the split were encrypted with the key both sides shared. Each is handed over to the connector's own key the first time it's used (`handover` in `src/users.ts`), so `watts-next` must keep its `CREDENTIALS_KEY`.

**Local dev**: run `npm install`, copy `.dev.vars.example` to `.dev.vars`, then run `npm run dev`.

## First-time setup in the Cloudflare dashboard (if not done yet)

1. **Create a KV namespace.** Go to *Storage & Databases → KV → Create* and name it `intervals-users`.
2. **Bind it to the Worker.** Open the Worker, go to *Settings → Bindings → Add → KV namespace*, set the variable name to **`USERS`**, and pick `intervals-users`.
3. **Add two secrets.** Go to *Settings → Variables and Secrets → Add*, choose type **Secret**, and add:
   - `INVITE_CODE`: the code you'll share with friends.
   - `ADMIN_TOKEN`: a long random string, just for you.
4. **Deploy the code.** Push to `main` (see *Auto-deploy from GitHub* above) or run `npx wrangler deploy`. The code is split over several files in `src/`, so pasting it into *Edit code* no longer works.
5. **Check it.** Open `https://intervals-mcp.<you>.workers.dev/join` and you should see the sign-up form.

<details><summary>Using wrangler instead</summary>

```bash
npx wrangler kv namespace create USERS    # paste the printed binding into wrangler.toml
npx wrangler secret put INVITE_CODE
npx wrangler secret put ADMIN_TOKEN
npx wrangler deploy
```
</details>

## Invite friends

Send them the join link and the invite code. Everything else is in the **Instructions** dialog on the join page. `FRIENDS.md` is a copy of that text, if you'd rather send it as a file.

## Admin page

Open `https://intervals-mcp.<you>.workers.dev/admin` on any device and paste your `ADMIN_TOKEN`. The token is kept only in that tab.

- **Members:** everyone who has joined. Tap **Remove** twice to revoke someone's URL immediately.

The AI instructions and the friend instructions are edited in the code (`src/texts.ts`) and go live with the next deploy. If you change the friend instructions, change `FRIENDS.md` too.

Using curl instead:

```bash
W=https://intervals-mcp.<you>.workers.dev; A="Authorization: Bearer $ADMIN_TOKEN"
curl -s $W/admin/users -H "$A"                                        # list members
curl -s -X DELETE $W/admin/users/<athleteId> -H "$A"                 # remove a member
```

To stop new sign-ups, change or delete the `INVITE_CODE` secret.

## Watts Next, the training coach: watts-next.cc

Watts Next is a training coach in the same Worker (the app name in page titles, the header and the home-screen app; its address is [watts-next.cc](https://watts-next.cc); paths below are written as on the shared addresses, `/watts-next/...`, and have no prefix there), for you and the riders you let in. Everyone signs in with Intervals.icu, you too (recognised as the owner by the account picked in Settings or `OWNER_ATHLETE_ID`); the `ADMIN_TOKEN` form is only at `/watts-next/?owner=1`, as a fallback; a session cookie keeps you signed in on that device for 90 days (KV keeps only its hash, under `watts:sid:*`).

- **Other riders:** anyone with an Intervals.icu account presses **Sign in with Intervals.icu** (no need to join the connector: Watts Next keeps their access in `watts:rider:<athleteId>`; a connector member's stored token is updated too, since signing in replaces it) (`/watts-next/login/intervals`; Intervals.icu sends them back to `watts-next.cc/intervals/callback`, handled in `src/watts/signin.ts`; from the shared addresses it goes through the connector's `/intervals-mcp/intervals/callback`). They then wait on an "Almost there" page until you approve them under **Riders** in Settings (Approve, Decline, Remove; Remove asks first and wants the rider's name typed, `src/watts/removerider.tsx`). Up to 10 riders (`WATTS_MAX_RIDERS` variable to change it), and at most 20 waiting. The list is one KV record, `watts:riders`. Each rider has their own plan, chat, check-ins and ride graphs under `watts:u:<athleteId>:*` (`src/watts/rider.ts` rewrites the usual `watts:*` keys per request, so the rest of the code doesn't change); your own data stays on the original keys. Riders' Settings only have Sign out and **Delete my Watts Next data**. The account picker, Riders, instant updates and Garmin are yours only. To share the free tiers, each rider has 15 coach messages and 3 AI-built plans a day (`AI_LIMITS`); the morning run does your plan, then up to 4 riders who opened Watts Next in the last two weeks (a Free-plan run may make only 50 requests); anyone else is updated when they open Today. The webhook updates any approved rider's plan when their ride arrives (they authorised the same Intervals.icu app when signing in).

- **Plan:** set a goal (an event with its date and kind: gran fondo, road race, criterium, hill climb or time trial; or raise FTP, general fitness, aerobic base, lose weight, climb better, sprint faster), the time you have on each weekday and your experience. You get a plan in phases (base, build, peak, and a taper before an event) with a lighter week every 4th week, built from the workout library. Each goal has its own profile in `src/watts/methods.ts` (phase split, key sessions per phase, hard-day limits, intensity spread, long-ride length, signature workouts, tests), distilled from well-known plans and methods: see [docs/training-plans.md](docs/training-plans.md). Up to 6 hours a week counts as time-crunched and gets two key sessions even on three days. The AI coach's plan rules come from the same profiles (`rulesPrompt`). The next 14 days go to your Intervals.icu calendar as planned workouts (`external_id` `watts-plan-<date>`, so syncing again replaces them). A new plan or ending the plan removes the old plan's upcoming workouts. The plan is stored in KV as `watts:plan`.
- **AI-built plan (optional):** with an AI available (Workers AI, or your own Anthropic key), the goal form asks who builds the plan: the training rules (default) or the AI coach. With the AI coach, the rules still lay out the weeks (phases, recovery weeks, riding days and their minutes), and one AI call picks a library workout for every riding day (`src/watts/aiplan.ts`), with the rules in its prompt: library ids only, fits the day's time, a per-week limit on hard rides, no hard rides back to back (also Sunday then Monday), none on or the day after a strength day, about 80% easy, a rising difficulty per phase. Each day in the prompt carries its limits (most minutes, "easy only" on and after strength days). Every week it returns is checked against those rules. Weeks that fail are asked for once more with the broken rule named; small slips left after that (a workout too long, a hard ride on an easy-only day, one hard ride too many) are fixed in place with a shorter ride of the same kind or an easy ride; a week that still fails keeps the rules' workouts, and an unreadable answer leaves the whole rules plan. The Plan page lists which weeks were adjusted or fell back, and why. Weeks that pass but are weaker than they should be also get the second ask: fewer key sessions than a Build or Peak week allows (`keyTarget`), an easy day that leaves most of its time unused (easy days aim for the day's time, up to 90 min, or 60 after a hard ride or strength; recovery and taper weeks may stay short), or the same workout on the same weekday three weeks running (`softProblem`). What's left after that is touched up when it keeps every rule (`polishWeek`): short easy rides get the day's time, rotating through the goal's endurance variations, and a three-week repeat becomes another workout of the same kind; a week is never dropped for these. Change your week asks the AI again for an AI-built plan (`plan.builder`).
- **AI daily adjustments (optional):** on by default for an AI-built plan, and switchable on the Plan page for any plan (`plan.aiDaily`, `POST /watts-next/plan/daily`). In the daily run, after rides are marked done and runs counted, one AI call (`src/watts/aidaily.ts`) gets the plan context, readiness and its reasons, the check-in and the library, and returns a note for Today plus up to a few changes (swap, move, skip, or restore an eased ride) from today to 6 days ahead. Each change goes through the same functions as the buttons and is undone if it adds a rule problem (hard rides back to back, a hard ride on or after a strength day, longer than the day's time, two rides a day). When readiness says rest, today never stays hard. If the AI can't answer, the rules adapt as before, and Today says which one decided.
- **Workouts:** a library of 211 structured workouts (recovery to sprints, plus FTP tests; filter by type and length), each with a zone-coloured power graph in watts from your FTP, and a button that sends it to your Intervals.icu calendar. A **Running** tab has 39 structured runs (`src/watts/runs.ts`: recovery, easy, long, steady, threshold, VO2max, speed, a threshold test) in % of threshold pace (as speed, the way Intervals.icu reads `80% Pace`), shown in min/km with about how far each rep comes to. Any run can go on any day of the plan (a run on a cycling plan is done by a run that day, and isn't counted again as an unplanned run). Runs go to Intervals.icu as `Run` with pace ranges in min/km, or as `% Pace` when no threshold pace is known. The threshold pace comes from your Intervals.icu Run settings, else from Watts Next settings (a pace, or worked out from a recent race with Riegel's formula; KV `watts:runpace`). Runs can be set by heart rate instead (Settings, Running, Run targets; KV `watts:runby`): steps go as `% LTHR` ranges, mapped from % of threshold pace along Friel's zones (threshold reps at about 96-99% LTHR), shown in bpm from the LTHR in the Intervals.icu run settings (needed for this). Reps under 2 minutes keep their pace target.
- **Settings:** with `OWNER_ATHLETE_ID` set, shows your account (name, athlete id, FTP) with Sign out. Without it, pick which Intervals.icu account to train with: the original setup's key or one of the members (with nothing picked, the original setup's key is used).
- **Routes:** watts-next.cc (next point), and its old address `naidzinavicius.dev/watts-next` and `naidzinavicius.dev/watts-next/*`, all in `wrangler.toml`. It also answers at `<worker>/watts-next` and `<worker>/intervals-mcp/watts-next`.
- **Own domain, watts-next.cc:** there Watts Next is at the root (`src/address.ts`); `www.watts-next.cc`, `wattsnext.cc` and `www.wattsnext.cc` send people to the same page on it. The Intervals.icu app needs two redirect URLs for it: `https://watts-next.cc/intervals/callback` (riders signing in) and `https://watts-next.cc/settings/connected` (instant updates). With the variable `WATTS_MOVED = "1"`, pages at `naidzinavicius.dev/watts-next` send people there too, while the webhook, the service worker and the icons keep answering at the old address for apps already on a home screen. Cookies, home-screen apps and notifications belong to an address, so riders sign in, add the app and turn notifications on once more. The connector is at `watts-next.cc/mcp`, with its own sign-in: connecting it doesn't sign anyone in to Watts Next, and leaving one leaves the other alone. Disconnecting the app in Intervals.icu ends both, since they share it. And `<worker>.workers.dev/watts-next` always works.
- **Strength days:** pick the days you do strength training (planned outside Watts Next, by you or a coach) (in the goal form or later under Change your week on the Plan page). No key ride goes on a strength day or the day after when the week allows it, rides on strength days stay at most an hour and easy, a key session is never moved onto or right after one, and a WeightTraining activity yesterday lowers readiness. The coach doesn't plan the strength sessions themselves. For a one-off, a day's page has **Make this a strength day** (also a coach-chat tool): the ride there comes off the plan and Intervals.icu, a hard ride the next day is eased, a displaced key ride moves to a free easy day that week when one fits, and undo brings the ride back (`plan.strengthDates`).
- **Days off:** every week keeps at least one full day with no ride and no strength session, two in recovery weeks. When your riding and strength days leave fewer, the riding day with the least time comes off (never the long ride's day or a ride on a strength day; preferring the day after a strength day or the long ride; at least 2 riding days stay) (`restDays` in `plan.js`). The AI-built plan gets the same days off and is told about them.
- **Change your usual week:** new riding or strength days rebuild the plan from today with the same goal and phases; past rides stay.
- **Season simulator:** `/watts-next/plan/whatif` (`season.ts`, `seasonpage.tsx`) shows what a change does to fitness and form on race day: time off, skipping this week, one more ride a week, or other hours for some weeks or the whole plan. The change is made on a copy of the plan with the training rules (no AI), and Apply makes the same change to the real one, so the preview is what you get. Only the weeks it touches are rebuilt; after a week or more off, the first 3 days back are easy. Time off is kept in `plan.timeOff` (a new usual week is planned around it) and can be cancelled; the last change can be undone for 7 days (`plan.simUndo`).
- **Athlete profile:** `/watts-next/profile` (`profile.ts`, `runprofile.ts`, `profilepage.tsx`) has a Cycling and a Running side and opens on the plan's sport. Cycling compares the best power of the last half year, 5 s to 1 h, with the typical share of FTP and then with the rider's own middle, and names strengths and the weak spot. Running does the same with the best times from 400 m to the half marathon, against Daniels and Gilbert's formula for a runner of the same level, and estimates 5 km, 10 km and half marathon times. Lengths without an all-out effort count as not tested (easy runs, or a stretch that was only part of a longer race). "Add to my plan" swaps a key ride (or run, on a running plan) for one that trains the weak spot every second or third week of load (`plan.focus`, `applyFocus` in `plan.ts`); "Take them out" puts the rides back. A new plan does it by itself when the goal needs it. The page reads Intervals.icu once per visit and saves nothing.
- **This week only:** `/watts-next/plan/thisweek` sets the riding time for each day left in the current week (or no ride), without changing your usual week or strength days (`week.days`, read through `daysOfWeek` and `minutesOn` in `plan.js`). The rest of the week is rebuilt by the rules (`rebuildWeek`), or by the AI for this week alone on an AI-built plan; done rides stay, rides on days that lost their time leave Intervals.icu, and the daily adjustments use the week's own time. Back to my usual week undoes it, and changing the usual week replaces it.
- **Daily adaptation:** each morning, once last night's data is in (the Intervals.icu webhook WELLNESS_UPDATED, or the hourly check for messages), on the first visit of the day, or from 10:00 the rider's time without that data (cron at :20), it reads Intervals.icu wellness (HRV and resting HR against your 28-day norm, sleep, soreness, fatigue, form) and, with a Garmin key, Body Battery and sleep score, plus your check-in on the Today page (how you feel, sick or injured). That gives a readiness score: ready, ease (an easier version of the key session) or recover (a day off: today's ride comes off, with the key session moved to a free easy day later in the week if one fits; a good check-in later the same day brings it back). Rides you did mark sessions done or missed; a big unplanned ride makes the next hard day easy; the RPE you give a ride nudges the next key sessions easier or harder. Without the webhook, opening Today, Plan or Progress later in the day looks for new rides on the last three days (at most every 3 minutes, only while a session is still open) and marks them done. Changes are listed on the Plan page and synced to Intervals.icu (only new or changed days, so your own edits there stay; Sync now pushes all).
- **Your own changes:** tap any day (Today page week strip or the Plan page) to move the ride to another day in the next two weeks (it swaps with a ride already there), swap it for a similar, shorter, easier or harder workout or an easy ride, skip it, or bring a skipped ride back. Any library workout can go on any day with "Put on my plan". Days left empty lose their calendar workout on the next sync.
- **Progress:** rides done against due (a ride you skip yourself counts as missed; a rest day the coach gives you for low readiness or illness isn't due and shows apart), hours ridden, fitness (CTL) and FTP since the plan started, a fitness/fatigue/form chart, and planned against actual weekly load.
- **Chart labels:** hover (or tap on a phone) any chart for its values at that point: Progress charts, workout graphs (time, step, planned watts and %), a ride over its plan (also your power and heart rate) and a strength session's heart rate. The script loads only on pages with a chart.
- **TSS:** every planned workout shows its target TSS (Today, day page, Plan rows, library, week totals) and every finished ride its TSS from Intervals.icu (power-based; heart-rate estimate without power). Strength shows a heart-rate load. A "What is TSS?" note on Today and the day page explains it (hours × IF² × 100, IF = normalised power ÷ FTP).
- **Phone feel:** no pinch or double-tap zoom and no overscroll bounce (viewport `user-scalable=no`, `touch-action:manipulation`, `overscroll-behavior:none`); form fields use 16px text so iOS doesn't zoom in on them.
- **Runs:** runs aren't planned, but they count. Each run (Run, TrailRun, VirtualRun) from your Intervals.icu activities shows on the week strip, the day page and Progress (hours run; weekly load includes them), and the coach chat sees them. A run yesterday of load 40+ or an hour lowers readiness. A run of load 50+ or 75+ min eases the next day's key ride (load 90+: an easy ride instead), and a good readiness score doesn't undo that. Runs on the plan are kept as `plan.runs` for 60 days.
- **Notifications:** Settings has a Notifications card to let the coach reach you on this device (Web Push; on iPhone and iPad only from the home screen app, iOS 16.4 or later). Three kinds, each with a switch: **changed workout** (the morning update or a new activity changed today's workout; held until 6 am your time), **new best** (a ride just uploaded has the best 15 s, 1 min, 5 min, 20 min or 1 h power in at least 8 weeks; needs instant updates) and **your week** (Sunday from 7 pm your time). The texts come from rules, not an AI (`src/watts/notify.ts`); encryption and sending are in `src/watts/push.ts`, with no service or package. Nothing to set up: the site's key pair is made the first time Settings opens and kept in KV `watts:vapid` (encrypted with `CREDENTIALS_KEY`); each rider's devices (up to 5), switches and what was last sent are in `watts:push`. KV is written only when a device or switch changes, or a message is sent or held. Signing out on a device ends its notifications. The week review has its own hourly cron trigger on Sunday and Monday UTC, so it fits every time zone.
- **Reminders:** ten more kinds of notification in the same card, each off until turned on (`src/watts/reminders.ts`): workout done, workout reminder (at an hour you pick), big day tomorrow, missed workout, morning readiness, take it easy (resting HR or HRV off three days in a row), mobility, event countdown, new training phase and milestones. What applies in the morning goes in one message, sent once last night's sleep or HRV is in (at 10:00 at the latest without it), and at most two reminders go out a day. They're written by rules, not AI, and sent by the hourly cron, or when Intervals.icu tells of an upload or new wellness data (webhook).
- **Which AI answers:** each job has a chain of models in `src/watts/ai-config.ts` (`CHAINS`), and the next one gets a go when one fails, is too slow or answers with something unreadable. Claude Haiku 5.5 is asked only with the rider's own Anthropic key; the free models are Gemma 4 26B and Llama 4 Scout, both on Workers AI. Coach chat (the rider waits, 50 s in all): Claude (20 s), Gemma 4 (20 s), Llama 4 Scout (the rest). Daily review, daily note and AI-built plans (nobody waits): Llama 4 Scout (30 s), Claude, Gemma 4 (a minute each, less when the page waits), Workers AI with one retry after an error. Workout photos: Claude, then Llama 4 Scout. A free model that timed out or failed rests for 5 minutes (KV `watts:ai-cool`, `AI_COOLDOWN_MS`), and the error message names it as resting. Workers AI (the `AI` binding in `wrangler.toml`) runs on the account's free 10,000 neurons a day, and Cloudflare doesn't train on what's sent. When they're used up, both free models stop until 00:00 UTC (`watts:ai-out`): riders with a key still get Claude, the others get the training rules and a message in the chat. Variables: `WORKERS_CHAT_MODEL`, `WORKERS_FIRST_MODEL` (background), `WORKERS_VISION_MODEL`, `CLAUDE_MODEL`. The chat marks replies from a model other than its first one, with why the first one didn't answer. A chat answer that says it built or changed something without calling a tool is sent back once ("make the call"), then handed to the next model.
- **Workout score:** each completed ride gets a score from 0.0 to 10.0 for how closely it followed the planned workout (`src/watts/score.ts`), shown on Today, next to the ride on the week strip, in place of the ✓ at the start of the row on Plan, on the day page (with the step furthest off) and as an average on Progress. It reads the ride's power stream once (`/activity/<id>/streams?types=watts,time`) when the ride is marked done: 70% is the steps (each planned step against the power ridden in it; hard steps are looked for near where the plan put them, so a late start or a stop outdoors doesn't break the matching; steps of 2 min and longer use a normalised power so coasting isn't punished; ±5% is on target, 0 at ±25%; hard steps count three times as much as easy ones, and easy steps only lose points for going well over; a steady endurance or recovery ride, with no step at 80% FTP or more, goes by its time in zones instead, the same numbers as its time in zones bars: it loses points for time above the planned zone, with 10% free outdoors for hills, and for riding mostly below it), 15% moving time and 15% load against the plan. Without power data it comes from time and load. The ride itself shows on Today and its day page: name, time, distance, average and normalised power, heart rate and load, with its power (30 s averages, kept in KV `watts:ride:<date>`) drawn over the planned graph and its heart rate as a second line (own bpm scale, labelled on the right); the week header adds what is done next to the planned time and load. The score line lists what it compared (for example "time 53 of 45 min 100%": time only loses points under the plan or from +30%). Rides scored before this are scored again if they are from the last 3 days.
- **Commutes and extra rides:** each planned workout is matched to one ride: not a commute (flagged as one in Intervals.icu, or named like "commute"), and the closest in time and load. Only that ride marks it done and is scored; the day's other rides show beside it ("Also: 2 commutes · 40 min · load 38") and still count for weekly load and fatigue, but not for the big-unplanned-ride rule. A ride that stood in for the workout is replaced when the real one arrives later the same day (or within two days).
- **Strength sessions done:** a finished strength session (any gym-type activity on any day: WeightTraining, Workout, which is how Garmin often uploads strength, Crossfit, HIIT, Elliptical, StairStepper, Pilates; or anything named like "Strength", "Gym" or "Cardio") shows on Today and its day page with its name, time, heart rate and load, and a heart rate graph (30 s averages, KV `watts:lift:<date>`), and as done (✓) on the week strip and Plan. No score: the coach doesn't plan these sessions. Kept in `plan.lifts` (last 60 days); page visits look for new activities at most every 3 minutes.
- **Today's three moments:** on a workout day Today (`src/watts/todaypage.tsx`) is one big view with three tabs: Morning (readiness and check-in), Before you ride (the workout) and After (the ride over the plan, the score). It opens on Morning until noon or the check-in, then Before, and After once the workout is done (`momentOf`). Rest and strength days have one view with everything. The race countdown is on the Plan page.
- **Refresh today:** the Morning view on Today has a Refresh button (`POST /watts-next/refresh`) for when sleep or HRV syncs after the morning run. It works out the new readiness and saves it before answering (each data call limited to 8 s), then runs the rest of today's update (adjustments and a new coach note) after the answer with `ctx.waitUntil`; Today shows the new numbers and checks `/watts-next/refresh/status` until that's done, then reloads. The card says when it was last updated. Daily runs the rider waits for (opening Today, a check-in, Refresh) have a 25-second budget: the AI review and the note get time limits, and fall back to the rules and the morning's note when slow. The cron run has no limit.
- **Rides built from your words:** when you ask the coach for a session the library doesn't have ("2x8 threshold today"), it builds one with the `custom_ride` tool: steps in % of FTP (steady, ramp, or a repeat of those), checked (5 s to 4 h per step, 30-200% FTP, 15 min to 6 h in total), given a category from the time it spends in each zone, and put on the day through the same checked swap as the buttons. It's stored on the plan (`plan.custom`, `src/watts/custom.ts`), found by `workoutById` like a library workout once the plan is loaded, synced to Intervals.icu with its steps, and dropped when no session uses it any more.
- **Coach chat timing:** a chat answer has a 50-second budget, shared by the models in the chain. When a tool call changes the plan and works, that's the answer, with no extra AI round trip just to say so. If every model is too slow the rider gets a plain "took too long" message. Each message carries an id (`cid`): when the page doesn't get the reply (phones drop long requests), it asks `GET /watts-next/coach/reply?cid=…` for a while, and the same message sent again returns the saved answer instead of running twice.
- **Heart rate zones:** Settings has a zone model to pick: the rider's Intervals.icu zones (default), 3 zones, 5 zones (by threshold or max heart rate) or 7 zones, with every limit editable for rides and runs. Used for time in zones, run targets by heart rate and the coach, and written to the rider's Intervals.icu Ride and Run settings (`hrsync.ts`), whose earlier zones are kept and can be put back. With a Garmin key, "Sync from Garmin" copies the zones from Garmin Connect; the button is back when they change there.
- **Instant updates (optional):** with an Intervals.icu app and its webhook, a ride or strength session is picked up within a minute or two of uploading: a ride is marked done, Today asks how hard it was, and the plan adapts. The webhook answers Intervals.icu straight away and updates the plan after the answer (`ctx.waitUntil`). Setup: create an app at intervals.icu/oauth/apply; once approved, under Manage App add the redirect URL `<base>/watts-next/settings/connected` and the webhook URL `<base>/watts-next/webhook` (tick ACTIVITY_UPLOADED and ACTIVITY_ANALYZED) and set the webhook authorization header to `Bearer <a long random string>`; add `INTERVALS_CLIENT_ID` and `INTERVALS_CLIENT_SECRET` from that page and `INTERVALS_WEBHOOK_SECRET` (the same random string) as Worker secrets; then press Connect in /watts-next/settings. `POST /watts-next/webhook` is public but refuses any request without the webhook secret (in the body's `secret` or the `Authorization` header), and only acts on activity events for your athlete.
- **Emails (optional):** two, in `src/watts/mail.ts`. *To you when someone asks to join*: Cloudflare's own email (the `EMAIL` binding in `wrangler.toml`), free to an address confirmed under *Email Routing → Destination addresses*; put that address in an `OWNER_EMAIL` secret. *To a rider when you approve them*: [Resend](https://resend.com) (free: 100 a day), with `watts-next.cc` verified there and an API key with sending access as the `RESEND_API_KEY` secret. Its DNS records are on `send.` and `resend._domainkey.`, so they don't touch Email Routing; leave Resend's *Receiving* off. Until the key is set, the waiting page doesn't mention email and no address is kept. The address is the confirmed one on the rider's Intervals.icu account, read when they first sign in; on the waiting page they can change it or take it off (or type one if there's none). It's kept encrypted on the rider's account record and deleted once they're approved. A failed email never stops a sign-in or an approval. **Send tests** under Riders in Settings sends both to you. Previews don't email you.
- **First steps for new riders** (`src/watts/firststeps.tsx`): approving a rider makes a `watts:start` record (kept in `rider_settings`), so only riders approved from then on get them. Before they choose how to train, Today shows what Intervals.icu has on them (activities, with a word on Strava's being held back; FTP or pace; sleep) and what to do about what's missing. The setup guide (`/setup`) has the one full list of steps (`setupSteps`): devices, numbers, the two optional keys, the phone, and for new riders the check-in and the first test. A card on top of Today shows how far they are and the next step, and opens it there. Steps tick themselves off where the data says so; each can be skipped, and so can all of them.
- **Database:** Watts Next's data is in a Cloudflare D1 database named `watts-next` (binding `WATTS_DB`, code in `src/db/`). The Worker makes the tables itself. To look at it, open *Storage & Databases → D1 → watts-next* in Cloudflare; times are UTC, the owner's `rider_id` is `owner`, and keys stay encrypted.
  - Tables: `riders`, `accounts`, `sessions`, `plans`, `chats`, `checkins`, `activity_data`, `notification_settings`, `rider_settings`, `ai_usage`, `app_state`, `errors`.
  - Ready-made lists for its Console: `SELECT * FROM rider_overview`, `SELECT * FROM planned_sessions WHERE date >= date('now')`, `SELECT * FROM chat_messages`.
  - Short-lived Garmin and Intervals.icu copies and the connector's sign-in data stay in KV.
  - The old KV records are copied over in the background after the first deploy; `/watts-next/storage` says `"copy":"done"` when it's finished. Nothing in KV is removed. Every change is also saved to KV (`KV_BACKUP` in `src/db/store.ts`), so removing the `[[d1_databases]]` block goes back to KV without losing anything. If the database is ever put back after that, empty its tables first, or its older rows win.
  - Previews have no database and use the KV backup: what you change there doesn't reach the real app.
- **Backups:** every day each rider's plan, chat, check-ins, finished sessions and settings go into one encrypted file per rider in Workers KV (`backup:<rider>:<day>`, `src/db/backup.ts`), apart from the database. Made by the cron at :40, three riders an hour. Kept 7 days, Sunday's 28 days. Sign-ins, Intervals.icu access, Garmin and Anthropic keys and notification devices are never in them.
  - **Restore one rider:** *Settings → Backups → See or restore*. It replaces what they have now, all or nothing, and saves that first, so it can be undone. It also works on an empty database: sign in, and the riders still show there by their athlete id.
  - **Everything back a few hours or days:** D1 keeps 7 days of history on the free plan: `npx wrangler d1 time-travel restore watts-next --timestamp=<time>`. This also undoes everything anyone did since.
  - **Never change or lose `CREDENTIALS_KEY`:** the backups can only be read with it, and Cloudflare doesn't show it again. Keep a copy in a password manager. The files are in the same Cloudflare account as the database, so they don't help if the whole account is lost.
  - A rider who leaves or is removed is deleted from the backups too; single things they delete are gone after 28 days at most. The privacy policy says both.
  - `test-safety.mjs` backs up made-up riders and restores them into another, empty database (`WORKERD=1 npx tsx test-safety.mjs` on Cloudflare's local D1 and KV).
- **Limits:** one address may start a sign-in, register an app, or try an invite code or the admin token 20 times a minute (`src/limits.ts`, the `RATE` binding in both wrangler files; free). `ADMIN_TOKEN` should still be long and random.
- **Error alerts:** what fails is counted in the table `errors` and emailed to `OWNER_EMAIL` (`src/watts/alerts.ts`), or sent as a notification when the email fails. One email a day for each kind of error, at most 5 in a day; timeouts and other services being down only from the third time. *Settings → Errors* lists the last week and sends a test. No names or athlete ids are kept, and rows go after 30 days.
  - The cron at :40 also notices timed jobs that stopped running and, with `CF_API_TOKEN` set (the same one as for AI usage), requests Cloudflare cut off for going over the free plan's limits.
  - From outside, [UptimeRobot](https://uptimerobot.com) (free plan, the owner's account) opens two pages every 5 minutes and emails when a word is missing: `"jobs":"ok"` on `watts-next.cc/storage` (the site, its database and the timed jobs) and `"ready":true` on `watts-next.cc/mcp/status` (the connector). Changing those words in the code sets off a false alarm.
- **Privacy policy:** public at `watts-next.cc/privacy` (and `<base>/privacy`), for the Intervals.icu app form. It describes what Watts Next and the connector store, for how long, which services see what, and what deleting removes. Keep it in step with the code (`src/pages/privacy.ts`).
- **Terms and consent:** the terms of use are public at `watts-next.cc/terms` (`src/pages/terms.ts`). Every rider but the owner agrees to them, to the use of their health data and to the AI companies on one page (`src/watts/consent.tsx`) before the app or the waiting page opens; their answer is on their account record (`consent`: version and time). After a change that matters, such as a new AI company, raise `CONSENT_V` and everyone is asked again. The AI companies named there come from the chains in `ai-config.ts`. From 31 December 2026 the morning runs, the webhook and the messages skip riders who haven't agreed.
- **Home-screen app:** Watts Next is an installable web app (manifest, icons and a small service worker, all public). On iPhone, open watts-next.cc in Safari, tap Share, then Add to Home Screen; on Android, Chrome offers Install app. The app keeps its own sign-in, so sign in once inside it. The service worker keeps a copy of the pages you open and the ones your tabs lead to (on the device, for up to an hour, `src/watts/pagecache.ts`): a tap shows the copy at once and swaps it if the page changed. Any change or signing out clears the copies. Without a connection it shows an offline page.
- **Claude for the coach chat (optional, paid):** with an `ANTHROPIC_API_KEY` secret (from platform.claude.com, prepaid credit), the coach chat asks Claude Haiku 5.5 first (`CLAUDE_MODEL` to change it) and keeps the free models behind it for when Claude fails, is slow or runs out of credit. Only the chat uses it; the daily note, review and plan builds stay on the free models. The coach prompt, tools and conversation are prompt-cached. Roughly $0.40 a month per active rider; set a spend limit in the Console. Without the key the chat works as before.
- **What the AI does:** the Today page gets a short coach's note each day (and again when the plan changes), and the Coach page is a chat about your training. The chat can find workouts and move, swap or skip rides through the same checked functions as the buttons, only from today on. The plan logic never depends on the AI: without one, everything else works the same.

## Code layout

TypeScript modules. Wrangler bundles them from `src/index.ts`; `npm test` type-checks with `tsc` and runs the tests with `tsx`. Shared types (the Worker's `Env`, the plan, sessions, workouts) are in `src/types.ts`. Watts Next's CSS all goes through Tailwind: `src/watts/styles/app.css` (the app's colours as Tailwind colours, no CSS reset) pulls in the app's own component styles (`base.css`, which imports one small file per component from `styles/components/` in a fixed order, in the `components` layer under Tailwind's utilities) and is built by `npm run css` into `src/watts/styles/tailwind.gen.ts` (not committed), which the page shell inlines. The CSS files are formatted with Prettier (`npm run format:css`); the build minifies them. `npm test`, `npm run demo` and every `wrangler` deploy, preview or dev run build it first. Pages are `.tsx`, rendered to HTML on the Worker with Hono's JSX (`hono/jsx`, the only runtime dependency; no browser framework): text is escaped automatically, and `src/watts/jsx.ts` has `render` (JSX to string) and `Raw` (an HTML string placed as it is, used for the SVG icons).

The connector (`src/mcp.ts`, `users.ts`, `oauth/`, `pages/`) and Watts Next (`src/watts/`, `src/db/`) don't import each other or read each other's records; both use the shared `src/intervals/`, `src/garmin/`, `credentials.ts`, `texts.ts` and `util.ts`. Only the router, `src/bridge/` and `src/workers/` know both. A test checks this.

| Path | What's in it |
| --- | --- |
| `src/index.ts` | The router: maps each path to its handler |
| `src/address.ts` | Watts Next's addresses: watts-next.cc, the domains that lead to it, and the old /watts-next |
| `src/config.ts` | App name, version, `BASE_PATH`, supported MCP protocol versions |
| `src/texts.ts` | AI instructions (`GUIDE`, `COACH`) and the join page's help (`HELP`) |
| `src/util.ts` | Hashing, tokens, HTML escaping, date and number helpers |
| `src/users.ts` | Connector members: finding one by OAuth subject, their access and their Garmin key |
| `src/credentials.ts` | Stored credentials for both sides: encrypting them, and which one to use (`withCred`) |
| `src/bridge/` | All that the connector and Watts Next ask of each other: the list (`links.ts`) and each side's end of it (`mcp.ts`, `watts.ts`) |
| `src/workers/` | The two Workers' entry files: `watts.ts` and `mcp.ts` (requests in `mcpfetch.ts`) |
| `src/connector.ts` | The connector's routes |
| `src/mcp.ts` | The connector's stateless HTTP transport |
| `src/mcprpc.ts` | The MCP's answers to JSON-RPC messages (tool list, tool calls), for the connector and for Watts Next's coach, which is a client of it (`src/watts/coachtools.ts`). A tool added to the MCP reaches the coach by itself |
| `src/intervals/` | `api.ts` (Intervals.icu client, API key or Bearer token), `oauth.ts` (Connect Intervals.icu), `format.ts` (records to text), `tools.ts` (tool definitions and calls) |
| `src/garmin/` | `api.ts` (Garmin token exchange and requests), `tools.ts` (Garmin tools) |
| `src/oauth/` | `common.ts`, `discovery.ts` (`.well-known` documents), `resource.ts` (bearer check on `/mcp`), `register.ts`, `authorize.ts`, `token.ts` |
| `src/pages/` | `layout.ts` (shared page shell and link preview tags), `art.ts` (the connector's mark and example chat, also in the link preview picture, `scripts/link-preview/mcp.mjs`), `join.ts`, `connect.ts` (the Intervals.icu callback), `garmin.ts`, `admin.ts` |
| `src/watts/` | Watts Next, the training coach: `index.ts` (sign-in, then the page handlers in order), `todayroutes.ts`, `planroutes.ts`, `workoutroutes.ts` and `settingsroutes.ts` (which address shows or does what), `visit.ts` (what every handler gets), `suggestsend.ts` (acting on a daily suggestion), `cron.ts` (what runs without a visit), `settingspage.tsx` (sign-in, waiting and Settings pages), `auth.ts` (owner sign-in), `account.ts` (each rider's own access and keys), `record.ts` and `merge.ts` (saving a record or the plan without undoing a change made elsewhere meanwhile), `owner.ts` (account and FTP), `workouts.ts` (workout library and maths), `runs.ts` (running library), `sport.ts` (sports, run zones, pace units), `methods.ts` (goal profiles and the rules as AI prompt text), `plan.ts` (plan generator), `planweeks.ts` (reading a plan), `sync.ts` (plan storage and Intervals.icu sync), `pageparts.tsx` (parts several pages share), `todaypage.tsx` (Today), `planpages.tsx` (Plan and goal pages), `adapt.ts` (readiness and plan changes), `daily.ts` (the daily run), `manage.ts` (move, swap, skip), `daypages.tsx` (day pages), `progresspage.tsx` (Progress), `ai.ts` (asking a model, with its backups and time limits), `aicontext.ts` (what the AI is told about the rider), `coachnote.ts` (the day's note), `chat.ts` (the coach chat), `chattools.ts` (its tools), `chatasks.ts` (what a message asks for), `replycheck.ts` (checks on its answers), `ai-config.ts` (which models, in what order), `workersai.ts` (the free models), `claude.ts` (Claude with the rider's key), `aiplan.ts` (AI-built plans, checked against the rules), `aidaily.ts` (AI daily adjustments), `webhook.ts` (Intervals.icu webhook), `score.ts` (workout score), `coachpage.tsx` (Coach page), `readypage.tsx` (Readiness page and tiles), `aiusage.tsx` (Workers AI quota card), `graph.tsx` (power graph and step list), `workoutpages.tsx` (workout library and workout page), `layout.tsx` (page shell), `jsx.ts` (JSX helpers), `pwa.tsx` and `icons.ts` (home-screen app), `cards.tsx` (shared cards: workout score, ride summary, Garmin training effect, session cards, threshold offer, the coach's workout preview, status marks). Every page and card is a JSX component rendered on the Worker |
| `src/db/` | Watts Next's D1 database: tables (`schema.ts`), reading and saving (`store.ts`), riders (`riders.ts`), updates to existing tables (`migrate.ts`), the copy from KV (`copy.ts`), daily backups (`backup.ts`) |
| `test-db.mjs`, `test-d1.mjs`, `test-db-v1.json` | Tests of the database, its updates and the copy (`WORKERD=1 npx tsx test-db.mjs` runs them on Cloudflare's local D1), and the stand-in D1 for the other tests |
| `test-safety.mjs` | Tests of backups, restoring and error alerts |
| `test-overlap.mjs` | Tests of two changes at the same moment |
| `test-requests.mjs` | Tests of time limits, second tries, limits on sign-in tries, registered apps and security headers |
| `test.mjs` | End-to-end tests against mocked KV and APIs (`npm test`) |
| `test-watts.mjs` | Tests for Watts Next (`npm test` runs both) |

## Notes

- **ChatGPT:** add it under Settings → Plugins → Add → Add custom MCP server. This works on the free plan too. ChatGPT may ask you to approve each save.
- **Gemini:** consumer accounts can't add custom connectors like this one.
- **Cost:** a group of about 10 fits well inside Cloudflare's free tier.
- **Trust:** friends' Intervals.icu tokens or API keys are stored in your KV, so you, as the Cloudflare account owner, could read them. Tell them that. Anyone can disconnect the app or revoke their key in Intervals.icu at any time.
- **Tests:** run `npm test` (type check, then the tests with mocked KV, Intervals.icu and Garmin APIs).

## Portfolio demo of Watts Next

`npm run demo -- <out-dir> [base-path]` renders the training coach's pages with a made-up rider and sample data
(no network: Intervals.icu and the AI are mocked in `demo/snapshot.mjs`) into static HTML. The portfolio site
(Naidze/naidze.github.io) serves the result at `/portfolio/watts-next/`:

```bash
npm run demo -- ../naidze.github.io/public/portfolio/watts-next /portfolio/watts-next
```

Only HTML plus `demo/demo.css` and `demo/demo.js` are written; the app's code isn't shipped. Settings is drawn as a
rider who isn't the owner sees it, with its key fields off. Forms show a note
instead of posting, and the Coach page answers its suggested questions with replies worked out at build time.
It also writes `evening/` (Today after the ride, opened by the After tab) and `no-plan/`, the same app for a rider without a plan (daily suggestions); its workout links go to the
main demo's library. The library is a small sample: three rides or runs of each type and the sessions in `GYM_SAMPLE`
(plus whatever the demo's own days use). Run it again after UI changes to refresh the demo.
