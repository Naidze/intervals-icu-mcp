// Puts what's new in a build into TestFlight ("What to Test"), from app/CHANGELOG.md:
//   node app/tools/testnotes.mjs 202612290847   that build: its own section, or "Next" if it has none
//   node app/tools/testnotes.mjs all            every build that has a section
//   node app/tools/testnotes.mjs check          is there a "Next" to send? (before a build is made)
// Signs in with an App Store Connect API key: AuthKey_<id>.p8 in ~/.appstoreconnect/private_keys. A team's key also
// needs its issuer id, in a file named "issuer" beside it; a person's own key doesn't. The key stays on the Mac and is never printed.
import { createPrivateKey, sign } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const APP = "cc.wattsnext.app",
  API = "https://api.appstoreconnect.apple.com",
  MOST = 4000;
const stop = (why) => {
  console.error(why);
  process.exit(1);
};

/** The sections of the changelog, by the name after "## ". */
export function sections(text) {
  const out = new Map();
  for (const part of text.split(/^## /m).slice(1)) {
    const end = part.indexOf("\n"),
      name = part
        .slice(0, end < 0 ? undefined : end)
        .trim()
        .split(" ")[0],
      body = end < 0 ? "" : part.slice(end).trim();
    if (body) out.set(name, body);
  }
  return out;
}

/** The notes as Apple takes them: it refuses all of them over one emoji or sign like ✓, so those are left out. */
export const plain = (text) =>
  text
    .replace(/[\p{So}\p{Cs}\u200d\ufe0f]/gu, "")
    .replace(/ ?\( *\)/g, "")
    .replace(/(\S) {2,}/g, "$1 ")
    .replace(/ +([.,;:!?)]|$)/gm, "$1");

const b64 = (x) => Buffer.from(typeof x === "string" ? x : JSON.stringify(x)).toString("base64url");
function token() {
  const dir = process.env.ASC_KEYS || join(homedir(), ".appstoreconnect/private_keys"),
    files = existsSync(dir) ? readdirSync(dir).filter((f) => /^(Auth|Api)Key_\w+\.p8$/.test(f)) : [];
  if (files.length !== 1)
    stop(
      files.length
        ? `More than one key in ${dir}: keep one.`
        : `No App Store Connect key in ${dir}, so TestFlight gets no notes. How to make one: app/README.md`,
    );
  const now = Math.floor(Date.now() / 1000),
    at = join(dir, "issuer"),
    iss = existsSync(at) && readFileSync(at, "utf8").trim();
  const body = `${b64({ alg: "ES256", kid: files[0].slice(files[0].indexOf("_") + 1, -3), typ: "JWT" })}.${b64({ ...(iss ? { iss } : { sub: "user" }), iat: now, exp: now + 600, aud: "appstoreconnect-v1" })}`;
  return `${body}.${sign("sha256", Buffer.from(body), { key: createPrivateKey(readFileSync(join(dir, files[0]))), dsaEncoding: "ieee-p1363" }).toString("base64url")}`;
}
async function ask(path, method = "GET", data) {
  const r = await fetch(API + path, {
    method,
    headers: { authorization: `Bearer ${token()}`, "content-type": "application/json" },
    body: data && JSON.stringify({ data }),
  });
  if (!r.ok) stop(`Apple answered ${r.status}: ${(await r.text()).slice(0, 500)}`);
  return (await r.json()).data;
}

async function put(app, build, notes, wait) {
  const text = plain(notes);
  if (text.length > MOST) stop(`The notes for ${build} are longer than Apple's ${MOST} characters.`);
  // A build shows up some minutes after it was sent.
  for (let left = wait ? 40 : 1; left; left--) {
    const [b] = await ask(`/v1/builds?filter[app]=${app}&filter[version]=${build}`);
    if (b) {
      const has = (await ask(`/v1/builds/${b.id}/betaBuildLocalizations`)).find((x) =>
        x.attributes.locale.startsWith("en"),
      );
      if (has)
        await ask(`/v1/betaBuildLocalizations/${has.id}`, "PATCH", {
          type: "betaBuildLocalizations",
          id: has.id,
          attributes: { whatsNew: text },
        });
      else
        await ask("/v1/betaBuildLocalizations", "POST", {
          type: "betaBuildLocalizations",
          attributes: { locale: "en-US", whatsNew: text },
          relationships: { build: { data: { type: "builds", id: b.id } } },
        });
      return console.log(`${build}: notes are in TestFlight`);
    }
    if (left > 1) await new Promise((r) => setTimeout(r, 30_000));
  }
  console.error(`${build}: not in App Store Connect${wait ? " after 20 minutes; run this again later" : ""}`);
  process.exitCode = 1;
}

if (import.meta.main) {
  const what = process.argv[2],
    notes = sections(readFileSync(new URL("../CHANGELOG.md", import.meta.url), "utf8"));
  if (what === "check")
    process.exit(notes.has("Next") ? 0 : stop('Write what\'s new under "## Next" in app/CHANGELOG.md first.'));
  if (what !== "all" && !/^\d{12}$/.test(what || "")) stop("Which build? A number, or: all");
  if (what !== "all" && !notes.has(what) && !notes.has("Next")) stop(`Nothing in app/CHANGELOG.md for ${what}.`);
  const app = (await ask(`/v1/apps?filter[bundleId]=${APP}`))[0]?.id || stop(`This key can't see ${APP}.`);
  if (what === "all") for (const [n, text] of notes) n !== "Next" && (await put(app, n, text, false));
  else await put(app, what, notes.get(what) || notes.get("Next"), true);
}
