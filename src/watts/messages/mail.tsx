// The emails Watts Next sends, all optional: without their settings nothing is sent and nothing is asked for.
//
//   to the owner  "Tomas wants to join", when a new rider signs in. Cloudflare's own email (binding EMAIL), which on the
//                 free plan only goes to addresses confirmed in the account: the OWNER_EMAIL variable.
//   to a rider    "You're in", when the owner approves them. Sent by Resend (RESEND_API_KEY secret) to the address on their
//                 Intervals.icu account, or the one they gave instead on the waiting page, where they can also
//                 take it off. It's kept, encrypted, on their account record
//                 (approvalEmail, account.ts) and deleted once they're approved, whether or not the email went out.
//   to riders     "Garmin Connect is here", once, when the owner presses the button under Riders in Settings. The address is
//                 read from Intervals.icu for it and not kept (garminmail.ts).
//   to the owner  alerts when something keeps failing (alerts.ts), the same way as the first.
//
// A failed email never stops a sign-in or an approval.

import { WATTS_HOST } from "../../config.js";
import { openSecret, sealSecret } from "../../util.js";
import { render } from "../../jsx.js";
import { garminAppReady } from "../../garmin/connect.js";
import { readAccount, updateAccount } from "../account/account.js";
import type { Env } from "../../types.js";

const HOME = "https://" + WATTS_HOST;
const FROM = { name: "Watts Next", email: "hello@" + WATTS_HOST }; // the only sender the binding allows (wrangler.toml)
const REPLY_TO = "privacy@" + WATTS_HOST; // forwarded to the owner by Cloudflare Email Routing
const TIMEOUT_MS = 8000;

export interface Mail {
  subject: string;
  text: string;
  html: string;
}

export const ownerMailReady = (env: Env) => !!(env.EMAIL && env.OWNER_EMAIL);
export const riderMailReady = (env: Env) => !!env.RESEND_API_KEY;

// ---- sending ----

async function sendToOwner(env: Env, mail: Mail) {
  await env.EMAIL!.send({ from: FROM, to: env.OWNER_EMAIL!, ...mail });
}

// key: the same key within 24 hours is sent only once, so trying again can't send it twice.
export async function sendToRider(env: Env, to: string, mail: Mail, key: string) {
  const once = () =>
    fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        authorization: "Bearer " + env.RESEND_API_KEY,
        "content-type": "application/json",
        "idempotency-key": key,
        "user-agent": "watts-next",
      },
      body: JSON.stringify({ from: `${FROM.name} <${FROM.email}>`, to: [to], reply_to: REPLY_TO, ...mail }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  let res = await once().catch(() => null);
  if (!res || res.status === 429 || res.status >= 500) res = await once();
  if (!res.ok)
    throw new Error(
      `Resend ${res.status}: ${String((await res.json<any>().catch(() => null))?.message || "no reason given").slice(0, 200)}`,
    );
}

// Why an email failed, without the address it was for (providers may repeat it).
export const reason = (e: any) =>
  String(e?.message || e)
    .replace(/[^\s<>"'(]+@[^\s<>"'),]+/g, "(address)")
    .slice(0, 240);

/** Tell the owner that someone asked to join. */
export async function tellOwner(env: Env, name: string) {
  if (!ownerMailReady(env)) return;
  await sendToOwner(env, joinMail(name)).catch((e) => console.log("email to the owner not sent:", reason(e)));
}

/** An alert (alerts.ts). Throws when it can't be sent. */
export async function mailAlert(env: Env, a: { title: string; lead: string; detail?: string; foot: string }) {
  if (!ownerMailReady(env)) throw new Error("OWNER_EMAIL isn't set");
  const url = HOME + "/settings#errors";
  await sendToOwner(env, {
    subject: "Watts Next: " + a.title,
    text: `${a.title}\n\n${a.lead}\n${a.detail ? `\n${a.detail}\n` : ""}\nErrors in Settings: ${url}\n\n${a.foot}\n`,
    html: layout({ ...a, button: ["Open errors in Settings", url] }),
  });
}

/** Tell an approved rider they're in, then forget their address. "none": there is none. */
export async function tellApproved(env: Env, athleteId: string): Promise<"sent" | "failed" | "none"> {
  const rec = await readAccount(env, athleteId);
  if (!rec?.approvalEmail) return "none";
  let out: "sent" | "failed" = "failed";
  try {
    if (!riderMailReady(env)) throw new Error("RESEND_API_KEY isn't set");
    await sendToRider(
      env,
      String(await openSecret(env, rec.approvalEmail)),
      approvedMail(rec.name),
      `approved-${athleteId}-${rec.approvalEmailAt}`,
    );
    out = "sent";
  } catch (e) {
    console.log("approval email not sent:", reason(e));
  }
  await setApprovalEmail(env, athleteId, null).catch((e) => console.log("address not deleted:", reason(e)));
  return out;
}

/** The emails to the owner's own address, to check the setup. What went wrong, or null for each that was sent. */
export async function testMails(
  env: Env,
): Promise<{ owner: string | null; rider: string | null; garmin?: string | null }> {
  const why = (ready: boolean, send: () => Promise<void>) =>
    ready ? send().then(() => null, reason) : Promise.resolve("not set up");
  const [owner, rider, garmin] = await Promise.all([
    why(ownerMailReady(env), () => sendToOwner(env, joinMail("Test Rider"))),
    why(riderMailReady(env) && !!env.OWNER_EMAIL, () =>
      sendToRider(env, env.OWNER_EMAIL!, approvedMail("Test Rider"), "test-" + crypto.randomUUID()),
    ),
    garminAppReady(env)
      ? why(riderMailReady(env) && !!env.OWNER_EMAIL, () =>
          sendToRider(env, env.OWNER_EMAIL!, garminMail("Test Rider", true), "test-" + crypto.randomUUID()),
        )
      : undefined,
  ]);
  return { owner, rider, ...(garmin === undefined ? {} : { garmin }) };
}

// ---- the waiting rider's address ----

/** The address as typed, tidied; null when it can't be one. */
export function cleanEmail(x: unknown) {
  const s = String(x || "").trim();
  return s.length <= 254 && /^[^\s@<>()",;:\\[\]]+@[^\s@<>()",;:\\[\]]+\.[^\s@<>()",;:\\[\].]{2,}$/.test(s) ? s : null;
}

/** Keep (or with null, forget) where to send the "You're in" email. */
export async function setApprovalEmail(env: Env, athleteId: string, email: string | null) {
  const sealed = email ? await sealSecret(env, email) : null;
  return updateAccount(env, athleteId, (rec) => {
    if (!sealed && !rec.approvalEmail) return undefined;
    const { approvalEmail: _, approvalEmailAt: __, ...rest } = rec;
    return sealed ? { ...rest, approvalEmail: sealed, approvalEmailAt: new Date().toISOString() } : rest;
  });
}
export const approvalEmail = (env: Env, rec: any): Promise<string | null> =>
  rec?.approvalEmail
    ? openSecret(env, rec.approvalEmail).then(
        (v) => String(v),
        () => null,
      )
    : Promise.resolve(null);

// ---- the texts ----

// Names come from Intervals.icu: one line, not too long.
const oneLine = (s: unknown) =>
  String(s || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60);

export function joinMail(name: string): Mail {
  const who = oneLine(name) || "A new rider";
  const url = HOME + "/settings#riders";
  return {
    subject: `${who} wants to join Watts Next`,
    text: `${who} signed in with Intervals.icu and is waiting for you to approve them.\n\nOpen Riders in Settings: ${url}\n`,
    html: layout({
      title: `${who} wants to join`,
      lead: "They signed in with Intervals.icu and are waiting for you to approve them.",
      button: ["Open Riders in Settings", url],
      foot: "You get this because you run Watts Next.",
    }),
  };
}

const STEPS: [string, string][] = [
  [
    "Connect your devices",
    `Garmin, Wahoo, Zwift, MyWhoosh and others connect through Intervals.icu. ${WATTS_HOST}/connect has the steps for each.`,
  ],
  [
    "Set your goal",
    "Pick a race, an FTP goal or just staying fit, and the days you can train. Your first week is then ready.",
  ],
  ["Say how you feel each morning", "Today's workout can get easier after a bad night."],
  [
    "Put it on your phone",
    "Add it to your home screen, then turn on notifications in Settings to hear from your coach.",
  ],
];

export function approvedMail(name: unknown): Mail {
  const first = oneLine(name).split(" ")[0];
  const title = first ? `You're in, ${first}` : "You're in";
  const lead = "Watts Next is open for you. Sign in with Intervals.icu, the same way as before.";
  const foot = "You get this because you asked to join. Watts Next deletes your address after sending it.";
  return {
    subject: "You're in: Watts Next is open for you",
    text: `${title}\n\n${lead}\n${HOME}/\n\nTo start:\n${STEPS.map(([t, d], i) => `${i + 1}. ${t}. ${d}`).join("\n")}\n\n${foot}\nPrivacy policy: ${HOME}/privacy\n`,
    html: layout({ title, lead, button: ["Open Watts Next", HOME + "/"], steps: STEPS, foot, privacy: true }),
  };
}

const GARMIN_STEPS: [string, string][] = [
  ["Press Connect", "It's under Garmin in Settings."],
  ["Sign in at Garmin", "You choose there what to share. Watts Next never sees your password."],
  ["Sync your watch", "New data comes in with every sync. After your next night, your readiness goes by it."],
];
/** hadKey: they used a Garmin key of their own. */
export function garminMail(name: unknown, hadKey: boolean): Mail {
  const first = oneLine(name).split(" ")[0],
    title = "Garmin Connect is here";
  const lead = `${first ? first + ", you" : "You"} can now connect your Garmin to Watts Next. Your sleep, HRV, Body Battery, stress and sessions then come in by themselves.${hadKey ? " It replaces your Garmin key, which Watts Next no longer uses." : ""}`;
  const url = HOME + "/settings#garmin";
  const foot =
    "No Garmin? Then there's nothing to do. You get this because you train with Watts Next. Your address was read from Intervals.icu for this email and isn't kept.";
  return {
    subject: "You can now connect your Garmin to Watts Next",
    text: `${title}\n\n${lead}\n${url}\n\n${GARMIN_STEPS.map(([t, d], i) => `${i + 1}. ${t}. ${d}`).join("\n")}\n\n${foot}\nPrivacy policy: ${HOME}/privacy#garmin\n`,
    html: layout({ title, lead, button: ["Connect Garmin", url], steps: GARMIN_STEPS, foot, privacy: true }),
  };
}

// Tables and inline styles: many mail apps drop everything else, so these stay here and not in a style file.
const FONT = "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;";
const TABLE = { role: "presentation", cellpadding: "0", cellspacing: "0", border: 0 };

const StepRow = ({ n, title, text }: { n: number; title: string; text: string }) => (
  <tr>
    <td width="44" valign="top" style="padding:0 0 20px">
      <table {...TABLE}>
        <tr>
          <td
            width="28"
            height="28"
            align="center"
            bgcolor="#1f7a5a"
            style={`border-radius:14px;color:#ffffff;${FONT}font-size:14px;font-weight:700;line-height:28px`}
          >
            {n}
          </td>
        </tr>
      </table>
    </td>
    <td valign="top" style={`padding:2px 0 20px;${FONT}font-size:16px;line-height:24px;color:#56615c`}>
      <b style="color:#17201c">{title}</b>
      <br />
      {text}
    </td>
  </tr>
);

interface Layout {
  title: string;
  lead: string;
  detail?: string;
  button: [label: string, url: string];
  steps?: [string, string][];
  foot: string;
  /** With a link to the privacy policy. */
  privacy?: boolean;
}

function layout({ title, lead, detail = "", button, steps = [], foot, privacy = false }: Layout) {
  const mail = (
    <html lang="en">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width,initial-scale=1" />
        <title>{title}</title>
      </head>
      <body style="margin:0;padding:0;background:#eef2f0">
        <table {...TABLE} width="100%" bgcolor="#eef2f0">
          <tr>
            <td align="center" style="padding:24px 12px">
              <table
                {...TABLE}
                width="100%"
                style="max-width:560px;background:#ffffff;border-radius:16px;overflow:hidden"
              >
                <tr>
                  <td bgcolor="#1a6a4d" style={`padding:28px 28px 36px;color:#ffffff;${FONT}`}>
                    <table {...TABLE}>
                      <tr>
                        <td>
                          <img
                            src={`${HOME}/icon-192.png`}
                            width="36"
                            height="36"
                            alt=""
                            style="display:block;border-radius:10px"
                          />
                        </td>
                        <td style={`padding-left:12px;color:#ffffff;${FONT}font-size:18px;font-weight:700`}>
                          Watts Next
                        </td>
                      </tr>
                    </table>
                    <h1 style="margin:28px 0 0;color:#ffffff;font-size:32px;line-height:38px;letter-spacing:-0.5px">
                      {title}
                    </h1>
                    <p style="margin:12px 0 24px;color:#dcefe6;font-size:17px;line-height:26px">{lead}</p>
                    <table {...TABLE}>
                      <tr>
                        <td bgcolor="#ffffff" style="border-radius:12px">
                          <a
                            href={button[1]}
                            style={`display:inline-block;padding:14px 22px;color:#14513b;${FONT}font-size:16px;font-weight:700;text-decoration:none`}
                          >
                            {button[0]}
                          </a>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
                {steps.length ? (
                  <tr>
                    <td style="padding:28px 28px 4px">
                      <table {...TABLE} width="100%">
                        {steps.map(([step, text], i) => (
                          <StepRow n={i + 1} title={step} text={text} />
                        ))}
                      </table>
                    </td>
                  </tr>
                ) : null}
                {detail ? (
                  <tr>
                    <td style="padding:28px 28px 0">
                      <p style="margin:0;padding:14px 16px;background:#eef2f0;border-radius:10px;color:#17201c;font-family:Menlo,Consolas,monospace;font-size:13px;line-height:20px;word-break:break-word">
                        {detail}
                      </p>
                    </td>
                  </tr>
                ) : null}
                <tr>
                  <td
                    style={`padding:${steps.length ? "0" : "20px"} 28px 28px;${FONT}font-size:13px;line-height:20px;color:#6b7671`}
                  >
                    {foot}
                    {privacy ? (
                      <>
                        {" "}
                        <a href={`${HOME}/privacy`} style="color:#1f7a5a">
                          Privacy policy
                        </a>
                      </>
                    ) : null}
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
      </body>
    </html>
  );
  return "<!doctype html>" + render(mail);
}
