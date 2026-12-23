// The connector's end of the link (links.ts).

import { credOf } from "../credentials.js";
import { handleRpc } from "../mcprpc.js";
import type { Env } from "../types.js";
import { findMember, saveMemberToken } from "../users.js";
import { openSecret } from "../util.js";
import type { McpLink } from "./links.js";

export const mcpLink = (env: Env): McpLink => ({
  signedIn: (athleteId, accessToken, scope) => saveMemberToken(env, athleteId, accessToken, scope),
  rpc: (message, { cred, garmin }) => handleRpc(message, { cred }, { guide: "", coach: "", env, garmin }),
  async member(athleteId) {
    const m = await findMember(env, athleteId);
    if (!m) return null;
    const { name, scope, tokenSavedAt, garminKey, garminSavedAt } = m.rec;
    const cred: any = await credOf(env, m.rec);
    return { name, accessToken: cred?.token, apiKey: typeof cred === "string" ? cred : undefined, scope, tokenSavedAt, garminKey: garminKey && (await openSecret(env, garminKey)), garminSavedAt };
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
