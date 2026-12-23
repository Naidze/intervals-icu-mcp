// Public privacy policy for Watts Next and the intervals.icu MCP connector. Plain and specific to what this Worker
// stores; keep it in step with the code: tables and keys (src/db/schema.ts), expiry times (expirationTtl), who gets
// what (src/train/ai-config.ts CHAINS), and what deleting removes (deleteMyData, handleAdmin).

import { APP_NAME, MCP_URL, WATTS_HOST } from "../config.js";
import { MARK, WATTS_MARK } from "./art.js";
import { page } from "./layout.js";

const UPDATED = "23 December 2026";
// Forwarded to the owner by Cloudflare Email Routing.
const CONTACT = `<a href="mailto:privacy@${WATTS_HOST}" style="white-space:nowrap">privacy@${WATTS_HOST}</a>`;

const CSS = `main{max-width:1000px;padding:0 20px 56px}
.phead{padding:0 20px}.phead>*{max-width:960px;margin-left:auto;margin-right:auto}
.phead .brand{padding-top:20px;color:#fff;text-decoration:none}.phead h1{font-size:38px;line-height:1.08;letter-spacing:-.03em;margin-top:32px;margin-bottom:12px}
.phead p{color:#d9ece4;font-size:18px;margin-bottom:0}.phead p>span{display:block;max-width:36em;text-wrap:pretty}.phead .when{font-size:15px;padding:16px 0 36px}
.short{display:grid;gap:20px 40px;margin:0;padding:36px 0;list-style:none;border-bottom:1px solid var(--line)}.short li{margin:0;color:var(--muted)}.short b{display:block;color:var(--ink);font-size:17px}
.toc{display:none}
section{padding-top:40px;scroll-margin-top:0}h2{font-size:24px;letter-spacing:-.02em;line-height:1.25;margin:0 0 12px}h3{font-size:17px;margin:28px 0 4px}
.text p{max-width:42em}.text section>p{color:var(--ink)}
dl{margin:0}dl>div{padding:14px 0;border-top:1px solid var(--line)}dl>div:last-child{border-bottom:1px solid var(--line)}dt{font-weight:600}dd{margin:2px 0 0;color:var(--muted);max-width:42em}
.gap{margin-top:20px}
@media (min-width:640px){.short{grid-template-columns:1fr 1fr}dl>div{display:grid;grid-template-columns:200px minmax(0,1fr);gap:24px}dd{margin:0}}
@media (min-width:900px){.phead h1{font-size:48px;margin-top:44px}.phead .when{padding-bottom:48px}
.cols{display:grid;grid-template-columns:180px minmax(0,1fr);gap:56px}.toc{display:block;position:sticky;top:0;align-self:start;padding-top:44px;font-size:15px}
.toc a{display:block;padding:6px 0;color:var(--muted);text-decoration:none}.toc a:hover{color:var(--accent);text-decoration:underline}}
@media print{.toc{display:none}.cols{display:block}}`;

// Rows of "what: about it".
const rows = (list: [string, string][]) => `<dl>${list.map(([t, d]) => `<div><dt>${t}</dt><dd>${d}</dd></div>`).join("")}</dl>`;

// base: the connector's address. home: Watts Next's, when the page is opened there (it then carries that name).
export function privacyPage(base: string, home: string | null = null) {
  const watts = home != null;
  const sections: [id: string, title: string, html: string][] = [
    [
      "watts-next",
      "What Watts Next keeps",
      rows([
        ["Your account", "Your name, Intervals.icu athlete id, the access you gave when you signed in, when you joined and the last day you opened the app. Your own Garmin and Anthropic keys, if you add them."],
        ["Your training", "Your goal, plan, workouts and settings, the weights you lift, and results of finished sessions: time, load, score, and simplified power, heart rate and speed graphs. No maps or GPS tracks."],
        ["How you feel", "Your daily check-ins, including whether you're sick or injured, and how hard sessions felt."],
        ["What your coach knows", "Up to 40 facts you add, or the coach picks up from your chat. They can be about your health or your life. You can see and delete each one on the About you page."],
        ["Coach chat", "Your last 20 messages, both sides, with a small copy of any workout photo you sent."],
        ["Recovery numbers", "Your readiness, the reasons behind it and the coach's notes, saved with your plan. If you add a Garmin key, also short-lived daily summaries of sleep, HRV, stress and similar numbers."],
        ["Your email address", "Only while you wait to be let in, to tell you when you are. It comes from your Intervals.icu account when you first sign in, and you can change it or take it off on the waiting page. It's stored encrypted and deleted once you're approved."],
        ["Notifications", "If you turn them on: the address and keys your browser gives for each device."],
      ]),
    ],
    [
      "connector",
      "What the connector keeps",
      `<p>The connector (${APP_NAME}) links Intervals.icu to Claude or ChatGPT. It keeps its own records, apart from Watts Next.</p>` +
        rows([
          ["Your member record", "Your name, Intervals.icu athlete id, the access you gave when you signed in, and your own Garmin key if you add one."],
          ["Sign-ins", "Which app you connected, and its sign-in tokens, stored only as hashes."],
        ]) +
        `<p class="gap">It doesn't store the training data your AI app asks for, or your conversation there.</p>`,
    ],
    [
      "access",
      "What it can do on Intervals.icu",
      `<p>Signing in lets it read and change your activities, wellness, calendar, sport settings and workout library. Changes are things like planned workouts, how hard a session felt, or your training zones. Watts Next and the connector share this one permission. Garmin data is only ever read.</p>`,
    ],
    [
      "who",
      "Who else handles your data",
      rows([
        ["Intervals.icu", "Where your training data comes from, and where planned workouts and changes are saved."],
        ["Cloudflare", "Runs the app and stores its data. It also emails the person who runs the app your name when you ask to join, and runs the free AI models that write most of the coach's answers and notes, and doesn't use what they're sent to train models."],
        ["Google Gemini", "A backup when the other AI models fail. On the free tier used here, Google may use what it's sent to improve its products, and people at Google may read it."],
        ["Anthropic (Claude)", "Only if you add your own Anthropic key in Watts Next. Claude then answers your chat and reads workout photos first, and is a backup for the rest, under your own Anthropic account."],
        ["Garmin", "Only if you add a Garmin key. It's used to read your own data."],
        ["Your browser's push service", "Only if you turn on notifications. Apple, Google, Mozilla or Microsoft delivers them, encrypted so that only your device can read them."],
        ["Resend", "Only if you're approved with an email address on the waiting page. It sends the one email that says you're in, with your first name in it, and keeps a record of it for 30 days."],
        ["Claude or ChatGPT", "Only if you use the connector. What you ask for goes to that app, under its own privacy terms."],
      ]) +
        `<p class="gap">To answer you, the coach's AI gets your question or photo, recent chat, plan, recent sessions, recovery numbers, check-ins and what your coach knows about you. If you'd rather an AI didn't see something, don't write it in the chat, in a check-in or on the About you page.</p>`,
    ],
    [
      "how-long",
      "How long it's kept",
      rows([
        ["Plan, chat, facts, settings", "Until you replace or delete them, or leave Watts Next. The chat drops messages older than the last 20."],
        ["Check-ins", "60 days."],
        ["Session graphs", "About 13 months (400 days), and the same for Garmin's training effect."],
        ["Garmin daily numbers", "14 days."],
        ["Watts Next sign-in", "90 days on each device, or until you sign out."],
        ["Connector sign-in", "1 hour for access tokens and 90 days for the tokens that renew them."],
        ["Accounts and keys", "Until you remove the key, or your account or member record is deleted."],
        ["Backups", "Encrypted copies of your plan, chat, check-ins, session results, settings and what your coach knows about you, made every day. Kept for 7 days, and one a week for 28 days. Your sign-ins, access and keys are never in them."],
        ["Email address", "Until you're approved, you take it off, or your request is declined."],
        ["Technical logs", "7 days at Cloudflare. They hold the address opened, technical details of the request such as your IP address, and errors, sometimes with a short piece of an AI answer."],
        ["Error records", "30 days. When something fails, what failed and the error message are saved and emailed to the person who runs the app, without your name, address or athlete id."],
      ]),
    ],
    [
      "safe",
      "How it's protected",
      `<p>Your Intervals.icu access, your Garmin and Anthropic keys and your email address are encrypted before they're stored, and so are the daily backups. Everything travels over HTTPS. The rest of your data isn't encrypted separately, so the person who runs the app can see it in the database.</p>
<p>Watts Next uses one cookie, to keep you signed in. Your browser also keeps recent pages and small choices, such as how a list is shown. There are no ads, analytics or tracking.</p>`,
    ],
    [
      "choices",
      "Deleting your data",
      `<h3>Watts Next</h3>
<p>Press <b>Delete my Watts Next data</b> at the bottom of Settings. It removes your account, keys, plan, chat, check-ins, backups and everything else listed above, and takes the plan's upcoming workouts off your Intervals.icu calendar. Your activities there stay.</p>
<h3>The connector</h3>
<p>Remove it in Claude or ChatGPT, and write to ${CONTACT} to have your member record deleted. You can remove your Garmin key yourself on the <a href="${base}/garmin">Garmin page</a>.</p>
<h3>Both</h3>
<p>To stop all access to your training data, remove the app in your Intervals.icu settings. Deleting your data in one leaves the other as it is, and a Garmin key you added in both has to be removed in both. A key saved before 23 December 2026 may be in both, because they used to share it.</p>
<h3>What takes a little longer</h3>
<p>Deleted data can still be recovered from Cloudflare's database history for 7 days. A single thing you delete or change while you stay, such as a fact or a chat message, is gone from the last backup after 28 days. Technical logs run out after 7 days too. If you're signed in on another device, that sign-in, which holds only your athlete id, runs out within 90 days.</p>`,
    ],
    ["contact", "Contact", `<p>Questions about your data, or something you want deleted? Write to ${CONTACT}.</p>`],
    ["changes", "Changes to this page", `<p>When what's stored or who handles it changes, this page changes too, with a new date at the top.</p>`],
  ];
  const name = watts ? "Watts Next" : APP_NAME;
  const hero = `<header class="green phead"><div><a class="brand" href="${watts ? home + "/" : base + "/join"}">${watts ? WATTS_MARK : MARK}${name}</a></div>
<h1>Privacy policy</h1>
<p><span>What Watts Next and the ${APP_NAME} connector store about you, who else handles it, and how to delete it.</span></p>
<p class="when">Last updated ${UPDATED}</p></header>`;
  return page(
    "Privacy policy · " + name,
    `<ul class="short">
<li><b>Never sold, no ads</b>Your data is used to run these features. It isn't sold or used for advertising.</li>
<li><b>A small personal project</b>One person runs it, for themselves and a few other riders.</li>
<li><b>AI reads your training data</b>That's how the coach works. The companies behind it are listed below.</li>
<li><b>You can delete it</b>Watts Next has a button for it in Settings.</li>
</ul>
<div class="cols"><nav class="toc" aria-label="On this page">${sections.map(([id, t]) => `<a href="#${id}">${t}</a>`).join("")}</nav>
<div class="text">
${sections.map(([id, t, html]) => `<section id="${id}"><h2>${t}</h2>${html}</section>`).join("\n")}
<p class="gap">This policy covers <b>${WATTS_HOST}</b> and the connector at <b>${MCP_URL.replace("https://", "")}</b>, and their earlier addresses.</p>
</div></div>`,
    { hero, css: CSS, icon: watts ? WATTS_MARK : MARK }
  );
}
