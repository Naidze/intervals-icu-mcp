// The bottom of a workout or session: a day, and what to do with it.
import { useState } from "react";
import { View } from "react-native";
import type { Send, UseData } from "../../src/watts/apptypes";
import { addDays, dayName } from "../lib/days";
import { ActionRow, Heading, Section, T } from "./parts";
import { Select } from "./select";

const AHEAD = 120;
/** day: the one it's being picked for. */
export function Use({ of, today, day, busy, onUse }: { of: UseData; today: string; day?: string; busy: boolean; onUse: (s: Send) => void }) {
  const days = Array.from({ length: AHEAD }, (_, i) => addDays(of.from, i)), first = Math.max(days.indexOf(day || today), 0), [at, setAt] = useState(first);
  const say = (d: string) => (d === today ? `Today, ${dayName(d)}` : dayName(d));
  return (
    <>
      <Heading>{of.title}</Heading>
      <Section style={{ paddingVertical: 10, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 16 }}>
        <T kind="strong">Day</T>
        <View style={{ flexShrink: 1 }}><Select bare label="Day" options={days.map(say)} at={at} onPick={setAt} disabled={busy} /></View>
      </Section>
      {of.rows.map((r) => <ActionRow key={r.do} title={r.title} text={r.text} button={r.button} disabled={busy} onPress={() => onUse({ do: r.do, date: days[at] })} />)}
    </>
  );
}
