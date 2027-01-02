// Owner only: the daily backups of each rider (src/db/backup.ts), and putting one back.

import { dayLabel } from "../days.js";
import { listBackups, restore } from "../../db/backup.js";
import { report } from "../messages/alerts.js";
import { wattsPage } from "../ui/layout.js";
import { listRiders } from "./rider.js";

/** A database time ("2026-12-23 14:05:00", UTC) as how long ago it was. */
export function ago(at: string, now = Date.now()) {
  const min = Math.max(0, Math.round((now - Date.parse(at.replace(" ", "T") + "Z")) / 60000));
  if (min < 60) return min < 2 ? "just now" : `${min} min ago`;
  return min < 1440 ? `${Math.floor(min / 60)} h ago` : min < 2880 ? "yesterday" : `${Math.floor(min / 1440)} days ago`;
}
const label = (name: string) =>
  name.length > 10 ? `${dayLabel(name.slice(0, 10))}, ${name.slice(11, 16)} UTC, before a restore` : dayLabel(name);

export async function backupsPage({ sharedEnv: env, base, url }: any) {
  const [all, riders] = await Promise.all([listBackups(env), listRiders(env).catch(() => ({}) as Record<string, any>)]);
  const ids = Object.keys(all).sort(
    (a, b) =>
      Number(b === "owner") - Number(a === "owner") || (riders[a]?.name || a).localeCompare(riders[b]?.name || b),
  );
  const nameOf = (id: string) => (id === "owner" ? "You" : riders[id]?.name || `Athlete ${id}`);
  const done = url.searchParams.get("done"),
    err = url.searchParams.get("err");
  return wattsPage(
    base,
    "Backups",
    <div class="tday">
      {done ? (
        <div class="flash ok">Restored. What was there before is saved in the list too, so you can go back.</div>
      ) : null}
      {err ? <div class="flash err">Not restored, and nothing changed: {err}</div> : null}
      <div class="hero">
        <div>
          <p class="eyebrow">
            <a href={`${base}/settings#backups`}>Settings</a>
          </p>
          <h1>Backups</h1>
        </div>
      </div>
      {ids.length ? (
        <section class="setgrp">
          {ids.map((id) => (
            <details class="stepsx">
              <summary>
                <span>{nameOf(id)}</span>
                <em>{all[id].length === 1 ? "1 copy" : `${all[id].length} copies`}</em>
              </summary>
              <div class="setin">
                <form
                  method="post"
                  action={`${base}/settings/backups`}
                  onsubmit={`return confirm('Replace the current plan, chat, check-ins, finished sessions and settings with this copy?')`}
                >
                  <input type="hidden" name="rider" value={id} />
                  <label for={"copy-" + id} class="mt-0">
                    Copy from
                  </label>
                  <select id={"copy-" + id} name="copy">
                    {all[id].map((name) => (
                      <option value={name}>{label(name)}</option>
                    ))}
                  </select>
                  <div class="cardfoot">
                    <span>Replaces what {id === "owner" ? "you have" : "they have"} now.</span>
                    <button class="ghost small" type="submit">
                      Restore
                    </button>
                  </div>
                </form>
              </div>
            </details>
          ))}
        </section>
      ) : (
        <p class="note">No backups yet. The first is made within a few hours.</p>
      )}
      <p class="note">
        A copy is made every day and kept for 7 days, Sunday's for 4 weeks. It holds the plan, coach chat, check-ins,
        finished sessions and settings. Sign-ins, Garmin and Anthropic keys and notification devices aren't in it, and a
        restore leaves them as they are. When a rider leaves, their copies are deleted.
      </p>
    </div>,
    { active: "/settings" },
  );
}

export async function restoreAction({ sharedEnv: env, base }: any, form: any) {
  const back = (q: string) =>
    new Response(null, { status: 303, headers: { location: `${base}/settings/backups?${q}` } });
  const rider = String(form.get("rider") || ""),
    copy = String(form.get("copy") || "");
  if (!env.WATTS_DB || !/^\w+$/.test(rider) || !/^\d{4}-\d\d-\d\d(T[\d:]{8})?$/.test(copy))
    return back("err=" + encodeURIComponent("Pick a copy first."));
  try {
    await restore(env, `backup:${rider}:${copy}`);
    return back("done=1");
  } catch (e: any) {
    await report(env, "Restoring a backup", e);
    return back("err=" + encodeURIComponent(String(e?.message || e).slice(0, 200)));
  }
}
