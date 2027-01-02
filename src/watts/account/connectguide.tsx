// How to connect each watch, bike computer and app to Intervals.icu, step by step, and how to make the optional
// Anthropic key. Shown on Set up (setup.tsx), on the public /connect page and, the key, in Settings.
//
// Intervals.icu's box names and what each brand takes were checked in December 2026 against its forum, ROUVY's help
// pages and current guides. A brand changes: fix it here only.

import type { Child } from "../../jsx.js";
import { wattsPage } from "../ui/layout.js";
import { Brand, Foot } from "./welcomepage.js";
import { marks, type Marked } from "../strength/marked.js";

const Out = ({ href, children }: { href: string; children: Child }) => (
  <a href={href} target="_blank" rel="noopener">
    {children}
  </a>
);
const IcuSettings = () => <Out href="https://intervals.icu/settings">Intervals.icu settings</Out>;

interface Device {
  id: string;
  name: string;
  /** What goes through, in a few words. */
  does: string;
  steps: Child[];
  /** Signed in to Watts Next: shorter, as it turns the switches on itself (turnOn, devices.ts). */
  short?: Child[];
  /** Where to go, as a button under the steps. */
  open?: [name: string, href: string];
  notes?: Child[];
  /** Something extra that can be done later. */
  more?: { title: string; why: Child; steps: Child[]; notes: Child[] };
}
const BOTH = "Workouts and activities",
  ONLY_IN = "Activities only";

// The brands connected from Intervals.icu's own settings differ only in names and boxes.
const viaIcu = (
  name: string,
  { signIn = name, sleep = false, send = true }: { signIn?: string; sleep?: boolean; send?: boolean } = {},
): Child[] => [
  <>
    Open <IcuSettings />, go to <b>Connections</b> and find <b>{name}</b>.
  </>,
  <>
    Press <b>Connect</b>, sign in to {signIn} and allow everything it asks for.
  </>,
  <>
    Back in Intervals.icu, tick <b>Download activities</b>
    {sleep ? (
      <>
        {send ? "," : " and"} <b>Download wellness data</b> (sleep, HRV, resting heart rate)
      </>
    ) : null}
    {send ? (
      <>
        {" "}
        and <b>Upload planned workouts</b>
      </>
    ) : null}
    .
  </>,
];

export const GARMIN_EXPORT_URL = "https://www.garmin.com/account/datamanagement/";
const ICU: [string, string] = ["Open Intervals.icu", "https://intervals.icu/settings"];
const shortIcu = (name: string, signIn = name): Child[] => [
  <>
    In Intervals.icu, go to <b>Connections</b>, find <b>{name}</b> and press <b>Connect</b>.
  </>,
  <>Sign in to {signIn} and allow everything it asks for.</>,
  <>Come back here. No boxes to tick: Watts Next checks what's still off and turns it on with one tap.</>,
];

const DEVICES: Device[] = [
  {
    id: "garmin",
    name: "Garmin",
    does: BOTH,
    short: shortIcu("Garmin", "Garmin Connect"),
    open: ICU,
    steps: [
      ...viaIcu("Garmin", { signIn: "Garmin Connect", sleep: true }),
      <>Sync your watch or Edge with the Garmin Connect app. Your workouts are then under Training, Workouts.</>,
    ],
    more: {
      title: "Optional: bring in your Garmin history",
      why: "Only activities from after you connect come in by themselves. With your older ones, your fitness starts from your real training.",
      steps: [
        <>
          Open <Out href={GARMIN_EXPORT_URL}>Garmin's data management page</Out> and sign in.
        </>,
        <>
          Choose <b>Export Your Data</b> and request the export. Garmin emails you a link, often within two days, but it
          can take up to 30.
        </>,
        <>
          In that email, <b>copy the download link</b>: hold it on a phone, right-click it on a computer. Don't download
          the file, it's often too big to upload.
        </>,
        <>
          In <IcuSettings />, under <b>Connections</b>, press <b>Import All Garmin Data</b> in the Garmin box and paste
          the link.
        </>,
      ],
      notes: [
        "Intervals.icu does the rest in the background. With many years of training that can take more than a day. The link in the email stops working after a while, so use it soon.",
      ],
    },
  },
  {
    id: "wahoo",
    name: "Wahoo",
    does: BOTH,
    short: shortIcu("Wahoo"),
    open: ICU,
    steps: [
      ...viaIcu("Wahoo"),
      <>Sync your ELEMNT with the Wahoo app. Today's workout shows up there and on the computer.</>,
    ],
  },
  {
    id: "mywhoosh",
    name: "MyWhoosh",
    does: BOTH,
    open: ["Open MyWhoosh", "https://event.mywhoosh.com"],
    steps: [
      <>
        Sign in at <Out href="https://event.mywhoosh.com">event.mywhoosh.com</Out> and open your <b>Profile</b>.
      </>,
      <>
        Go to <b>Connections</b>, find <b>Intervals.icu</b> and press <b>Connect</b>.
      </>,
      <>Sign in to Intervals.icu and allow it. The button changes to Disconnect when it worked.</>,
      <>Your workout is in the calendar in MyWhoosh on its day.</>,
    ],
    notes: ["Set the same FTP in MyWhoosh as here."],
  },
  {
    id: "zwift",
    name: "Zwift",
    does: BOTH,
    short: shortIcu("Zwift"),
    open: ICU,
    steps: [...viaIcu("Zwift"), <>Restart Zwift. Today's workout is in the workout list.</>],
    notes: [
      "Set the same FTP in Zwift as here, or the watts will be off.",
      <>
        For older rides, press <b>Download old data</b> in the Zwift box: up to a year comes over.
      </>,
    ],
  },
  {
    id: "rouvy",
    name: "ROUVY",
    does: BOTH,
    open: ["Open ROUVY", "https://riders.rouvy.com"],
    steps: [
      <>
        Sign in at <Out href="https://riders.rouvy.com">riders.rouvy.com</Out>, press your profile icon and open{" "}
        <b>Connected Apps and Devices</b>.
      </>,
      <>
        Under <b>Connected Apps</b>, find <b>Intervals.icu</b> and press <b>Connect</b>.
      </>,
      <>Sign in to Intervals.icu and allow it.</>,
      <>Today's workout shows up in ROUVY as the workout of the day.</>,
    ],
    notes: ["ROUVY takes rides set in watts. Rides set by heart rate may not show up."],
  },
  {
    id: "karoo",
    name: "Hammerhead Karoo",
    does: BOTH,
    steps: [
      <>Update your Karoo to the latest software.</>,
      <>
        Connect Intervals.icu <b>on the Karoo itself</b>, where you link other accounts. It can't be started from
        Intervals.icu.
      </>,
      <>Sign in to Intervals.icu and allow it to read your calendar and add activities.</>,
      <>Check that Intervals.icu is listed among your linked accounts on the Hammerhead Dashboard.</>,
    ],
    notes: ["The Karoo takes rides set in watts. Rides set by heart rate may not show up."],
  },
  {
    id: "coros",
    name: "COROS",
    does: BOTH,
    short: shortIcu("COROS"),
    open: ICU,
    steps: [
      ...viaIcu("COROS", { sleep: true }),
      <>Sync your watch with the COROS app. Your workouts are in its training calendar.</>,
    ],
  },
  {
    id: "suunto",
    name: "Suunto",
    does: BOTH,
    short: shortIcu("Suunto"),
    open: ICU,
    steps: [
      ...viaIcu("Suunto", { sleep: true }),
      <>Sync your watch with the Suunto app. Your workouts are on the watch, under Guides.</>,
    ],
  },
  {
    id: "polar",
    name: "Polar",
    does: ONLY_IN,
    short: shortIcu("Polar"),
    open: ICU,
    steps: viaIcu("Polar", { sleep: true, send: false }),
    notes: [
      "Polar doesn't take planned workouts from Intervals.icu. Follow the steps from Today on your phone instead.",
    ],
  },
  {
    id: "apple",
    name: "Apple Watch",
    does: "Needs a helper app",
    steps: [
      <>
        On your iPhone, install{" "}
        <Out href="https://apps.apple.com/us/app/intervals-icu-companion/id6739638454">Intervals.icu Companion</Out>.
        It's free and made by someone else, not by Intervals.icu or Watts Next.
      </>,
      <>Sign in to Intervals.icu in it and let it read Apple Health.</>,
      <>Turn on the sync for activities and for sleep and HRV. It can send planned workouts to the watch too.</>,
    ],
  },
  {
    id: "strava",
    name: "Only Strava",
    does: "Doesn't work",
    steps: [
      <>Strava doesn't let Intervals.icu pass your activities on, so Watts Next can't see them.</>,
      <>Find the brand that records your rides in this list and connect that instead. Strava can stay connected.</>,
    ],
  },
  {
    id: "other",
    name: "Something else",
    does: "Amazfit, HUAWEI, iGPSPORT...",
    steps: [
      <>
        Open <IcuSettings />, go to <b>Connections</b> and look for your brand. Amazfit, HUAWEI, iGPSPORT, SIGMA,
        Magene, Oura and WHOOP are there too.
      </>,
      <>
        Press <b>Connect</b> and tick every box you see for activities, wellness and planned workouts.
      </>,
      <>Not listed? If its app can send rides to Garmin, Wahoo or another brand here, connect that one.</>,
    ],
  },
];

export const Steps = ({ steps }: { steps: Child[] }) => (
  <ol class="howto">
    {steps.map((s) => (
      <li>{s}</li>
    ))}
  </ol>
);

/** A row per brand; one open at a time. on: the brands already connected, for a signed-in rider (without it: the public page). */
export const DeviceGuide = ({ on }: { on?: string[] }) => (
  <div class="devs">
    {DEVICES.map((d) => (
      <details class="stepsx" id={`dev-${d.id}`} name="device" data-on={on?.includes(d.id) ? "1" : undefined}>
        <summary>
          <span>{d.name}</span>
          <em class={on?.includes(d.id) ? "good" : undefined}>{on?.includes(d.id) ? "Connected" : d.does}</em>
        </summary>
        <div class="setin">
          <Steps steps={(on && d.short) || d.steps} />
          {on && d.open ? (
            <p>
              <a class="btn small" href={d.open[1]} target="_blank" rel="noopener">
                {d.open[0]}
              </a>
            </p>
          ) : null}
          {d.notes?.map((n) => (
            <p class="note">{n}</p>
          ))}
          {d.more && !on ? (
            <>
              <h4 class="devmore">{d.more.title}</h4>
              <p class="note">{d.more.why}</p>
              <Steps steps={d.more.steps} />
              {d.more.notes.map((n) => (
                <p class="note">{n}</p>
              ))}
            </>
          ) : null}
        </div>
      </details>
    ))}
  </div>
);
/** What to know whatever the brand. */
export const DeviceNotes = () => (
  <>
    <p class="note">
      Planned workouts reach most devices for the next 7 days, and new ones are added each day. Nothing there? Check the
      box for planned workouts, then sync the device.
    </p>
    <p class="note">If two devices record the same ride, it can show up twice. Delete one copy in Intervals.icu.</p>
  </>
);

export const CLAUDE_STEPS: Marked[] = [
  {
    text: "Make an account at platform.claude.com, Anthropic's site for API keys.",
    links: [{ text: "platform.claude.com", open: "https://platform.claude.com" }],
  },
  {
    text: "Under Billing, buy $5 of credit. Leave auto-reload off and it can never cost more. Credit lasts a year.",
    bold: ["Billing"],
  },
  {
    text: "Under API keys, press Create key and give it a name. If it asks when the key expires, pick the longest.",
    links: [{ text: "API keys", open: "https://platform.claude.com/settings/keys" }],
    bold: ["Create key"],
  },
  { text: "Copy the key right away. It's shown only once. Paste it here." },
];
export const ClaudeKeySteps = () => (
  <Steps
    steps={CLAUDE_STEPS.map((s) => (
      <>
        {marks(s).map(({ text, open, bold }) => (open ? <Out href={open}>{text}</Out> : bold ? <b>{text}</b> : text))}
      </>
    ))}
  />
);

/** /connect: the device guide for anyone, before they've signed in or while they wait to be let in. */
export function connectPage(base: string) {
  return wattsPage(
    base,
    "Connect your devices",
    <>
      <section class="w-hero w-short">
        <div class="w-in">
          <div class="w-text">
            <Brand base={base} />
            <h1>Connect your devices</h1>
            <p class="w-lede">
              Watts Next works through Intervals.icu, a free training site. Your rides and sleep come in from there, and
              your workouts go out to your devices.
            </p>
          </div>
        </div>
      </section>
      <section class="w-sec tday w-guide">
        <h2>1. Make an Intervals.icu account</h2>
        <p>
          Sign up at <Out href="https://intervals.icu">intervals.icu</Out>. Already have an account? Use that one.
        </p>
        <h2>2. Pick what you ride or run with</h2>
        <p>Connect everything you use, for example Garmin for outside and MyWhoosh for the trainer.</p>
        <DeviceGuide />
        <DeviceNotes />
        <h2>3. Come back here</h2>
        <p>Sign in to Watts Next with the same Intervals.icu account.</p>
        <a class="btn w-go" href={`${base}/`}>
          Open Watts Next
        </a>
      </section>
      <Foot base={base} />
    </>,
    { welcome: true },
  );
}
