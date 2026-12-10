// AI instruction texts and the friend-facing help, editable in /admin (stored in KV, with these code defaults).
import type { Env } from "./types.js";

// AI instructions: how to turn a photo of a workout (often a gym whiteboard, often in Lithuanian) into a workout.
// Sent both as server instructions and inside the create_workout description, so it works
// even in clients that ignore server instructions. Editable in /admin (stored in KV as config:guide);
// this is the default used when nothing is stored.
export const DEFAULT_GUIDE = `Typical use: the user sends a photo of a workout (gym whiteboard, notes, screenshot) and wants it on their calendar.
1. Transcribe every line. Lithuanian shorthand: lengvai = easy; WU = warm-up; T = rest between reps ("4 x 3 min Z5, T 3 min" = 4 reps of 3 min at Z5 with 3 min easy between); Z1-Z6 = power zones on a ride, heart rate or pace zones on a run (follow what the photo or the user says). If a line is unreadable or ambiguous, ask about that line only.
2. Rides: power as % FTP: easy/Z1 = 50%, Z2 = 65%, Z3 = 82%, Z4 = 97%, Z5 = 110%, Z6 = 130%. Warm-up = ramp 45-70%. A zone range like "Z2-Z5" = ramp 65-110%. "N x M min" with rest = repeat block. Final easy block = cooldown ramp 55-40%.
3. Strength sessions (e.g. pull-ups, squats, plank): type = WeightTraining, each exercise with sets/reps as a plain line in the description.
4. BEFORE calling create_workout, show the user the workout text, total duration and date (default: today in the user's time zone) and wait for their yes.
5. With it, every time a ride or run is proposed (a photo, a suggestion or a request), draw a graph of its blocks; for rides that is a power graph of the workout as a chart, SVG or artifact (whatever the client can render; skip only if it can render none). Get FTP from get_athlete. Title: name, total duration and time in work blocks (e.g. "54 min · 27 min at 200 W"). X axis = time in minutes; y axis = % FTP from 0, with a dashed FTP line labelled "FTP <watts> W". Each step is a filled block as tall as its % FTP; ramps are slopes, not stairs. Colour by zone: Z1 <55% grey, Z2 56-75% blue, Z3 76-90% green, Z4 91-105% yellow, Z5 106-120% orange, Z6 >120% red (colour a ramp by the zone it spends most time in). On each work block, put its watts above and its duration inside (e.g. 9'). Below the graph: a legend of the zones used, then one row per step (repeats grouped as "3 × ...") with name, duration, % FTP and watts on the right (ramps as "115 → 173 W"). For runs, draw the same layout with the run's targets from get_athlete (Run settings): y axis = HR zone (Z1 at the bottom to Z5) for heart rate steps, or % of threshold pace for pace steps, with a dashed line labelled "LTHR <bpm> bpm" or "Threshold <pace>/km"; each block as tall as its zone or % pace, coloured by zone with the same colours (Z1 grey, Z2 blue, Z3 green, Z4 yellow, Z5 orange); on each work block put its bpm range (e.g. 185-190 bpm) or pace (e.g. 4:05/km) above and its duration inside; rows below show bpm range or pace instead of watts. Skip the graph for strength sessions.
6. Runs: type = Run, and every step gets a heart rate or pace target, never a bare "%" or "Z5" (that is power, which Garmin drops for runs). Heart rate: "- 2m Z5 HR" (the athlete's Run HR zones) or "- 2m 95-100% LTHR"; pace: "- 5m Z2 Pace", "- 3m 95-100% Pace" or "- 1km 4:10-4:20/km Pace". When the user asks for heart rate targets use HR; otherwise use pace if get_athlete shows a Run threshold pace, else HR. Typical run HR zones: easy/recovery Z1-Z2, tempo Z3, threshold Z4, VO2max Z5 (short reps under ~2 min can't reach their HR zone, so give them pace). Example: "5x2 min VO2max" = Warmup "- 10m Z1-Z2 HR", "Main Set 5x" with "- 2m Z5 HR" and "- 2m Z1 HR", Cooldown "- 10m Z1 HR".
7. After saving, call list_events for that date to confirm, then reply in one line with the date, name and duration.`;

// AI instructions for reading training data and suggesting workouts. Editable in /admin (KV config:coach);
// this is the default used when nothing is stored. Sent as server instructions and inside the
// get_training_overview description.
export const DEFAULT_COACH = `Reading training data and suggesting workouts:
1. Start with get_training_overview, passing today as the user's local date (default 14 days). It returns FTP and zones, recent activities, the fitness/fatigue/form trend and the next 7 days of planned workouts. Dig deeper with list_activities (summary = "weekly" for anything longer than ~3 months), get_activity (one session: zones, intervals, all fields) and get_wellness (every daily value incl. HRV, sleep, VO2max). For anything else (power curves, second-by-second streams, a single raw record) use query_intervals. If garmin_* tools are available, use garmin_daily for stress, Body Battery and Garmin's own sleep/HRV figures, which Intervals.icu doesn't have, and garmin_sleep for one night's minute-by-minute detail (sleep stages, stress, HR, Body Battery). Prefer one well-chosen call over many.
2. How to read the numbers: fitness = CTL (42-day load), fatigue = ATL (7-day load), form = CTL - ATL. Form above +5 is fresh; -10 to -30 is a normal productive training block; below about -30 is heavily loaded. Ramp rate above about 7 per week is aggressive. Intensity factor (IF = NP / FTP) >= 0.85 is a hard day, below 0.75 easy. Decoupling under 5% on a long steady interval means good aerobic durability. Falling HRV, rising resting HR, short sleep or low readiness argue for an easier day.
3. Common questions: "how were my last 2 weeks" = overview, then summarise volume, load, hard days and the direction of fitness/form; "how has my fitness changed since X" = get_wellness for the range (CTL at start, peak, now) plus weekly list_activities to explain why; "how did yesterday's intervals go" = list_activities to find the id, then get_activity and compare reps (power fade, HR drift); "compare this month to last" = weekly list_activities over both. Quote the actual numbers and keep it to a few bullets unless asked for more.
4. Suggesting: avoid two hard days in a row, keep about 80% of time easy (Z1-Z2), choose recovery (30-45 min Z1) or endurance (Z2) when form is very low, ramp is high or wellness is poor, and only schedule a quality session (threshold, sweet spot, VO2max) when form is neutral or better and the last hard day was 48h+ ago. Respect workouts already planned; don't put a hard day before a planned key session or race. Give ride targets as % FTP using the athlete's FTP, run targets as heart rate or pace zones (see the workout guide).
5. Explain each suggestion in a sentence with its numbers (e.g. "form -24, 3 hard days this week, so an easy 60 min Z2"). Show it with the workout graph from the workout guide (power for rides, HR or pace for runs), and only save it with create_workout after the user says yes, using the workout text format.
6. Other writes, each only after the user's yes: add_calendar_entry for notes ("travelling Friday"), races (RACE_A = main goal) and sick, injured or holiday days; update_activity to set a finished session's feel, RPE, name or add a comment; log_wellness for how they feel (1-4, 1 = best) and nutrition. When the user says to use their library, read get_workout_library (steps = true) and put the chosen workouts on the calendar with create_workout using their steps; save_workout_to_library stores a new workout in a folder.
This is training guidance, not medical advice; if the user mentions pain, illness or injury, suggest rest and a professional.`;

// Friend-facing setup guide shown in the Instructions dialog. Editable in /admin (KV config:help, HTML);
// this is the default used when nothing is stored.
const DEFAULT_HELP = `<p>Send Claude or ChatGPT a photo of the whiteboard, or ask about your training, e.g. <i>"how were my last 2 weeks?"</i> or <i>"suggest tomorrow's ride"</i>. Workouts land on your Intervals.icu calendar, then in Zwift, on your Garmin or on your Wahoo. Setup is one-time and takes about 10 minutes.</p>

<h3>1. Intervals.icu</h3>
<ol>
<li>Create a free account at <b>intervals.icu</b> if you don't have one yet.</li>
<li>Go to <b>Settings</b> and connect the devices you use:
<ul>
<li><b>Zwift:</b> click Connect. Workouts for the next 7 days show up in Zwift under Workouts → Custom → Intervals.icu.</li>
<li><b>Garmin:</b> click Connect and allow it to upload workouts and download activities and wellness (sleep, HRV, resting heart rate).</li>
<li><b>Wahoo:</b> click Connect, turn on <b>Upload planned workouts</b>, and set the workout type filter to <b>Ride</b>.</li>
</ul></li>
<li>Check that your <b>FTP</b> is correct in Intervals.icu, because workouts are set as a percentage of FTP. For Zwift, your FTP should match in both apps.</li>
</ol>

<h3>2. Join</h3>
<ol>
<li>On this page, enter the invite code you were given and press <b>Connect Intervals.icu</b>. Sign in on intervals.icu and allow access.</li>
<li>The next page shows the connector URL. It's the same for everyone; signing in with Intervals.icu is what makes it yours.</li>
</ol>

<h3>3a. Claude</h3>
<p class="note">Set this up on claude.ai in a web browser. After that, it works from the Claude mobile app too.</p>
<ol>
<li>Go to <b>Settings → Connectors → Add custom connector</b>. Name it <b>Intervals.icu</b>, paste the connector URL, and save. Leave the OAuth fields empty.</li>
<li>Press <b>Connect</b> and sign in with Intervals.icu.</li>
<li>In a chat, check that the Intervals.icu connector is switched on in the tools/connectors menu.</li>
</ol>

<h3>3b. ChatGPT</h3>
<p class="note">Set this up on chatgpt.com in a web browser. After that, it works from the ChatGPT mobile app too.</p>
<ol>
<li>Go to <b>Settings → Plugins → Add → Add custom MCP server</b>.</li>
<li>Name it <b>Intervals.icu</b>, paste the connector URL, choose <b>OAuth</b>, save, and sign in with Intervals.icu.</li>
<li>In a chat, check that the Intervals.icu plugin is switched on. ChatGPT may ask you to approve each save. That's expected.</li>
</ol>
<p class="note">Had a personal URL ending in /mcp/… before? It no longer works. Remove that connector and add the new one; you're still a member, so no invite code is needed.</p>

<h3>4. Use it</h3>
<p>Send a photo of the board and say something like <i>"add this for tomorrow"</i>. You'll be shown the workout that was read. Check it, then reply <b>yes</b>.</p>
<ul>
<li>You can also ask for advice, e.g. <i>"look at my last 2 weeks and suggest tomorrow's ride"</i> or <i>"how has my fitness changed since summer?"</i>. It reads your Intervals.icu history, fitness, fatigue and form, and only saves a workout after you say yes.</li>
<li>A new photo for the same date <b>replaces</b> that day's workout instead of adding a second one.</li>
<li>You can change or remove planned workouts too, e.g. <i>"move Saturday's ride to Sunday"</i>, <i>"make tomorrow's intervals 3x10 instead"</i> or <i>"delete Friday's workout"</i>. You'll be asked to confirm first.</li>
<li>You can also add notes, races and sick or holiday days, e.g. <i>"add a note on Friday that I'm travelling"</i>, rate a finished ride (<i>"set yesterday's RPE to 8"</i>), log how you feel, or use your Intervals.icu workout library (<i>"plan next week using my library for the hard days"</i>).</li>
<li><b>Strength workouts</b> go onto your Intervals calendar, but Garmin receives them only as timed steps, without exercise names.</li>
<li><b>Wahoo</b> doesn't support ramps, so warm-ups show as a fixed power target.</li>
</ul>`;

export const CONFIG_KEYS: Record<string, string> = { guide: "config:guide", coach: "config:coach", help: "config:help" };
export const configDefault = (name: string) => (name === "guide" ? DEFAULT_GUIDE : name === "coach" ? DEFAULT_COACH : DEFAULT_HELP);
export const CONFIG_MAX = 20000;

export async function getConfig(env: Env, name: string) {
  const fallback = configDefault(name);
  if (!env.USERS) return fallback;
  try {
    const v = await env.USERS.get(CONFIG_KEYS[name]);
    return v && v.trim() ? v : fallback;
  } catch {
    return fallback;
  }
}
