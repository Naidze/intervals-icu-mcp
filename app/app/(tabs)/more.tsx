// More has no page: its tab opens a sheet over the one you're on (_layout.tsx). Who still comes here gets the sheet over the first tab.
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback } from "react";
import { openMore } from "../../lib/more";
import { placeOf, useBar } from "../../lib/tabs";

export default function More() {
  const router = useRouter(),
    first = useBar().bar[0];
  useFocusEffect(
    useCallback(() => {
      router.navigate(placeOf(first));
      setTimeout(openMore, 400); // moving to another page closes it
    }, [router, first]),
  );
  return null;
}
