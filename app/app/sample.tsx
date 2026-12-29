// wattsnext://sample?moment=after (or ?to=plan, ?to=season, ?to=notifications, ?to=coach, ?to=day/2026-12-16): the sample day, for screenshots and for trying the app without an account.
import { type Href, Redirect, useLocalSearchParams } from "expo-router";
import { useEffect } from "react";
import { SAMPLE, useSession } from "../lib/session";

export default function Sample() {
  const { token, look } = useSession(), { moment, to, ask } = useLocalSearchParams<{ moment?: string; to?: string; ask?: string }>();
  useEffect(() => {
    if (!token) look();
  }, [token]);
  // Someone who is signed in stays signed in.
  if (token === SAMPLE && to === "coach") return <Redirect href={{ pathname: "/coach", params: ask ? { ask } : {} }} />;
  if (token === SAMPLE && to && /^(plan|season|notifications|health|about|settings|more|progress|readiness|profile|library|years|setup|learn|form\/[a-z]+|build\/[a-z0-9-]+|year\/\d{4}|share\/[\d-]{10}|(workout|session|follow)\/[a-z0-9-]+|day\/[\d-]{10})$/.test(to)) return <Redirect href={`/${to}` as Href} />;
  return token ? <Redirect href={{ pathname: "/", params: token === SAMPLE && moment ? { moment } : {} }} /> : null;
}
