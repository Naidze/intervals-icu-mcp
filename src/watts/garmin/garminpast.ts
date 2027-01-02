// The two weeks before a rider signed in at Garmin, when they used a Garmin key here until December 2026. Watts Next read
// those days with the key each time and never kept them, and Garmin sends only what's new. So they're brought over once:
// read by the connector with the key it has now, or else from the Readiness page's own copies (watts:garmin:<date>, 14 days).
//
// They're kept as if Garmin had sent them (watts:gday:<date>), so they go after 60 days and on disconnecting. garminPast on
// the account says it was done: after a rider deletes their data by disconnecting, it isn't brought back.

import { addDays } from "../../util.js";
import type { Day, Env } from "../../types.js";
import { readAccount, updateAccount } from "../account/account.js";
import { KEEP_DAYS } from "./garminplan.js";
import { dayKey } from "./garminsent.js";
import { updateRecord } from "../record.js";

const DAYS = 14; // as far back as any chart shows stress or sleep stages
// Every day is a database query, of the 50 a request may use. A request that has already used this many leaves it for the next.
const BUSY = 20;

/** Sleep stages and stress from the copies made while the key was in use, the newest copy of a day first. */
async function fromCopies(env: Env, days: Day[]) {
  const out: Record<Day, any> = {};
  for (const s of await Promise.all(
    days.map((d) => env.USERS.get<any>("watts:garmin:" + d, "json").catch(() => null)),
  )) {
    for (const n of s?.sleep?.nights || []) {
      if (n.deep || n.light)
        (out[n.d] ||= {}).sleep ||= {
          secs: n.secs,
          deep: n.deep * 60,
          light: n.light * 60,
          rem: n.rem * 60,
          awake: n.awake * 60,
          score: n.score ?? undefined,
        };
    }
    for (const [d, avg] of s?.stress?.days || []) (out[d] ||= {}).daily ||= { stressAvg: avg };
  }
  return out;
}

export async function bringGarminPast(env: Env, rider: any, today: Day) {
  if (!rider?.hadGarminKey || rider.garminPast || !rider.garminLink || rider.garminLink.paused) return;
  if (((env.USERS as any).used?.() || 0) > BUSY) return;
  const days = Array.from({ length: DAYS }, (_, i) => addDays(today, -i)); // newest first
  // Null: they have no key there. Undefined: it didn't answer, and is asked again next time.
  const read = await env.MCP?.garminPast(String(rider.athleteId), days.at(-1)!, today).catch(
    (e: any) => void console.log("Garmin's past days not read:", String(e?.message || e)),
  );
  const past = read || (await fromCopies(env, days));
  const found = days.filter((d) => past[d]);
  // Only what's missing: what Garmin sent itself is newer.
  await Promise.all(
    found.map((d) =>
      updateRecord(
        env,
        dayKey(d),
        (old) => {
          const next = { ...past[d], ...old };
          return Object.keys(next).length > Object.keys(old || {}).length ? next : undefined;
        },
        { expirationTtl: KEEP_DAYS * 86400 },
      ),
    ),
  );
  if (read !== undefined)
    await updateAccount(env, rider.athleteId, (rec) => ({ ...rec, garminPast: new Date().toISOString() }));
  // Disconnected while this was being saved: it goes too.
  if (!(await readAccount(env, rider.athleteId))?.garminLink)
    await Promise.all(found.map((d) => env.USERS.delete(dayKey(d))));
}
