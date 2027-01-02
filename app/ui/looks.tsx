// Under the moving athlete: how he looks. A tap counts for all the rider's devices, as on the website.
import { change } from "../lib/api";
import { LOOKS, setLook, useLook } from "../lib/look";
import { SAMPLE, useSession } from "../lib/session";
import { Choice } from "./choice";

export function Looks() {
  const { token } = useSession(),
    look = useLook();
  return (
    <Choice
      value={look}
      onPick={(v) => {
        if (v === look) return;
        const sample = !token || token === SAMPLE;
        setLook(v, !sample);
        if (!sample) change("settings", token, { do: "figure", look: v }).catch(() => null); // it stays on this phone
      }}
      options={LOOKS}
    />
  );
}
