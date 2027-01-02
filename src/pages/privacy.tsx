// Public privacy policy for Watts Next and the intervals.icu MCP connector. Plain and specific to what this Worker
// stores; keep it in step with the code: tables and keys (src/db/schema.ts), expiry times (expirationTtl), who gets
// what (src/watts/coach/ai-config.ts CHAINS), and what deleting removes (deleteMyData, handleAdmin).

import { APP_NAME, MCP_URL, WATTS_HOST } from "../config.js";
import { ConnectorMark, WattsMark } from "./art.js";
import { Contact, RUN_BY, Rows, legalPage, type Section } from "./legal.js";

const UPDATED = "29 December 2026";
// base: the connector's address. home: Watts Next's, when the page is opened there (it then carries that name).
export function privacyPage(base: string, home: string | null = null) {
  const watts = home != null;
  const sections: Section[] = [
    [
      "watts-next",
      "What Watts Next keeps",
      <Rows
        list={[
          [
            "Your account",
            "Your name, Intervals.icu athlete id, the access you gave when you signed in, when you joined, when you agreed to the terms and to the use of your data, and the last day you opened the app. Which devices and apps are connected to your Intervals.icu account, how far back your training there goes, and when you asked Garmin for older training. Your own Anthropic key, if you add one. If you connect Garmin: your Garmin user id, what you allowed there, and the access Garmin gives.",
          ],
          [
            "Your training",
            "Your goal, plan, workouts and settings, the weights you lift, and results of finished sessions: time, load, score, and simplified power, heart rate and speed graphs. No maps or GPS tracks.",
          ],
          [
            "How you feel",
            "Your daily check-ins, including how you slept and whether you're sick or injured, and how hard sessions felt.",
          ],
          [
            "What your coach knows",
            "Up to 40 facts you add, or the coach picks up from your chat. They can be about your health or your life. You can see and delete each one on the About you page.",
          ],
          ["Coach chat", "Your last 20 messages, both sides, with a small copy of any workout photo you sent."],
          [
            "Recovery numbers",
            "Your readiness, the reasons behind it and the coach's notes, saved with your plan. Also short-lived daily summaries of sleep, HRV, resting heart rate and form from Intervals.icu, and of stress and similar numbers if you connect Garmin. If you connect Apple Health in the iPhone app: how long you slept, your HRV and your resting heart rate for each of the last 28 days.",
          ],
          [
            "Your email address",
            "Only while you wait to be let in, to tell you when you are. It comes from your Intervals.icu account when you first sign in, and you can change it or take it off on the waiting page. It's stored encrypted and deleted once you're approved. If something about the app changes that you should know, such as a new way to connect Garmin, your address may be read from Intervals.icu again to send you that one email. It isn't kept.",
          ],
          [
            "Notifications",
            "If you turn them on: the address and keys your browser gives for each device, or the address your iPhone gives the app.",
          ],
        ]}
      />,
    ],
    [
      "connector",
      "What the connector keeps",
      <>
        <p>
          The connector ({APP_NAME}) links Intervals.icu to Claude or ChatGPT. It keeps its own records, apart from
          Watts Next.
        </p>
        <Rows
          list={[
            [
              "Your member record",
              "Your name, Intervals.icu athlete id, the access you gave when you signed in, and your own Garmin key if you add one.",
            ],
            ["Sign-ins", "Which app you connected, and its sign-in tokens, stored only as hashes."],
          ]}
        />
        <p class="gap">It doesn't store the training data your AI app asks for, or your conversation there.</p>
      </>,
    ],
    [
      "access",
      "What it can do on Intervals.icu",
      <p>
        Signing in lets it read and change your activities, wellness, calendar, sport settings and workout library.
        Changes are things like planned workouts, how hard a session felt, or your training zones. Watts Next and the
        connector share this one permission. With your own Garmin key in the connector, Garmin data is only ever read.
      </p>,
    ],
    [
      "garmin",
      "If you connect Garmin directly",
      <>
        <p>
          You can connect your Garmin account to Watts Next on Garmin's own page. It's always your choice, and nothing
          below happens unless you connect.
        </p>
        <Rows
          list={[
            [
              "What Garmin sends",
              "New activities (type, time, distance, heart rate, power and similar results, and the name of your device), and daily health numbers: sleep, HRV, resting heart rate, stress, Body Battery, VO2max, steps, and when your watch was recording. Garmin sends them when your device syncs, and nothing from before you connected. If you used your own Garmin key in Watts Next before, the two weeks of sleep, HRV, resting heart rate and stress before you connected are copied over once, and kept and deleted like the rest. Watts Next doesn't keep maps, GPS tracks or start locations.",
            ],
            [
              "What it's used for",
              "Only to coach you: to match and score your sessions, show how ready you are, and adjust your plan. It's never sold, used for advertising, shown to other riders or used to train AI models.",
            ],
            [
              "What Watts Next sends to Garmin",
              "Your planned workouts, so they show in your Garmin calendar and on your device, if you allow that on Garmin's page.",
            ],
            [
              "Who else handles it",
              "Cloudflare, which stores it and runs the free AI models, and Anthropic if you add your own Anthropic key. The AI gets a summary of your recent sessions and recovery numbers to coach you.",
            ],
            [
              "How long it's kept",
              "What Garmin sent, and the times, scores and readiness that came only from it, is kept for up to 60 days and isn't in the backups. The access Garmin gives is encrypted, and kept until you disconnect.",
            ],
            [
              "Pausing",
              "You can pause the connection in Watts Next. Anything Garmin sends meanwhile is dropped without being read or kept. What's already here stays, for the same 60 days.",
            ],
            [
              "Disconnecting",
              "You can disconnect at any time, in Watts Next or in your Garmin account. That deletes the connection, everything Garmin sent through it, and the times, scores and readiness that came only from it. It can't be undone. Your plan and finished workouts stay. Deleting your Watts Next data does the same.",
            ],
          ]}
        />
      </>,
    ],
    [
      "apple-health",
      "If you connect Apple Health",
      <>
        <p>
          In the iPhone app you can let Watts Next read Apple Health. It's always your choice, and nothing below happens
          unless you connect.
        </p>
        <Rows
          list={[
            [
              "What is read",
              "How long you slept, your HRV and your resting heart rate, for each of the last 28 days. Nothing else is read, and nothing is ever written to Apple Health. The app reads it when you open it.",
            ],
            [
              "What it's used for",
              "Only to coach you: to show how ready you are and adjust your plan, on days neither Garmin nor Intervals.icu has these numbers. It's never sold, used for advertising, shown to other riders or used to train AI models.",
            ],
            [
              "Who else handles it",
              "Cloudflare, which stores it and runs the free AI models, and Anthropic if you add your own Anthropic key. The AI gets your readiness and the numbers behind it to coach you.",
            ],
            [
              "Turning it off",
              "You can turn it off at any time in the app, which deletes these nights and the daily summaries made with them. Your plan and the readiness already in it stay. What you turn off for Watts Next in Apple's Health app isn't read any more.",
            ],
          ]}
        />
      </>,
    ],
    [
      "who",
      "Who else handles your data",
      <>
        <Rows
          list={[
            ["Intervals.icu", "Where your training data comes from, and where planned workouts and changes are saved."],
            [
              "Cloudflare",
              "Runs the app and stores its data. It also emails the person who runs the app your name when you ask to join, and runs the free AI models that write most of the coach's answers and notes, and doesn't use what they're sent to train models.",
            ],
            [
              "Anthropic (Claude)",
              "Only if you add your own Anthropic key in Watts Next. Claude then answers your chat and reads workout photos first, and is a backup for the rest, under your own Anthropic account.",
            ],
            [
              "Garmin",
              "Only if you connect Garmin to Watts Next, or add your own Garmin key in the connector, which is used to read your own data.",
            ],
            [
              "Your browser's push service",
              "Only if you turn on notifications. Apple, Google, Mozilla or Microsoft delivers them, encrypted so that only your device can read them.",
            ],
            [
              "Apple's or Google's push service",
              "Only if you turn on notifications in the app: Apple's on an iPhone, Google's (Firebase) on Android. They deliver them and can read what they say, as with any app's: today's workout, your readiness and the like.",
            ],
            [
              "Resend",
              "Only if you get an email from Watts Next: the one that says you're in, or one about a change in the app. It sends it, with your first name in it, and keeps a record of it for 30 days.",
            ],
            [
              "Claude or ChatGPT",
              "Only if you use the connector. What you ask for goes to that app, under its own privacy terms.",
            ],
          ]}
        />
        <p class="gap">
          To answer you, the coach's AI gets your question or photo, recent chat, plan, recent sessions, recovery
          numbers, check-ins and what your coach knows about you. If you'd rather an AI didn't see something, don't
          write it in the chat, in a check-in or on the About you page.
        </p>
      </>,
    ],
    [
      "why",
      "Why it may use your data",
      <>
        <p>
          Watts Next asks for your consent before it uses your health data or sends it to AI companies: heart rate,
          sleep, HRV, check-ins and anything else about your body. It asks again if that changes in a way that matters.
        </p>
        <p>
          The rest, such as your account, your settings and the technical logs, is needed to give you the app and keep
          it safe. The connector fetches your data only when you ask for it in your AI app.
        </p>
        <p>Some of the companies above are in the United States, so your data can be handled there.</p>
      </>,
    ],
    [
      "how-long",
      "How long it's kept",
      <Rows
        list={[
          [
            "Plan, chat, facts, settings",
            "Until you replace or delete them, or leave Watts Next. The chat drops messages older than the last 20.",
          ],
          ["Check-ins", "60 days."],
          [
            "Session graphs",
            "About 13 months (400 days), and the same for Garmin's training effect on sessions from when Watts Next still used Garmin keys.",
          ],
          [
            "Daily numbers from Intervals.icu and Garmin",
            <>
              14 days. For what Garmin sends, see <a href="#garmin">If you connect Garmin directly</a>.
            </>,
          ],
          ["Nights from Apple Health", "28 days, or until you turn it off."],
          ["Watts Next sign-in", "90 days on each device, or until you sign out."],
          ["Connector sign-in", "1 hour for access tokens and 90 days for the tokens that renew them."],
          ["Accounts and keys", "Until you remove the key, or your account or member record is deleted."],
          [
            "Backups",
            "Encrypted copies of your plan, chat, check-ins, session results, settings and what your coach knows about you, made every day. Kept for 7 days, and one a week for 28 days. Your sign-ins, access and keys are never in them.",
          ],
          ["Email address", "Until you're approved, you take it off, or your request is declined."],
          [
            "Technical logs",
            "7 days at Cloudflare. They hold the address opened, technical details of the request such as your IP address, and errors, sometimes with a short piece of an AI answer.",
          ],
          [
            "Error records",
            "30 days. When something fails, what failed and the error message are saved and emailed to the person who runs the app, without your name, address or athlete id.",
          ],
        ]}
      />,
    ],
    [
      "safe",
      "How it's protected",
      <>
        <p>
          Your Intervals.icu access, your Garmin access, your Anthropic and Garmin keys and your email address are
          encrypted before they're stored, and so are the daily backups. Everything travels over HTTPS. The rest of your
          data isn't encrypted separately, so the person who runs the app can see it in the database.
        </p>
        <p>
          Watts Next uses one cookie, to keep you signed in. Your browser also keeps recent pages and small choices,
          such as how a list is shown. There are no ads, analytics or tracking.
        </p>
      </>,
    ],
    [
      "rights",
      "Your choices and rights",
      <>
        <p>
          You can take back your consent at any time: delete your Watts Next data in Settings, or on the waiting page
          before you're in. Watts Next can't make a plan without health data and AI, so it stops working for you then.
          What was done before stays lawful.
        </p>
        <p>
          You can also ask for a copy of your data, have something corrected or deleted, or object to how it's used.
          Write to <Contact />. If you think your data is handled wrongly, you can complain to the data protection
          authority where you live.
        </p>
      </>,
    ],
    [
      "choices",
      "Deleting your data",
      <>
        <h3>Watts Next</h3>
        <p>
          Press <b>Delete my Watts Next data</b> at the bottom of Settings. It removes your account, keys, plan, chat,
          check-ins, backups and everything else listed above, and takes the plan's upcoming workouts off your
          Intervals.icu calendar. Your activities there stay.
        </p>
        <h3>The connector</h3>
        <p>
          Remove it in Claude or ChatGPT, and write to <Contact /> to have your member record deleted. You can remove
          your Garmin key yourself on the <a href={`${base}/garmin`}>Garmin page</a>.
        </p>
        <h3>Both</h3>
        <p>
          To stop all access to your training data, remove the app in your Intervals.icu settings. Deleting your data in
          one leaves the other as it is. Watts Next used Garmin keys until December 2026. If you added one there and use
          the connector too, the connector now has it, and you can remove it on its Garmin page.
        </p>
        <h3>What takes a little longer</h3>
        <p>
          Deleted data can still be recovered from Cloudflare's database history for 7 days. A single thing you delete
          or change while you stay, such as a fact or a chat message, is gone from the last backup after 28 days.
          Technical logs run out after 7 days too. If you're signed in on another device, that sign-in, which holds only
          your athlete id, runs out within 90 days.
        </p>
      </>,
    ],
    [
      "contact",
      "Contact",
      <>
        <p>{RUN_BY}, runs Watts Next and the connector and is responsible for the data in them.</p>
        <p>
          Questions about your data, or something you want deleted? Write to <Contact />.
        </p>
      </>,
    ],
    [
      "changes",
      "Changes to this page",
      <p>
        When what's stored or who handles it changes, this page changes too, with a new date at the top. If it changes
        what you agreed to, Watts Next asks you again.
      </p>,
    ],
  ];
  return legalPage({
    title: "Privacy policy",
    name: watts ? "Watts Next" : APP_NAME,
    icon: watts ? <WattsMark /> : <ConnectorMark />,
    home: watts ? home + "/" : base + "/join",
    lead: `What Watts Next and the ${APP_NAME} connector store about you, who else handles it, and how to delete it.`,
    updated: UPDATED,
    short: [
      ["Never sold, no ads", "Your data is used to run these features. It isn't sold or used for advertising."],
      ["A small personal project", `Run by ${RUN_BY}.`],
      ["AI reads your training data", "That's how the coach works. The companies behind it are listed below."],
      ["You can delete it", "Watts Next has a button for it in Settings."],
    ],
    sections,
    end: (
      <>
        This policy covers <b>{WATTS_HOST}</b> and the connector at <b>{MCP_URL.replace("https://", "")}</b>, and their
        earlier addresses.
      </>
    ),
  });
}
