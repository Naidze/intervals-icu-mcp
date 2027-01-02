// A strength or mobility session, as the website's page (sessionPage in src/watts/strength/gympages.tsx).
import { useIsFocused, useLocalSearchParams, useRouter } from "expo-router";
import { useRef, useState } from "react";
import { ActivityIndicator, Alert, Pressable, ScrollView, type ScrollViewInstance, View } from "react-native";
import type { Send, SessionData } from "../../../src/watts/phone/apptypes";
import { deleteSession } from "../../lib/api";
import { changed } from "../../lib/changes";
import { useGo } from "../../lib/go";
import { useGymSession } from "../../lib/library";
import { NOT_SAMPLE } from "../../lib/plan";
import { SAMPLE, useSession } from "../../lib/session";
import { useTheme } from "../../theme";
import { Picture } from "../../ui/exercise";
import { KitPick } from "../../ui/kit";
import { ActionRow, Heading, PAD, T } from "../../ui/parts";
import { Stage } from "../../ui/stage";
import { Use } from "../../ui/use";
import { Head, Said, Stats, Trouble, Wait } from "../../ui/workout";

export default function SessionScreen() {
  const t = useTheme(),
    router = useRouter(),
    { id, day, said } = useLocalSearchParams<{ id: string; day?: string; said?: string }>(),
    { data, busy, trouble, clear, send, isSample } = useGymSession(id),
    top = useRef<ScrollViewInstance>(null);
  const use = async (s: Send) => {
    const now = await send(s);
    if (now?.to) router.dismissTo({ pathname: "/day/[date]", params: { date: now.to, said: now.message } });
    else if (now && s.do !== "kit") top.current?.scrollTo({ y: 0, animated: true });
  };
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Trouble text={trouble} onClose={clear} />
      <ScrollView ref={top} contentContainerStyle={{ paddingHorizontal: PAD, paddingTop: 8, paddingBottom: 60 }}>
        {!data ? (
          busy ? (
            <ActivityIndicator style={{ marginTop: 120 }} color={t.muted} />
          ) : (
            <Wait
              title={isSample ? "Not in the sample" : "No answer"}
              text={isSample ? "The sample has a few sessions of each type." : "Go back and try again."}
            />
          )
        ) : data.state !== "plan" ? (
          <Wait title="No plan yet" text={data.text} />
        ) : (
          <Session d={data} id={id} day={day} said={said} busy={busy} use={use} />
        )}
      </ScrollView>
    </View>
  );
}

function Session({
  d,
  id,
  day,
  said,
  busy,
  use,
}: {
  d: SessionData;
  id: string;
  day?: string;
  said?: string;
  busy: boolean;
  use: (s: Send) => void;
}) {
  const t = useTheme(),
    go = useGo(),
    router = useRouter(),
    here = useIsFocused(),
    who = d.who || "man";
  return (
    <>
      <Said text={d.message || said || ""} see={d.see} />
      <Head line={d.head.line} title={d.head.title} text={d.head.text} sign={d.sign} />
      {d.show.length ? <Stage ids={d.show} who={who} on={here} /> : null}
      <Stats of={d.stats} />
      {d.start ? (
        <ActionRow
          title={d.start.title}
          text={d.start.text}
          button={d.start.button}
          onPress={() => router.push({ pathname: "/follow/[id]", params: { id } })}
        />
      ) : null}
      {d.days.length ? (
        <T kind="note" style={{ marginVertical: 8 }}>
          On your plan:{" "}
          {d.days.map((x, i) => (
            <T key={x.date} kind="note">
              {i ? ", " : ""}
              <T kind="note" color={t.accent} accessibilityRole="link" onPress={() => go("/day/" + x.date)}>
                {x.day}
              </T>
            </T>
          ))}
          .
        </T>
      ) : null}
      <Heading>Exercises</Heading>
      <T kind="note" style={{ marginBottom: 8 }}>
        {d.how}
      </T>
      {d.items.map((x, i) => (
        <Pressable
          key={i}
          disabled={!x.id}
          onPress={() => router.push({ pathname: "/exercise/[id]", params: { id: x.id } })}
          accessibilityRole={x.id ? "link" : undefined}
          style={({ pressed }) => ({
            flexDirection: "row",
            alignItems: "center",
            gap: 14,
            paddingVertical: 8,
            borderTopWidth: 1,
            borderTopColor: t.line,
            opacity: pressed ? 0.6 : 1,
          })}
        >
          {x.id ? (
            <View style={{ width: 84 }}>
              <Picture id={x.id} who={who} height={68} />
            </View>
          ) : (
            <View
              style={{
                width: 40,
                height: 40,
                borderRadius: 20,
                marginHorizontal: 22,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: t.soft,
              }}
            >
              <T kind="note" style={{ fontSize: 17, fontWeight: "600" }}>
                {x.name[0]?.toUpperCase()}
              </T>
            </View>
          )}
          <View style={{ flex: 1 }}>
            <T kind="strong">{x.name}</T>
            <T kind="small">{x.text}</T>
            {x.note ? (
              <T kind="small" color={t.ink}>
                {x.note}
              </T>
            ) : null}
          </View>
          {x.id ? <T kind="note">›</T> : null}
        </Pressable>
      ))}
      {d.kit ? (
        <ActionRow key={d.kit.line} title="Your equipment" text={d.kit.line} button="Equipment">
          <View style={{ marginHorizontal: -PAD }}>
            <KitPick of={d.kit} busy={busy} onSave={use} />
          </View>
        </ActionRow>
      ) : null}
      {d.actions.map((a) => (
        <ActionRow key={a.title} title={a.title} text={a.text} button={a.button} onPress={() => go(a.open!)} />
      ))}
      {d.remove ? <Remove of={d.remove} id={id} /> : null}
      <Use of={d.use} today={d.date} day={day} busy={busy} onUse={use} />
    </>
  );
}

/** Throws away a session of their own, once they said so twice. */
function Remove({ of: r, id }: { of: NonNullable<SessionData["remove"]>; id: string }) {
  const router = useRouter(),
    { token } = useSession(),
    [busy, setBusy] = useState(false);
  const gone = async () => {
    if (!token || token === SAMPLE) return Alert.alert(NOT_SAMPLE);
    setBusy(true);
    try {
      const x = await deleteSession(token, id);
      changed();
      if (x.state === "gone") router.back();
      Alert.alert(x.text);
    } catch {
      Alert.alert("That didn't go through. Try again.");
      setBusy(false);
    }
  };
  return (
    <ActionRow
      title={r.title}
      text={r.text}
      button={r.button}
      disabled={busy}
      onPress={() =>
        Alert.alert(r.sure, undefined, [
          { text: "Keep it", style: "cancel" },
          { text: r.confirm, style: "destructive", onPress: gone },
        ])
      }
    />
  );
}
