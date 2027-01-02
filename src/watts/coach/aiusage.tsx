// Today's Workers AI use, read from Cloudflare's own analytics (the same numbers as the dashboard's
// Workers AI page), for the owner's Settings. Free: the GraphQL Analytics API costs nothing on any plan.
// Needs the Cloudflare secret CF_API_TOKEN (a token with Account > Account Analytics > Read) and, optionally,
// the variable CF_ACCOUNT_ID (else it's looked up with the token, once per Worker instance).

import { render } from "../../jsx.js";
import type { Env } from "../../types.js";

const API = "https://api.cloudflare.com/client/v4";
// The free allowance: 10,000 neurons a day for the whole account, reset at 00:00 UTC. WORKERS_AI_DAILY overrides it.
export const dailyNeurons = (env: Env) => Number(env.WORKERS_AI_DAILY) || 10000;
// Values written into the query (Cloudflare's scalar types are its own, e.g. lowercase string), checked first.
const query = (acct: any, s: string, e: string) =>
  `{viewer{accounts(filter:{accountTag:"${acct}"}){aiInferenceAdaptiveGroups(limit:1000,filter:{datetime_geq:"${s}",datetime_leq:"${e}"}){sum{totalNeurons}dimensions{modelId}}}}}`;
let accountCache = "";

const call = async (env: Env, path: string, init: RequestInit = {}) => {
  const r = await fetch(API + path, {
    ...init,
    headers: {
      authorization: `Bearer ${env.CF_API_TOKEN}`,
      "content-type": "application/json",
      ...(init.headers || {}),
    },
    signal: AbortSignal.timeout(5000),
  });
  const body = await r.json<any>().catch(() => null);
  if (r.status === 401 || r.status === 403)
    throw new Error("Cloudflare refused the token. Check that CF_API_TOKEN has Account Analytics: Read.");
  if (!r.ok) throw new Error(`Cloudflare answered ${r.status}.`);
  return body;
};

async function accountId(env: Env) {
  if (env.CF_ACCOUNT_ID) return String(env.CF_ACCOUNT_ID).trim();
  if (accountCache) return accountCache;
  const list = (await call(env, "/accounts?per_page=5"))?.result || [];
  if (list.length !== 1)
    throw new Error(
      list.length
        ? "The token reaches more than one account. Add the variable CF_ACCOUNT_ID."
        : "The token can't see any account. Add the variable CF_ACCOUNT_ID.",
    );
  return (accountCache = list[0].id);
}

// { used, limit, byModel: [{ model, neurons }] } for today (UTC), or { off: true } without a token,
// or { error } when Cloudflare can't be asked.
export async function workersAIUsage(env: Env, now = new Date()) {
  const limit = dailyNeurons(env);
  if (!env.CF_API_TOKEN) return { off: true, limit };
  try {
    const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const acct = await accountId(env);
    if (!/^[a-f0-9]{32}$/i.test(acct))
      throw new Error(
        "CF_ACCOUNT_ID doesn't look like an account id (32 letters and digits, from the Cloudflare dashboard's address bar).",
      );
    const body = await call(env, "/graphql", {
      method: "POST",
      body: JSON.stringify({ query: query(acct, start.toISOString(), now.toISOString()) }),
    });
    if (body?.errors?.length) throw new Error(`Cloudflare: ${body.errors[0].message}`);
    const rows = body?.data?.viewer?.accounts?.[0]?.aiInferenceAdaptiveGroups || [];
    const byModel: Record<string, number> = {};
    for (const r of rows) {
      const m = String(r.dimensions?.modelId || "other").replace(/^@cf\/[^/]+\//, "");
      byModel[m] = (byModel[m] || 0) + (Number(r.sum?.totalNeurons) || 0);
    }
    const list = Object.entries(byModel)
      .map(([model, neurons]) => ({ model, neurons }))
      .filter((x) => x.neurons > 0)
      .sort((a, b) => b.neurons - a.neurons);
    return { used: list.reduce((a, x) => a + x.neurons, 0), limit, byModel: list };
  } catch (e: any) {
    return { error: e?.name === "TimeoutError" ? "Cloudflare didn't answer in time." : String(e?.message || e), limit };
  }
}

// Requests to this Worker that Cloudflare stopped or that crashed, by reason: what the Worker can't notice itself, like
// running out of computing time. Null without a token.
const CRASHES: Record<string, string> = {
  exceededResources: "over the free plan's limits",
  scriptThrewException: "crashed",
  internalError: "failed at Cloudflare",
};
export async function workerCrashes(env: Env, from: Date, to: Date): Promise<{ n: number; why: string } | null> {
  if (!env.CF_API_TOKEN) return null;
  const acct = await accountId(env);
  if (!/^[a-f0-9]{32}$/i.test(acct)) return null;
  const q = `{viewer{accounts(filter:{accountTag:"${acct}"}){workersInvocationsAdaptive(limit:100,filter:{scriptName_in:["watts-next","intervals-mcp"],datetime_geq:"${from.toISOString()}",datetime_lt:"${to.toISOString()}"}){sum{requests}dimensions{status}}}}}`;
  const body = await call(env, "/graphql", { method: "POST", body: JSON.stringify({ query: q }) });
  if (body?.errors?.length) throw new Error(`Cloudflare: ${body.errors[0].message}`);
  const by: Record<string, number> = {};
  for (const r of body?.data?.viewer?.accounts?.[0]?.workersInvocationsAdaptive || [])
    if (CRASHES[r.dimensions?.status])
      by[r.dimensions.status] = (by[r.dimensions.status] || 0) + (Number(r.sum?.requests) || 0);
  return {
    n: Object.values(by).reduce((a, b) => a + b, 0),
    why: Object.entries(by)
      .map(([k, n]) => `${n} ${CRASHES[k]}`)
      .join(", "),
  };
}

const fmt = (n: number) => Math.round(n).toLocaleString("en-US");
// "15 h 33 min" until 00:00 UTC.
export function untilReset(now = new Date()) {
  const mins = Math.max(
    1,
    Math.ceil((Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1) - now.getTime()) / 60000),
  );
  return mins >= 60 ? `${Math.floor(mins / 60)} h ${mins % 60} min` : `${mins} min`;
}

// In Settings, AI usage: a bar of today's neurons against the free allowance.
// paused: Workers AI is being skipped until midnight UTC after Cloudflare said the allowance was used up.
export function UsageCard({ u, paused = false, now = new Date() }: { u: any; paused?: boolean; now?: Date }) {
  const reset = `Resets in ${untilReset(now)} (00:00 UTC).`;
  if (u.off)
    return (
      <div class="mb-4">
        <p class="note m-0">
          To see how much of the free Workers AI allowance ({fmt(u.limit)} neurons a day) is used today, add a
          Cloudflare API token: in Cloudflare, My Profile &gt; API Tokens &gt; Create Token &gt; Custom token,
          permission <b>Account &gt; Account Analytics &gt; Read</b>. Then add it to the watts-next Worker as the secret{" "}
          <b>CF_API_TOKEN</b> (Settings &gt; Variables and Secrets).
        </p>
      </div>
    );
  if (u.error)
    return (
      <div class="mb-4">
        <p class="note m-0">Couldn't read today's Workers AI use. {u.error}</p>
        {paused ? (
          <p class="note">Workers AI is paused until midnight UTC: Cloudflare said today's allowance is used up.</p>
        ) : null}
      </div>
    );
  const pct = u.limit ? (u.used / u.limit) * 100 : 0;
  const level = pct >= 100 || paused ? "full" : pct >= 80 ? "high" : "";
  return (
    <div class={`quota${level ? " " + level : ""} mb-4`}>
      <div class="quota-head">
        <b>
          {fmt(u.used)} <span>of {fmt(u.limit)} neurons</span>
        </b>
        <em>{Math.min(999, Math.round(pct))}%</em>
      </div>
      <div
        class="quota-bar"
        role="progressbar"
        aria-label="Workers AI used today"
        aria-valuemin="0"
        aria-valuemax={String(u.limit)}
        aria-valuenow={String(Math.round(u.used))}
      >
        <i style={`width:${Math.min(100, pct).toFixed(1)}%`}></i>
      </div>
      <p class="note">
        {paused
          ? "Used up: until midnight UTC the coach only answers riders with their own Anthropic key. "
          : pct >= 80
            ? "Nearly used up. When it runs out, the coach only answers riders with their own Anthropic key. "
            : ""}
        {reset} Cloudflare's numbers can lag a few minutes.
      </p>
      {u.byModel.length ? (
        <ul class="quota-models">
          {u.byModel.slice(0, 5).map((x: any) => (
            <li>
              <span>{x.model}</span>
              <em>{fmt(x.neurons)}</em>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
/** The card as an HTML string. */
export const usageCard = (u: any, opts: { paused?: boolean; now?: Date } = {}) => render(<UsageCard u={u} {...opts} />);
