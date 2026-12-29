// More has no page: its tab opens a sheet over the one you're on (_layout.tsx). Who still comes here gets the sheet over Today.
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback } from "react";
import { openMore } from "../../lib/more";

export default function More() {
  const router = useRouter();
  useFocusEffect(useCallback(() => {
    router.navigate("/");
    openMore();
  }, [router]));
  return null;
}
