// wattsnext://sample?moment=after: the sample day, for screenshots and for trying the app without an account.
import { Redirect, useLocalSearchParams } from "expo-router";
import { useEffect } from "react";
import { SAMPLE, useSession } from "../lib/session";

export default function Sample() {
  const { token, look } = useSession(), { moment } = useLocalSearchParams<{ moment?: string }>();
  useEffect(() => {
    if (!token) look();
  }, [token]);
  // Someone who is signed in stays signed in.
  return token ? <Redirect href={{ pathname: "/", params: token === SAMPLE && moment ? { moment } : {} }} /> : null;
}
