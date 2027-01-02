// The bottom of a workout or session: a day, and what to do with it.
import { useState } from "react";
import type { Send, UseData } from "../../src/watts/phone/apptypes";
import { DateField } from "./calendar";
import { ActionRow, Heading, Section } from "./parts";

/** day: the one it's being picked for. */
export function Use({
  of,
  today,
  day,
  busy,
  onUse,
}: {
  of: UseData;
  today: string;
  day?: string;
  busy: boolean;
  onUse: (s: Send) => void;
}) {
  const [picked, setPicked] = useState(() => {
    if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return today;
    const time = Date.parse(day + "T12:00:00Z");
    return Number.isFinite(time) && new Date(time).toISOString().startsWith(day) ? day : today;
  });
  const date = picked < of.from ? of.from : picked;
  return (
    <>
      <Heading>{of.title}</Heading>
      <Section style={{ paddingVertical: 10 }}>
        <DateField inline label="Day" value={date} min={of.from} today={today} onPick={setPicked} disabled={busy} />
      </Section>
      {of.rows.map((r) => (
        <ActionRow
          key={r.do}
          title={r.title}
          text={r.text}
          button={r.button}
          disabled={busy}
          onPress={() => onUse({ do: r.do, date })}
        />
      ))}
    </>
  );
}
