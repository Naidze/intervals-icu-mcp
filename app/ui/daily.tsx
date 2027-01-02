// Today without a plan: one suggested workout and what to do with it (src/watts/today/suggestdata.ts).
import { Pressable, View } from "react-native";
import type { DailyData, Send } from "../../src/watts/phone/apptypes";
import { useGo } from "../lib/go";
import { useTheme } from "../theme";
import { Ask, Question } from "./ask";
import { CheckIn } from "./checkin";
import { Choice } from "./choice";
import { HeroGraph } from "./graph";
import { Button, Flash, Heading, PAD, Section, T } from "./parts";
import { Ring } from "./ring";
import { OfferRow, Session, Tip } from "./session";
import { SportSign } from "./sign";
import { Story } from "./story";
import { Head, Stats, Trouble, WorkoutFolds } from "./workout";

export function Daily({
  d,
  send,
  busy,
  trouble,
}: {
  d: DailyData;
  send: (s: Send) => void;
  busy: boolean;
  trouble: string;
}) {
  const t = useTheme(),
    go = useGo(),
    w = d.workout,
    r = d.ready,
    act = { send, busy };
  const head = <Head line={d.head.line} title={d.head.title} text={d.head.text} sign={d.head.sign} />;
  const checkin =
    r && d.checkin ? (
      <View style={{ marginTop: d.ask ? 0 : 24, marginBottom: d.ask ? 24 : 0 }}>
        <Ready r={r} line={!d.ask} />
        <CheckIn d={{ ready: r, workout: true }} send={send} busy={busy} trouble={trouble} />
      </View>
    ) : null;
  return (
    <View style={{ paddingHorizontal: PAD, paddingTop: 20 }}>
      {d.story ? <Story of={d.story} {...act} /> : null}
      <Ask of={d.asks?.top} {...act} />
      {d.message ? (
        <View style={{ marginBottom: 20, marginHorizontal: d.message.bad ? -PAD : 0 }}>
          {d.message.bad ? <Trouble text={d.message.text} onClose={() => {}} /> : <Flash>{d.message.text}</Flash>}
        </View>
      ) : null}
      {d.ask ? checkin : null}
      {d.head.open ? (
        <Pressable
          onPress={() => go(d.head.open!)}
          accessibilityRole="link"
          style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
        >
          {head}
        </Pressable>
      ) : (
        head
      )}
      {w ? (
        <>
          <HeroGraph g={w.graph} ride={false} label={`${d.head.title}: ${w.summary}`} />
          <Stats of={w.stats} />
          {w.feel ? <T kind="note">{w.feel}</T> : null}
          <Section style={{ marginTop: 6 }}>
            <T style={{ fontSize: 16 }}>{w.why}</T>
          </Section>
        </>
      ) : null}
      {d.session ? (
        <View style={{ marginTop: 16, marginBottom: 20 }}>
          <Session of={d.session} {...act} />
        </View>
      ) : null}
      {d.choices.map((c) => (
        <Section key={c.title} style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
          <T kind="small" style={{ flex: 1 }}>
            {c.text}
          </T>
          <Choice
            options={c.options.map((o, i) => [i, o.name] as const)}
            value={c.options.findIndex((o) => o.on)}
            disabled={busy}
            onPick={(i) => {
              if (!c.options[i].on) send(c.options[i].send);
            }}
          />
        </Section>
      ))}
      {w ? <WorkoutFolds w={w} /> : null}
      <View style={{ marginTop: w || d.session ? 0 : 20 }}>
        {d.sent ? (
          <Section style={{ paddingVertical: 12 }}>
            <T kind="small">{d.sent}</T>
          </Section>
        ) : null}
        {d.offers.map((o) => (
          <OfferRow key={o.text} o={o} {...act} />
        ))}
      </View>
      {d.instead ? (
        <Section style={{ paddingVertical: 12, gap: 8 }}>
          <T kind="small">{d.instead.text}</T>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {d.instead.options.map((o) => (
              <Button
                key={o.name}
                label={o.name}
                name={`${o.name} instead`}
                icon={<SportSign s={o.sign} color={t.ink} size={18} />}
                onPress={() => send(o.send)}
                disabled={busy}
              />
            ))}
          </View>
        </Section>
      ) : null}
      <Ask of={d.asks?.lesson} {...act} />
      <Question of={d.asks?.question} {...act} />
      {d.tip ? <Tip title={d.tip.title} of={d.tip.card} {...act} /> : null}
      {d.done.length ? (
        <Section style={{ marginTop: 24, paddingTop: 20 }}>
          <T kind="small">Done today</T>
          {d.done.map((x, i) => (
            <View key={i} style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 4 }}>
              <SportSign s={x.sign} color={t.muted} size={21} />
              <T kind="head" style={{ flex: 1 }}>
                {x.name}
              </T>
              <T kind="note" style={{ fontSize: 14 }}>
                {x.text}
              </T>
            </View>
          ))}
        </Section>
      ) : null}
      {d.ask
        ? null
        : checkin ||
          (r ? (
            <View style={{ marginTop: 24 }}>
              <Ready r={r} line />
            </View>
          ) : null)}
      <View style={{ marginTop: 24 }}>
        {d.last.map((o) => (
          <Section key={o.button} style={{ paddingVertical: 12, flexDirection: "row", alignItems: "center", gap: 16 }}>
            <T kind="small" style={{ flex: 1 }}>
              {o.bold ? (
                <T kind="small" color={t.ink} style={{ fontWeight: "600" }}>
                  {o.bold + " "}
                </T>
              ) : null}
              {o.text}
            </T>
            <Button label={o.button} onPress={() => go(o.open!)} />
          </Section>
        ))}
      </View>
    </View>
  );
}

function Ready({ r, line }: { r: NonNullable<DailyData["ready"]>; line: boolean }) {
  return (
    <Section
      style={{
        flexDirection: "row",
        gap: 16,
        alignItems: "center",
        ...(line ? { paddingTop: 20 } : { borderTopWidth: 0, paddingTop: 0 }),
      }}
    >
      {r.score != null ? <Ring score={r.score} step={r.tier} size={64} /> : null}
      <View style={{ flex: 1 }}>
        <T kind="head">{r.title}</T>
        <T kind="note" style={{ lineHeight: 21 }}>
          {r.text}
        </T>
      </View>
    </Section>
  );
}
