// Public privacy policy for the intervals.icu MCP connector and the /train coach. Plain and specific to what
// this Worker stores; keep it in step with the code (KV keys, expiry times, third parties).

import { page } from "./layout.js";

const UPDATED = "23 December 2026";

export function privacyPage(base: string) {
  const h = (t: string) => `<h2 style="font-size:17px;margin:22px 0 6px">${t}</h2>`;
  return page(
    "Privacy policy",
    `<h1>Privacy policy</h1><p>Last updated ${UPDATED}.</p>
<div class="card" style="line-height:1.55">
<p style="color:var(--ink)">This covers the Intervals.icu connector for Claude and ChatGPT (at <code>${base || "/"}</code>) and the personal training coach Watts Next. It is a small personal project run by one person for themselves and a few invited friends. Nothing is sold, shared for advertising, or used for anything other than running these features.</p>
${h("What is stored")}
<ul>
<li><b>Members:</b> your name, Intervals.icu athlete id and the access granted when you sign in with Intervals.icu (or, for members who joined earlier, their Intervals.icu API key), and, if you add one, your Garmin key and a Garmin access token.</li>
<li><b>Watts Next riders:</b> your name, Intervals.icu athlete id and the access granted when you sign in, and, if you add them, your own Garmin key (with a Garmin access token) and Anthropic key, kept until you delete your Watts Next data or the owner removes you.</li>
<li><b>Sign-in:</b> connector sign-in tokens (stored only as hashes) and registered app clients.</li>
<li><b>Training coach (Watts Next, for the owner and riders the owner approves):</b> each rider's own training plan, its change log and notes, daily check-ins (how you feel, sick or injured), how hard rides felt, recent runs, and the last 20 coach chat messages. If you turn on notifications: the address and keys your browser gives each device for them, until you turn them off or sign out there.</li>
</ul>
<p>Activities, wellness, HRV, sleep and calendar data are read from Intervals.icu and Garmin when needed and are not copied into storage, except for the small summaries above.</p>
${h("Where and for how long")}
<p>Everything is kept in this Worker's own storage (Cloudflare Workers KV and a Cloudflare D1 database). Connector access tokens expire after 1 hour and refresh tokens after 90 days. Coach sign-in sessions last 90 days, check-ins 60 days, and the run list 60 days. The coach chat keeps only its last 20 messages. A training plan is kept until it is replaced or ended, or until you press "Delete my Watts Next data" in its Settings (or the owner removes you), which deletes all of your Watts Next data. A member record is kept until the member is removed.</p>
${h("Who else processes data")}
<ul>
<li><b>Intervals.icu</b>: the source of your training data, and where planned workouts are written.</li>
<li><b>Garmin</b>: only if you add a Garmin key, read-only.</li>
<li><b>Cloudflare</b>: hosts the Worker and its storage, and runs Workers AI, used as a backup for the coach. Cloudflare doesn't use it to train models.</li>
<li><b>Google Gemini</b>: the coach's notes and chat send your plan and recovery numbers to Gemini. On Gemini's free tier, Google may use what is sent to improve its products.</li>
<li><b>Your browser's push service (Apple, Google, Mozilla or Microsoft)</b>: only if you turn on notifications in Watts Next. It delivers them, encrypted so that only your device can read them.</li>
<li><b>Claude or ChatGPT</b>: when you use the connector, the answers you ask for go to the AI app you connected, under that app's own privacy terms.</li>
</ul>
${h("Your choices")}
<p>You can remove your Garmin key at any time on the <a href="${base}/garmin">Garmin page</a>, and one added in Watts Next under Garmin in its Settings. The two are kept separately, so remove it in both if you added it in both. (A key saved in one of them before 23 December 2026 may have been copied to the other, where it was already in use.) To stop all access, remove the connector in Claude or ChatGPT and revoke the app in your Intervals.icu settings. To have your member record and anything else stored about you deleted, ask the person who invited you; it is removed from storage straight away.</p>
${h("Changes")}
<p>If this policy changes, the date at the top changes with it.</p>
</div>`,
    { brand: false } // also Watts Next's
  );
}
