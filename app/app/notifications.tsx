// The coach's notifications: on this phone or not, and which ones (src/watts/messages/pushdata.ts), as in the website's Settings.
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  AppState,
  Linking,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  View,
} from "react-native";
import Svg, { Path } from "react-native-svg";
import type { PushData } from "../../src/watts/phone/apptypes";
import { NOT_SAMPLE, usePush } from "../lib/plan";
import { address, blocked, CAN, forgetAddress, keepAddress } from "../lib/push";
import { useTheme } from "../theme";
import { Button, Card, PAD, Section, T } from "../ui/parts";
import { Select } from "../ui/select";
import { Said, Trouble, Wait } from "../ui/workout";

export default function NotificationsScreen() {
  const t = useTheme(),
    { data, busy, trouble, say, clear, load, send, show, isSample } = usePush();
  const [pulled, setPulled] = useState(false),
    [off, setOff] = useState(false),
    [asking, setAsking] = useState(false);
  // Someone sent to the phone's settings comes back with it changed.
  const look = useCallback(() => void blocked().then(setOff, () => null), []);
  useFocusEffect(look);
  useEffect(() => {
    const s = AppState.addEventListener("change", (now) => {
      if (now === "active") look();
    });
    return () => s.remove();
  }, [look]);

  // A tap shows at once; a few quick ones go to the server together, also when the screen closes meanwhile.
  const later = useRef<{ timer: ReturnType<typeof setTimeout>; go: () => void } | null>(null);
  const flush = useCallback(() => {
    const l = later.current;
    later.current = null;
    if (l) (clearTimeout(l.timer), l.go());
  }, []);
  useEffect(() => flush, [flush]);
  const save = (d: PushData) => {
    if (isSample) return say(NOT_SAMPLE);
    show({ ...d, message: "" });
    if (later.current) clearTimeout(later.current.timer);
    const on = d.groups
      .flatMap((g) => g.rows)
      .filter((r) => r.on)
      .map((r) => r.id)
      .join(",");
    later.current = {
      timer: setTimeout(flush, 500),
      go: () =>
        void send({ do: "kinds", on, hour: d.hour }).then((x) => {
          if (!x) load();
        }),
    };
  };
  const all = (d: PushData, on: (r: PushData["groups"][number]["rows"][number]) => boolean) =>
    save({ ...d, groups: d.groups.map((g) => ({ ...g, rows: g.rows.map((r) => ({ ...r, on: on(r) })) })) });

  const turn = async (on: boolean) => {
    if (isSample) return say(NOT_SAMPLE);
    flush();
    setAsking(true);
    try {
      if (!on) {
        if (await send({ do: "off" })) forgetAddress();
        return;
      }
      const token = await address();
      if (!token) return look();
      if (await send({ do: "on", platform: Platform.OS, token })) await keepAddress(token);
    } catch {
      say("Your phone didn't answer. Check your connection and try again.");
    } finally {
      setAsking(false);
    }
  };
  const pull = async () => {
    setPulled(true);
    await load();
    setPulled(false);
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Trouble text={trouble} onClose={clear} />
      <ScrollView
        contentContainerStyle={{ paddingBottom: 60 }}
        refreshControl={<RefreshControl refreshing={pulled} onRefresh={pull} tintColor={t.muted} />}
      >
        {!data ? (
          busy ? (
            <ActivityIndicator style={{ marginTop: 120 }} color={t.muted} />
          ) : (
            <Wait title="No answer" text="Pull down to try again." />
          )
        ) : data.state !== "plan" ? (
          <Wait title="Notifications" text={data.text} />
        ) : (
          <View style={{ paddingHorizontal: PAD, paddingTop: 8 }}>
            <Said text={data.message} />
            <T kind="title" accessibilityRole="header" style={{ marginBottom: 14 }}>
              Notifications
            </T>
            <This d={data} off={off} busy={asking} turn={turn} />
            {data.twice && data.on ? (
              <Card style={{ marginTop: 6, padding: 14 }}>
                <T kind="text">{data.twice}</T>
              </Card>
            ) : null}
            {data.groups.map((g) => (
              <View key={g.title}>
                <T kind="strong" accessibilityRole="header" style={{ marginTop: 20, marginBottom: 8 }}>
                  {g.title}
                </T>
                <View style={{ gap: 8 }}>
                  {g.rows.map((r) => (
                    <Kind key={r.id} r={r} onPress={() => all(data, (x) => (x.id === r.id ? !x.on : x.on))}>
                      {r.timed ? (
                        <Select
                          bare
                          label="Time of the workout reminder"
                          options={data.hours.map((h) => `${h}:00`)}
                          at={data.hours.indexOf(data.hour)}
                          onPick={(i) => save({ ...data, hour: data.hours[i] })}
                        />
                      ) : null}
                    </Kind>
                  ))}
                </View>
              </View>
            ))}
            <Foot
              text={data.limit}
              button="Turn on all"
              onPress={() => all(data, () => true)}
              style={{ marginTop: 14 }}
            />
            {data.on ? (
              <Foot
                text="See what a message looks like on this phone."
                button="Send"
                disabled={busy}
                onPress={() => {
                  flush();
                  send({ do: "test" });
                }}
              />
            ) : null}
          </View>
        )}
      </ScrollView>
    </View>
  );
}

/** Whether this phone gets them. */
function This({ d, off, busy, turn }: { d: PushData; off: boolean; busy: boolean; turn: (on: boolean) => void }) {
  const can = CAN && (d.ready || d.on);
  const text = !can
    ? "Not ready yet. Try again later."
    : off
      ? "Blocked for Watts Next in your phone's settings."
      : d.on
        ? "On. The coach can reach you here."
        : "Off. Nothing is sent to this phone.";
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
      <View style={{ flex: 1 }}>
        <T kind="strong">This phone</T>
        <T kind="small">{text}</T>
      </View>
      {!can ? null : off ? (
        <Button label="Open settings" onPress={() => Linking.openSettings()} />
      ) : (
        <Button label={d.on ? "Turn off" : "Turn on"} main={!d.on} compact busy={busy} onPress={() => turn(!d.on)} />
      )}
    </View>
  );
}

/** One kind of message, ticked or not. */
function Kind({
  r,
  onPress,
  children,
}: {
  r: PushData["groups"][number]["rows"][number];
  onPress: () => void;
  children?: React.ReactNode;
}) {
  const t = useTheme();
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        borderWidth: 1,
        borderRadius: 10,
        borderColor: r.on ? t.accent : t.line,
        backgroundColor: r.on ? t.accent + "14" : undefined,
      }}
    >
      <Pressable
        onPress={onPress}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: r.on }}
        accessibilityLabel={`${r.name}. ${r.text}`}
        style={({ pressed }) => ({
          flex: 1,
          flexDirection: "row",
          gap: 10,
          paddingVertical: 10,
          paddingHorizontal: 12,
          opacity: pressed ? 0.6 : 1,
        })}
      >
        <View
          style={{
            width: 16,
            height: 16,
            marginTop: 3,
            borderRadius: 4,
            borderWidth: r.on ? 0 : 1,
            borderColor: t.muted,
            backgroundColor: r.on ? t.accent : t.card,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          {r.on ? (
            <Svg width={11} height={11} viewBox="0 0 12 12">
              <Path
                d="M2 6.5l2.8 2.8L10 3.5"
                fill="none"
                stroke={t.accentInk}
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </Svg>
          ) : null}
        </View>
        <View style={{ flex: 1 }}>
          <T kind="strong">{r.name}</T>
          <T kind="small" style={{ lineHeight: 22 }}>
            {r.text}
          </T>
        </View>
      </Pressable>
      {children ? <View style={{ paddingRight: 12 }}>{children}</View> : null}
    </View>
  );
}

const Foot = ({
  text,
  button,
  onPress,
  disabled,
  style,
}: {
  text: string;
  button: string;
  onPress: () => void;
  disabled?: boolean;
  style?: object;
}) => (
  <Section style={[{ flexDirection: "row", alignItems: "center", gap: 16, paddingVertical: 12 }, style]}>
    <T kind="small" style={{ flex: 1 }}>
      {text}
    </T>
    <Button label={button} onPress={onPress} disabled={disabled} />
  </Section>
);
