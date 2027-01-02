// The connector's end of the link (links.ts).

import { credOf } from "../credentials.js";
import { garminPast } from "../garmin/past.js";
import { handleRpc } from "../connector/mcprpc.js";
import type { Env } from "../types.js";
import { findMember, garminNow, saveMemberToken, takeGarminKey } from "../connector/users.js";
import type { McpLink } from "./links.js";

export const mcpLink = (env: Env): McpLink => ({
  signedIn: (athleteId, accessToken, scope) => saveMemberToken(env, athleteId, accessToken, scope),
  rpc: (message, { cred, garmin }) => handleRpc(message, { cred }, { guide: "", coach: "", env, garmin }),
  async member(athleteId) {
    const m = await findMember(env, athleteId);
    if (!m) return null;
    const { name, scope, tokenSavedAt } = m.rec;
    const cred: any = await credOf(env, m.rec);
    return { name, accessToken: cred?.token, apiKey: typeof cred === "string" ? cred : undefined, scope, tokenSavedAt };
  },
  async keepGarminKey(athleteId, theirs) {
    await takeGarminKey(env, athleteId, theirs);
  },
  async garminPast(athleteId, oldest, newest) {
    const m = await findMember(env, athleteId);
    const { garmin } = m ? await garminNow(env, m.rec) : { garmin: null };
    // A key Garmin no longer takes is no key.
    return (
      garmin &&
      garminPast(env, garmin, oldest, newest).catch((e) =>
        /rejected the API key/.test(String(e?.message)) ? null : Promise.reject(e),
      )
    );
  },
  async members() {
    const out = [];
    let cursor: string | undefined;
    do {
      const page: any = await env.USERS.list({ prefix: "athlete:", cursor });
      for (const k of page.keys) {
        const id = k.name.slice("athlete:".length);
        const m = await findMember(env, id);
        if (m) out.push({ id, name: m.rec.name });
      }
      cursor = page.list_complete ? undefined : page.cursor;
    } while (cursor);
    return out;
  },
});
