// The loading screen while the server works on a tap that takes long: over whatever screen is up (ui/busy.tsx, in _layout.tsx).
import { useSyncExternalStore } from "react";
import type { Send } from "../../src/watts/phone/apptypes";

let lines: string[] = [],
  on = false;
let now = { on, lines };
const told = new Set<() => void>();
const show = (to: boolean, text = lines) => {
  on = to;
  lines = text; // kept while it fades out
  now = { on, lines };
  told.forEach((f) => f());
};
export const useWaiting = () =>
  useSyncExternalStore(
    (f) => (told.add(f), () => void told.delete(f)),
    () => now,
    () => now,
  );

/** Sends a tap; with `wait` in it (see Send), the loading screen is up meanwhile. */
export async function during<T>({ wait, ...tap }: Send, send: (s: Send) => Promise<T>): Promise<T> {
  if (!wait) return send(tap as Send);
  show(true, String(wait).split("\n"));
  try {
    return await send(tap as Send);
  } finally {
    show(false);
  }
}
