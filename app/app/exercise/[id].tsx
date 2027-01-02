// One exercise: the 3D athlete, the muscles it works, how to do it, your last times. As the website's page
// (exercisePage in src/watts/strength/gympages.tsx). wattsnext://exercise/pullup?who=woman&look=muscles
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, useWindowDimensions, View } from "react-native";
import { EXERCISES, exerciseById, MUSCLE, needsText } from "../../../src/watts/strength/exercises";
import { MOVES } from "../../../src/watts/figure/poses";
import { Athlete } from "../../figure/Athlete";
import { useGo } from "../../lib/go";
import { useExercise } from "../../lib/plan";
import { useTheme } from "../../theme";
import { Choice } from "../../ui/choice";
import { Cues, Picture } from "../../ui/exercise";
import { Heading, PAD, Section, T } from "../../ui/parts";
import { Looks } from "../../ui/looks";
import type { Look } from "../../../src/watts/phone/apptypes";
import { setLook, useLook } from "../../lib/look";

const SPEEDS = [
  [1, "Normal"],
  [0.5, "Slow"],
  [0, "Pause"],
] as const;
/** From where to look: round, and up (VIEWS in gympages.tsx). */
const VIEWS: Record<string, readonly [number, number]> = {
  Side: [0, 0.1],
  "3/4": [0.62, 0.2],
  Front: [1.5708, 0.1],
  Back: [-1.5708, 0.1],
  Top: [0, 1.35],
};

export default function Exercise() {
  const t = useTheme(),
    router = useRouter(),
    go = useGo(),
    { height } = useWindowDimensions(),
    q = useLocalSearchParams<{ id: string; who?: string; look?: Look }>();
  const look = useLook(),
    [speed, setSpeed] = useState(1),
    [view, setView] = useState<readonly [number, number] | null>(null);
  const x = exerciseById(q.id),
    more = useExercise(q.id),
    who = q.who === "woman" || q.who === "man" ? q.who : more?.who || "man";
  useEffect(() => {
    if (q.look) setLook(q.look, false);
  }, [q.look]);
  if (!x)
    return (
      <View style={{ padding: PAD }}>
        <T>There's no exercise by that name.</T>
      </View>
    );
  const m = MOVES[x.id],
    like = EXERCISES.filter(
      (o) => o !== x && o.mob === x.mob && o.area === x.area && MOVES[o.id].m[0] === m.m[0],
    ).slice(0, 4);
  const worked = (name: string, of: typeof m.m, color: string) => (
    <View accessible style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
      <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: color }} />
      <T kind="note" style={{ width: 76 }}>
        {name}
      </T>
      <T kind="strong" style={{ flex: 1 }}>
        {of.map((k) => MUSCLE[k]).join(", ")}
      </T>
    </View>
  );
  return (
    <ScrollView
      style={{ backgroundColor: t.bg }}
      contentContainerStyle={{ paddingHorizontal: PAD, paddingTop: 8, paddingBottom: 60 }}
    >
      <T kind="note" style={{ marginBottom: 4 }}>
        {needsText(x)}
        {x.side ? " · each side" : ""}
      </T>
      <T kind="title" accessibilityRole="header">
        {x.n}
      </T>
      <T style={{ marginTop: 10 }}>{x.why}</T>
      <Athlete
        id={x.id}
        who={who}
        look={look}
        speed={speed}
        view={view}
        theme={t}
        style={{ height: Math.min(height * 0.44, 340), marginHorizontal: -PAD, marginTop: 12 }}
      />
      <T kind="small" style={{ textAlign: "right", marginBottom: 12 }}>
        Drag to turn
      </T>
      <View style={{ gap: 10 }}>
        {/* None is picked: the athlete is turned by hand too. */}
        <Choice
          value=""
          onPick={(v) => setView([...VIEWS[v]])}
          options={Object.keys(VIEWS).map((v) => [v, v] as const)}
        />
        <Choice value={speed} onPick={setSpeed} options={SPEEDS} />
        <Looks />
      </View>
      <View style={{ gap: 6, marginTop: 20 }}>
        {worked(x.mob ? "Feel it in" : "Main", m.m, t.zones[5])}
        {m.s.length ? worked(x.mob ? "Also" : "Helping", m.s, "#f0a030") : null}
      </View>
      <Heading>How to do it</Heading>
      <Cues of={x.cue} style={{ gap: 8 }} />
      {more?.last.length ? (
        <>
          <Heading>Your last times</Heading>
          {more.last.map((p, i) => (
            <View
              key={i}
              accessible
              style={{
                flexDirection: "row",
                justifyContent: "space-between",
                gap: 12,
                paddingVertical: 8,
                borderTopWidth: i ? 1 : 0,
                borderTopColor: t.line,
              }}
            >
              <T kind="text">{p.day}</T>
              <T kind="note">{p.text}</T>
            </View>
          ))}
        </>
      ) : null}
      {more?.sessions.length ? (
        <>
          <Heading>In these sessions</Heading>
          {more.sessions.map((s) => (
            <Pressable
              key={s.open}
              onPress={() => go(s.open)}
              accessibilityRole="link"
              style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
            >
              <Section style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
                <View style={{ flex: 1 }}>
                  <T kind="strong">{s.name}</T>
                  <T kind="small">{s.text}</T>
                </View>
                <T kind="note">›</T>
              </Section>
            </Pressable>
          ))}
        </>
      ) : null}
      {like.length ? (
        <>
          <Heading>Similar</Heading>
          <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 10 }}>
            {like.map((o) => (
              <Pressable
                key={o.id}
                onPress={() => router.push({ pathname: "/exercise/[id]", params: { id: o.id } })}
                accessibilityRole="link"
                style={({ pressed }) => ({
                  width: "48.5%",
                  padding: 12,
                  borderRadius: 14,
                  borderWidth: 1,
                  borderColor: t.line,
                  backgroundColor: t.card,
                  opacity: pressed ? 0.6 : 1,
                })}
              >
                <Picture id={o.id} who={who} height={124} />
                <T kind="strong" style={{ fontSize: 14, marginTop: 8 }}>
                  {o.n}
                </T>
                <T kind="small" style={{ fontSize: 12 }}>
                  {needsText(o)}
                </T>
              </Pressable>
            ))}
          </View>
        </>
      ) : null}
    </ScrollView>
  );
}
