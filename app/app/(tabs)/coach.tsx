// The chat with the coach (src/watts/coach/chatdata.ts).
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import {
  ActionSheetIOS,
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  TextInput,
  type TextInputInstance,
  View,
  type ViewInstance,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Circle, Path } from "react-native-svg";
import { Trouble as Failure } from "../../lib/api";
import { useCoach } from "../../lib/coach";
import { useKeyboard } from "../../lib/keyboard";
import { takePhoto } from "../../lib/photo";
import { useTheme } from "../../theme";
import { SampleBar } from "../../ui/back";
import { Failed, Msg, Said, Typing } from "../../ui/chat";
import { Button, PAD, T } from "../../ui/parts";
import { Without } from "../../ui/without";
import { Credit, Trouble, Wait } from "../../ui/workout";

export default function CoachScreen({ alone = false }: { /** Over the tabs, not one of them. */ alone?: boolean }) {
  const t = useTheme(),
    { data, d, messages, mine, typing, ask, again, canRetry, send, load, busy, trouble, say, clear } = useCoach();
  const frame = useRef<ViewInstance>(null),
    list = useRef<ScrollViewInstance>(null),
    over = useKeyboard(frame),
    insets = useSafeAreaInsets();
  // The message box stands on the tab bar or on the keyboard. On Android the screen already ends above the bar.
  const below = over || (Platform.OS === "ios" || alone ? insets.bottom : 0);
  // The newest message stays in sight, unless the rider has scrolled up to read.
  const end = useRef(true),
    seen = useRef(false);
  const toEnd = () => {
    if (end.current) list.current?.scrollToEnd({ animated: seen.current });
    seen.current = true;
  };
  const tell = (text: string, photo?: { photo: string; thumb: string }) => {
    end.current = true;
    return ask(text, photo);
  };
  const wipe = () =>
    Alert.alert("Clear chat", "All messages here are deleted. Your plan stays as it is.", [
      { text: "Cancel", style: "cancel" },
      { text: "Clear", style: "destructive", onPress: () => send({ do: "clear" }) },
    ]);
  const card = {
    busy: busy || !!typing,
    choose: (id: string, pick: string) => {
      end.current = false;
      void send({ do: "choose", id, pick });
    },
    options: (id: string, pick: string) => void send({ do: "options", id, pick }),
    save: (id: string, date: string, pick?: string) => void send({ do: "save", id, date, ...(pick ? { pick } : {}) }),
    cancel: (id: string, pick?: string) => void send({ do: "cancel", id, ...(pick ? { pick } : {}) }),
    onOpen: () => void (end.current = false),
  };
  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: t.bg }}>
      <SampleBar />
      <View ref={frame} collapsable={false} style={{ flex: 1, paddingBottom: d ? below : 0 }}>
        <ScrollView
          ref={list}
          style={{ flex: 1 }}
          contentContainerStyle={{ paddingHorizontal: PAD, paddingTop: 20, paddingBottom: 14, gap: 10 }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          scrollEventThrottle={64}
          onScroll={({ nativeEvent: e }) =>
            void (end.current = e.contentOffset.y + e.layoutMeasurement.height > e.contentSize.height - 160)
          }
          onContentSizeChange={toEnd}
          onLayout={toEnd}
        >
          {!d ? (
            data && data.state !== "plan" ? (
              <Without of={data} title="Coach" />
            ) : busy ? (
              <ActivityIndicator style={{ marginTop: 140 }} color={t.muted} />
            ) : (
              <Wait title="Coach" text={trouble || "No answer yet."}>
                <Button label="Try again" onPress={load} />
              </Wait>
            )
          ) : (
            <>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 6 }}>
                <T kind="title" accessibilityRole="header">
                  Coach
                </T>
                <Pressable
                  onPress={() => Alert.alert("About the coach", d.about.join("\n\n"))}
                  accessibilityRole="button"
                  accessibilityLabel="About the coach"
                  hitSlop={14}
                  style={[styles.info, { borderColor: t.muted }]}
                >
                  <T kind="small" maxFontSizeMultiplier={1} style={{ fontSize: 10, lineHeight: 13, fontWeight: "700" }}>
                    i
                  </T>
                </Pressable>
                <View style={{ flex: 1 }} />
                {messages.length ? <Button label="Clear chat" onPress={wipe} disabled={busy || !!typing} /> : null}
              </View>
              {d.credit ? <Credit style={{ marginTop: -14 }}>{d.credit}</Credit> : null}
              {messages.length || mine.length ? null : <T kind="note">{d.empty}</T>}
              {messages.map((m, i) => (
                <Msg
                  key={`${m.cid || i}${m.mine}`}
                  m={m}
                  card={card}
                  onAgain={canRetry(m) ? () => again(m) : undefined}
                />
              ))}
              {mine.map((m) => [
                <Said key={m.cid} text={m.text} photo={m.thumb} />,
                m.failed ? <Failed key={m.cid + "!"} text={m.failed} onAgain={() => again(m)} /> : null,
              ])}
              {typing ? <Typing photo={!!typing.photo} /> : null}
            </>
          )}
        </ScrollView>
        {d ? (
          <>
            <Trouble text={trouble} onClose={clear} />
            <Composer photos={d.photos !== false} suggestions={d.suggestions} onSend={tell} say={say} />
          </>
        ) : null}
      </View>
    </SafeAreaView>
  );
}

function Composer({
  photos,
  suggestions,
  onSend,
  say,
}: {
  photos: boolean;
  suggestions: string[];
  onSend: (text: string, photo?: { photo: string; thumb: string }) => boolean;
  say: (text: string) => void;
}) {
  const t = useTheme(),
    router = useRouter(),
    { ask } = useLocalSearchParams<{ ask?: string }>(),
    [text, setText] = useState(""),
    box = useRef<TextInputInstance>(null);
  // Opened with a question: it waits in the box, to send or change.
  useEffect(() => {
    if (!ask) return;
    setText(ask.slice(0, 1000));
    router.setParams({ ask: undefined });
    setTimeout(() => box.current?.focus(), 300); // once the screen has come up
  }, [ask]);
  const go = () => {
    if (text.trim() && onSend(text)) setText("");
  };
  const photo = async (camera: boolean) => {
    try {
      const p = await takePhoto(camera);
      if (p && onSend(text, p)) setText("");
    } catch (e) {
      say(e instanceof Failure ? e.message : "Something went wrong. Try again.");
    }
  };
  const pick = () =>
    Platform.OS === "ios"
      ? ActionSheetIOS.showActionSheetWithOptions(
          {
            title: "Send a photo of a workout",
            options: ["Take a photo", "Choose from your photos", "Cancel"],
            cancelButtonIndex: 2,
          },
          (i) => void (i < 2 && photo(i === 0)),
        )
      : Alert.alert(
          "Send a photo of a workout",
          "The coach turns it into a planned workout.",
          [
            { text: "Cancel", style: "cancel" },
            { text: "Your photos", onPress: () => photo(false) },
            { text: "Camera", onPress: () => photo(true) },
          ],
          { cancelable: true },
        );
  return (
    <View
      style={{ borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: t.line, paddingTop: 8, paddingBottom: 10 }}
    >
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        style={{ flexGrow: 0, marginBottom: 8 }}
        contentContainerStyle={{ gap: 6, paddingHorizontal: PAD }}
      >
        {suggestions.map((s) => (
          <Pressable
            key={s}
            onPress={() => onSend(s)}
            accessibilityRole="button"
            hitSlop={{ top: 6, bottom: 4 }}
            style={({ pressed }) => [styles.suggestion, { backgroundColor: t.soft }, pressed && { opacity: 0.6 }]}
          >
            <T kind="small" color={t.ink} style={{ fontWeight: "500" }}>
              {s}
            </T>
          </Pressable>
        ))}
      </ScrollView>
      <View style={[styles.box, { backgroundColor: t.card, borderColor: t.line }]}>
        {photos ? (
          <Pressable
            onPress={pick}
            accessibilityRole="button"
            accessibilityLabel="Send a workout photo"
            hitSlop={6}
            style={({ pressed }) => [styles.round, pressed && { backgroundColor: t.soft }]}
          >
            <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke={t.muted} strokeWidth={1.9}>
              <Path
                d="M4 8.5A2.5 2.5 0 0 1 6.5 6h1.2l1.3-2h6l1.3 2h1.2A2.5 2.5 0 0 1 20 8.5v8a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 16.5z"
                strokeLinejoin="round"
              />
              <Circle cx={12} cy={12.5} r={3.4} />
            </Svg>
          </Pressable>
        ) : (
          <View style={{ width: 10 }} />
        )}
        <TextInput
          ref={box}
          {...(Platform.OS === "web" && { rows: 1 })}
          value={text}
          onChangeText={setText}
          multiline
          maxLength={1000}
          placeholder="Message your coach"
          placeholderTextColor={t.muted}
          accessibilityLabel="Message"
          style={[styles.input, { color: t.ink }]}
        />
        <Pressable
          onPress={go}
          disabled={!text.trim()}
          accessibilityRole="button"
          accessibilityLabel="Send"
          accessibilityState={{ disabled: !text.trim() }}
          hitSlop={6}
          style={({ pressed }) => [
            styles.round,
            { backgroundColor: t.accent, opacity: !text.trim() ? 0.35 : pressed ? 0.7 : 1 },
          ]}
        >
          <Svg
            width={20}
            height={20}
            viewBox="0 0 24 24"
            fill="none"
            stroke={t.accentInk}
            strokeWidth={2.4}
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <Path d="M12 19V5M5 12l7-7 7 7" />
          </Svg>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  info: { width: 17, height: 17, borderRadius: 9, borderWidth: 1.2, alignItems: "center", justifyContent: "center" },
  suggestion: { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7 },
  box: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 4,
    marginHorizontal: PAD,
    padding: 5,
    borderWidth: 1,
    borderRadius: 24,
  },
  round: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center" },
  input: {
    flex: 1,
    minHeight: 38,
    maxHeight: 160,
    fontSize: 16,
    lineHeight: 22,
    paddingTop: 8,
    paddingBottom: 8,
    textAlignVertical: "center",
  },
});
