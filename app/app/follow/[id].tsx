// A session set by set, with the 3D athlete, timers and weights: the website's follow-along (src/watts/strength/gymfollow.tsx) as
// a screen. What comes when is lib/follow.ts. Where you are is kept on the phone, so a closed app loses nothing; the
// server hears about it once, at the end.
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import { type Href, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  AppState,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  TextInput,
  useWindowDimensions,
  View,
  type ViewInstance,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import type { FollowData } from "../../../src/watts/phone/apptypes";
import { Athlete, type Who } from "../../figure/Athlete";
import { clock, follow, MAX_AGE, sameSession, type State } from "../../lib/follow";
import { useKeyboard } from "../../lib/keyboard";
import { useGymSession } from "../../lib/library";
import { pref, setPref } from "../../lib/prefs";
import { type Beep, beep, closeSound, openSound } from "../../lib/sound";
import { placeOf } from "../../lib/tabs";
import { useTheme } from "../../theme";
import { Choice } from "../../ui/choice";
import { ActionRow, Button, Heading, PAD, T } from "../../ui/parts";
import { Cues } from "../../ui/exercise";
import { Looks } from "../../ui/looks";
import { useLook } from "../../lib/look";
import { Trouble, Wait } from "../../ui/workout";

const AWAKE = "follow";

interface Run {
  d: FollowData;
  save: string;
  old: State | null;
}
export default function FollowScreen() {
  const t = useTheme(),
    router = useRouter(),
    { id } = useLocalSearchParams<{ id: string }>(),
    session = useGymSession(id),
    { data, busy, isSample } = session,
    now = data?.state === "plan" ? data : null;
  // Started earlier and not finished: it goes on, also without a connection, unless the session is another one now.
  const [kept] = useState(() => {
    const u = pref("under");
    return u && u.d.id === id && Date.now() - u.seen < MAX_AGE ? u : null;
  });
  const [going, setGoing] = useState<Run | null>(null);
  const old = kept && (!now || sameSession(kept.d, now.follow)) ? kept : null;
  // Once it's started, a new answer from the server doesn't change it.
  const on: Run | null =
    going ||
    (old
      ? { d: old.d, save: old.save, old: follow(old.d).asleep(old.st, old.seen) }
      : now
        ? { d: now.follow, save: now.save, old: null }
        : null);
  const back = () => (router.canGoBack() ? router.back() : router.replace("/"));
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.bg }}>
      {on ? (
        <Follow
          key={on.old ? "old" : "new"}
          d={on.d}
          saveText={on.save}
          old={on.old}
          who={now?.who || "man"}
          busy={busy}
          trouble={session.trouble}
          clear={session.clear}
          onStart={() => setGoing(on)}
          back={back}
          save={async (what) => {
            const done = await session.send({ do: "done", ...what });
            return done
              ? () => router.dismissTo(done.to && done.to !== done.date ? (`/day/${done.to}` as Href) : placeOf("/"))
              : null;
          }}
        />
      ) : busy ? (
        <ActivityIndicator style={{ marginTop: 160 }} color={t.muted} />
      ) : (
        <Wait
          title={isSample ? "Not in the sample" : data ? "No plan yet" : "No answer"}
          text={isSample ? "The sample has a few sessions of each type." : session.trouble || "Go back and try again."}
        >
          <Button label="Go back" onPress={back} />
        </Wait>
      )}
    </SafeAreaView>
  );
}

interface Props {
  d: FollowData;
  saveText: string;
  old: State | null;
  who: Who;
  busy: boolean;
  trouble: string;
  clear: () => void;
  onStart: () => void;
  back: () => void;
  save: (what: Record<string, string | number>) => Promise<(() => void) | null>;
}
function Follow({ d, saveText, old, who, busy, trouble, clear, onStart, back, save }: Props) {
  const t = useTheme(),
    F = useMemo(() => follow(d), [d]),
    strength = d.kind === "strength";
  const [st, setSt] = useState<State | null>(null),
    [, redraw] = useState(0),
    look = useLook(),
    [rpe, setRpe] = useState(0),
    [typed, setTyped] = useState<string | null>(null);
  const [opt, setOpt] = useState(() => ({ awake: true, sound: true, ...pref("follow") }));
  const { height } = useWindowDimensions();
  const frame = useRef<ViewInstance>(null),
    over = useKeyboard(frame),
    live = useRef({ st, opt, F, d, saveText }),
    gone = useRef(false);
  live.current = { st, opt, F, d, saveText };

  const put = (s: State) => {
    if (s.ended && !live.current.st?.ended && F.sets(s) === F.all) beep("done", live.current.opt.sound);
    live.current.st = s;
    setSt(s);
    setPref("under", { d, save: saveText, st: s, seen: Date.now() });
  };
  const act = (f: (s: State, now: number) => State) => {
    setTyped(null);
    if (live.current.st) put(f(live.current.st, Date.now()));
  };
  const begin = (from: State | null) => {
    openSound();
    onStart();
    put(from ? F.again(from, Date.now()) : F.begin(Date.now()));
  };
  const leave = (then = back) => {
    gone.current = true;
    setPref("under", null);
    then();
  };

  // The clock: a few times a second, for what counts down.
  useEffect(() => {
    let last = 0,
      saved = Date.now();
    const timer = setInterval(() => {
      const { st: s, opt: o, F: f, d: of, saveText: text } = live.current,
        now = Date.now();
      if (!s || s.ended || gone.current) return;
      if (now - saved > 10e3) {
        saved = now;
        setPref("under", { d: of, save: text, st: s, seen: now });
      }
      if (s.paused || !f.timed(s)) return;
      const ms = f.left(s, now),
        n = Math.ceil(ms / 1000);
      if (ms <= 0) {
        if (ms > -1500) beep(s.mode === "work" ? "rest" : "go", o.sound);
        last = 0;
        return put(f.advance(s, now));
      }
      if (n <= 3 && n !== last && s.tot > 5) beep("tick" as Beep, o.sound);
      last = n;
      redraw((x) => x + 1);
    }, 200);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    const keep = () => {
      const { st: s, d: of, saveText: text } = live.current;
      if (s && !gone.current) setPref("under", { d: of, save: text, st: s, seen: Date.now() });
    };
    const sub = AppState.addEventListener("change", (a) => a !== "active" && keep());
    return () => {
      sub.remove();
      keep();
      closeSound();
    };
  }, []);
  // The screen stays on from Start to the end, but not through a long pause.
  const awake = opt.awake && !!st && !st.ended,
    paused = !!st?.paused;
  useEffect(() => {
    if (!awake) return;
    activateKeepAwakeAsync(AWAKE).catch(() => null);
    const timer = paused ? setTimeout(() => deactivateKeepAwake(AWAKE).catch(() => null), 600e3) : undefined;
    return () => {
      clearTimeout(timer);
      deactivateKeepAwake(AWAKE).catch(() => null);
    };
  }, [awake, paused]);
  const set = (o: typeof opt) => {
    setOpt(o);
    setPref("follow", o);
  };

  if (st?.ended)
    return (
      <End
        st={st}
        F={F}
        d={d}
        rpe={rpe}
        onRpe={setRpe}
        saveText={saveText}
        busy={busy}
        trouble={trouble}
        clear={clear}
        strength={strength}
        onMore={() => begin(st)}
        onDrop={leave}
        onSave={async () => {
          const on = await save({
            date: d.date,
            min: F.minutes(st),
            sets: F.sets(st),
            of: F.all,
            ...(rpe ? { rpe } : {}),
            ...(strength || d.last.some(Boolean) ? { log: JSON.stringify(F.log(st)) } : {}),
            from: st.t0,
            at: st.since,
          });
          if (on) leave(on);
        }}
      />
    );

  const now = Date.now(),
    s = st ? F.say(st) : null,
    timed = !!st && F.timed(st),
    reps = !!st && !timed,
    secs = st ? Math.max(0, Math.ceil(F.left(st, now) / 1000)) : 0,
    kg = st ? F.kg(st) : 0;
  const from = old ? d.x[F.S[old.k].i] : d.x[0],
    shown = s ? s.id : from.id,
    title = from === d.x[0] && !old ? "" : from.n,
    rest = !st || paused;
  // A small phone (an iPhone SE): the athlete and the count leave room for how to do it, as on the website.
  const small = height < 700,
    room = over ? 1 : small ? 100 : rest ? 150 : 190;
  const two = !!s?.weight;
  const stop = () => {
    if (st) act(F.finish);
    else back();
  };
  const n = !st ? "" : reps ? String(F.goal(st)) : clock(secs),
    unit = !st ? "" : reps ? (F.goal(st) === 1 ? "rep" : "reps") : secs < 60 ? "s" : "min";
  return (
    <View ref={frame} collapsable={false} style={{ flex: 1, paddingBottom: over }}>
      <ScrollView
        contentContainerStyle={{ flexGrow: 1, paddingHorizontal: PAD }}
        keyboardShouldPersistTaps="handled"
        bounces={false}
      >
        <View style={styles.top}>
          <Quiet label="End" onPress={stop} />
          <T kind="note" style={{ fontSize: 14 }}>
            {s?.at || ""}
          </T>
        </View>
        <Bars of={F.bars(st)} />
        <View accessible accessibilityLiveRegion="polite">
          <T
            accessibilityRole="header"
            style={{ fontSize: 24, lineHeight: 36, fontWeight: "700", letterSpacing: -0.24 }}
          >
            {s ? s.title : d.n}
          </T>
          <T style={{ marginTop: 6 }}>
            {s
              ? s.text
              : old
                ? `You stopped at ${title || from.n}. Carry on from there?`
                : `${d.x.length} exercise${d.x.length === 1 ? "" : "s"}, about ${d.min} min.`}
          </T>
        </View>
        {shown ? (
          <View
            style={{
              flexGrow: 1,
              flexBasis: room,
              minHeight: room,
              maxHeight: 420,
              marginHorizontal: -PAD,
              marginTop: 12,
            }}
          >
            <Athlete
              id={shown}
              who={who}
              look={look}
              speed={paused ? 0 : 1}
              mirror={!!s?.left}
              theme={t}
              style={{ flex: 1 }}
            />
            {rest && !over && !(small && st) ? (
              <View style={{ flexDirection: "row", justifyContent: "center", paddingTop: 8 }}>
                <Looks />
              </View>
            ) : null}
          </View>
        ) : null}
        {st && s ? (
          // Reps (or the rest) and the weight side by side, each with its unit under the number: the athlete keeps the room.
          <View style={{ flexDirection: "row", gap: 16, marginTop: 8 }}>
            <View style={{ flex: 1 }}>
              <View style={[styles.count, two && { gap: 4 }]}>
                {reps && !paused ? (
                  <Round
                    label="−"
                    name="One rep less"
                    small={two}
                    onPress={() => act((x) => F.reps(x, -1))}
                    disabled={F.goal(st) < 2}
                  />
                ) : null}
                <View
                  accessible
                  accessibilityRole={timed ? "timer" : undefined}
                  style={two ? styles.half : styles.number}
                >
                  <T
                    maxFontSizeMultiplier={1.1}
                    style={
                      two
                        ? styles.figure
                        : {
                            fontSize: small ? 58 : 76,
                            lineHeight: small ? 62 : 80,
                            fontWeight: "700",
                            letterSpacing: small ? -2.6 : -3.4,
                            fontVariant: ["tabular-nums"],
                          }
                    }
                  >
                    {n}
                  </T>
                  <T
                    kind="note"
                    maxFontSizeMultiplier={two ? 1.2 : undefined}
                    style={two ? styles.unit : { fontSize: 18 }}
                  >
                    {unit}
                  </T>
                </View>
                {reps && !paused ? (
                  <Round label="+" name="One rep more" small={two} onPress={() => act((x) => F.reps(x, 1))} />
                ) : null}
              </View>
              {timed ? (
                <View
                  style={{
                    height: 4,
                    width: "50%",
                    alignSelf: "center",
                    borderRadius: 2,
                    marginTop: two ? 6 : 10,
                    overflow: "hidden",
                    backgroundColor: t.line,
                  }}
                >
                  <View
                    style={{
                      height: 4,
                      width: `${st.tot ? Math.min(100, 100 - (Math.max(0, F.left(st, now)) / (st.tot * 1000)) * 100) : 0}%`,
                      backgroundColor: t.accent,
                    }}
                  />
                </View>
              ) : null}
            </View>
            {two ? (
              <View style={[styles.count, { flex: 1, gap: 4, alignSelf: "flex-start" }]}>
                <Round label="−" name="Less weight" small onPress={() => act((x) => F.stepKg(x, -1))} disabled={!kg} />
                <View style={styles.half}>
                  <TextInput
                    value={typed ?? (kg ? String(kg) : "")}
                    onChangeText={(x) => {
                      setTyped(x);
                      const v = parseFloat(x.replace(",", "."));
                      if (live.current.st) put(F.setKg(live.current.st, Number.isFinite(v) ? v : 0));
                    }}
                    onBlur={() => setTyped(null)}
                    placeholder="0"
                    placeholderTextColor={t.muted}
                    keyboardType="decimal-pad"
                    inputMode="decimal"
                    returnKeyType="done"
                    selectTextOnFocus
                    maxLength={6}
                    accessibilityLabel="Weight in kilograms"
                    maxFontSizeMultiplier={1.1}
                    style={{
                      alignSelf: "stretch",
                      height: 44,
                      padding: 0,
                      borderBottomWidth: 1,
                      borderBottomColor: t.line,
                      color: t.ink,
                      fontSize: 36,
                      fontWeight: "700",
                      letterSpacing: -1,
                      textAlign: "center",
                      fontVariant: ["tabular-nums"],
                    }}
                  />
                  <T kind="note" maxFontSizeMultiplier={1.2} style={styles.unit}>
                    {d.x[F.S[st.k].i].each ? "kg each" : "kg"}
                  </T>
                </View>
                <Round label="+" name="More weight" small onPress={() => act((x) => F.stepKg(x, 1))} />
              </View>
            ) : null}
          </View>
        ) : null}
        {!s || s.cue ? (
          <T
            kind={rest ? "text" : "note"}
            style={[
              { textAlign: "center", marginTop: rest ? 8 : 10, marginBottom: 6 },
              !rest && { fontSize: 13, lineHeight: 18 },
            ]}
          >
            {s ? s.cue : d.how}
          </T>
        ) : null}
        {s?.how.length && !over ? (
          <Cues of={s.how} small style={{ alignSelf: "center", marginTop: s.cue ? 0 : 10, marginBottom: 4 }} />
        ) : null}
        {rest ? (
          <>
            <ActionRow
              title="Keep screen on"
              text="Until you finish."
              side={
                <Switch
                  value={opt.awake}
                  onValueChange={(v) => set({ ...opt, awake: v })}
                  trackColor={{ true: t.accent }}
                  accessibilityLabel="Keep screen on"
                />
              }
            />
            <ActionRow
              title="Sound"
              text="Beeps when a hold or a rest ends."
              side={
                <Switch
                  value={opt.sound}
                  onValueChange={(v) => {
                    set({ ...opt, sound: v });
                    if (v) {
                      openSound();
                      beep("on", true);
                    }
                  }}
                  trackColor={{ true: t.accent }}
                  accessibilityLabel="Sound"
                />
              }
            />
          </>
        ) : null}
      </ScrollView>
      {/* Always in reach: on a small phone the rest scrolls above them. */}
      <View style={{ paddingHorizontal: PAD, paddingBottom: 8 }}>
        <View style={{ flexDirection: "row", gap: 10, marginTop: 8 }}>
          {st ? (
            <Big
              label={paused ? "Resume" : "Pause"}
              main={paused}
              onPress={() => act((x, at) => F.pause(x, at, !x.paused))}
            />
          ) : old ? (
            <Big label="Start over" onPress={() => begin(null)} />
          ) : null}
          <Big
            label={s ? s.next : old ? "Carry on" : "Start"}
            main={!paused}
            onPress={() => (st ? act(F.advance) : begin(old))}
          />
        </View>
        {st ? (
          <View style={styles.skip}>
            <Quiet label="Previous" onPress={() => act(F.previous)} disabled={!st.k} />
            {st.mode === "rest" ? <Quiet label="+15 s" onPress={() => act(F.more)} /> : null}
            <Quiet label="Skip exercise" onPress={() => act(F.skip)} />
          </View>
        ) : null}
      </View>
    </View>
  );
}
type F = ReturnType<typeof follow>;
function End({
  st,
  F,
  d,
  rpe,
  onRpe,
  saveText,
  busy,
  trouble,
  clear,
  strength,
  onMore,
  onDrop,
  onSave,
}: {
  st: State;
  F: F;
  d: FollowData;
  rpe: number;
  onRpe: (n: number) => void;
  saveText: string;
  busy: boolean;
  trouble: string;
  clear: () => void;
  strength: boolean;
  onMore: () => void;
  onDrop: () => void;
  onSave: () => void;
}) {
  const t = useTheme(),
    n = F.sets(st),
    all = n === F.all,
    m = F.minutes(st),
    log = F.log(st);
  const drop = () =>
    n
      ? Alert.alert("Leave without saving?", undefined, [
          { text: "Cancel", style: "cancel" },
          { text: "Discard", style: "destructive", onPress: onDrop },
        ])
      : onDrop();
  return (
    <ScrollView contentContainerStyle={{ paddingHorizontal: PAD, paddingBottom: 40 }}>
      <View style={styles.top} />
      <Bars of={F.bars(st)} />
      <T accessibilityRole="header" style={{ fontSize: 24, lineHeight: 36, fontWeight: "700", letterSpacing: -0.24 }}>
        {all ? "Well done" : n ? "Stopped early" : "Nothing done yet"}
      </T>
      <T style={{ marginTop: 6, marginBottom: 20 }}>
        {n} of {F.all} sets in {m} min.
      </T>
      {trouble ? (
        <View style={{ marginHorizontal: -PAD, marginBottom: 12 }}>
          <Trouble text={`${trouble} Your session is kept here, so you can try again.`} onClose={clear} />
        </View>
      ) : null}
      {strength
        ? log.map((e, i) => (
            <View
              key={e[0]}
              accessible
              style={{
                flexDirection: "row",
                justifyContent: "space-between",
                gap: 16,
                paddingVertical: 8,
                borderTopWidth: i ? 1 : 0,
                borderTopColor: t.line,
              }}
            >
              <T kind="text" style={{ flexShrink: 1 }}>
                {d.x[e[0]].n}
              </T>
              <T kind="note" style={{ flexShrink: 1, textAlign: "right", fontVariant: ["tabular-nums"] }}>
                {F.setsLine(e)}
              </T>
            </View>
          ))
        : null}
      {strength && n ? (
        <>
          <Heading>How hard was it?</Heading>
          <T kind="small">1 is very easy, 10 is all you had. You can leave it out.</T>
          <View style={{ gap: 8, marginTop: 12, marginBottom: 20 }}>
            {[0, 5].map((row) => (
              <View key={row} style={{ flexDirection: "row", gap: 8 }}>
                {[1, 2, 3, 4, 5]
                  .map((i) => row + i)
                  .map((v) => (
                    <Pressable
                      key={v}
                      onPress={() => onRpe(rpe === v ? 0 : v)}
                      accessibilityRole="button"
                      accessibilityLabel={`Effort ${v}`}
                      accessibilityState={{ selected: rpe === v }}
                      style={{
                        flex: 1,
                        minHeight: 46,
                        borderRadius: 12,
                        borderWidth: 1,
                        alignItems: "center",
                        justifyContent: "center",
                        borderColor: rpe === v ? t.ink : t.line,
                        backgroundColor: rpe === v ? t.ink : t.card,
                      }}
                    >
                      <T kind="strong" color={rpe === v ? t.bg : t.ink}>
                        {v}
                      </T>
                    </Pressable>
                  ))}
              </View>
            ))}
          </View>
        </>
      ) : null}
      {n && saveText ? <ActionRow title="Save" text={saveText} button="Save" onPress={onSave} disabled={busy} /> : null}
      {all ? null : (
        <ActionRow
          title="Not finished?"
          text="Go on where you stopped."
          button="Go on"
          onPress={onMore}
          disabled={busy}
        />
      )}
      <ActionRow title="Leave it" text="Nothing is saved." button="Discard" onPress={drop} disabled={busy} />
    </ScrollView>
  );
}

function Bars({ of }: { of: string[] }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: "row", gap: 4, marginTop: 4, marginBottom: 18 }}>
      {of.map((x, i) => (
        <View
          key={i}
          style={{
            flex: 1,
            height: 4,
            borderRadius: 2,
            backgroundColor: x === "on" ? t.accent : x === "now" ? t.muted : t.line,
          }}
        />
      ))}
    </View>
  );
}
/** A round minus or plus. */
function Round({
  label,
  name: said,
  onPress,
  disabled = false,
  small = false,
}: {
  label: string;
  name: string;
  small?: boolean;
  onPress: () => void;
  disabled?: boolean;
}) {
  const t = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={said}
      hitSlop={4}
      style={({ pressed }) => ({
        width: small ? 44 : 48,
        height: small ? 44 : 48,
        borderRadius: 24,
        borderWidth: 1,
        borderColor: t.line,
        backgroundColor: t.card,
        alignItems: "center",
        justifyContent: "center",
        opacity: disabled ? 0.35 : pressed ? 0.6 : 1,
      })}
    >
      <T maxFontSizeMultiplier={1.1} style={{ fontSize: 24, lineHeight: 28, fontWeight: "700" }}>
        {label}
      </T>
    </Pressable>
  );
}
function Big({ label, onPress, main = false }: { label: string; onPress: () => void; main?: boolean }) {
  const t = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => ({
        flex: main ? 1.5 : 1,
        minHeight: 56,
        borderRadius: 14,
        borderWidth: 1,
        alignItems: "center",
        justifyContent: "center",
        borderColor: main ? t.ink : t.line,
        backgroundColor: main ? t.ink : t.card,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <T
        kind="strong"
        color={main ? t.bg : t.ink}
        maxFontSizeMultiplier={1.4}
        style={{ fontSize: 17, fontWeight: "700" }}
      >
        {label}
      </T>
    </Pressable>
  );
}
const Quiet = ({ label, onPress, disabled = false }: { label: string; onPress: () => void; disabled?: boolean }) => (
  <Pressable
    onPress={onPress}
    disabled={disabled}
    hitSlop={8}
    accessibilityRole="button"
    style={({ pressed }) => ({ paddingVertical: 10, opacity: disabled ? 0.35 : pressed ? 0.6 : 1 })}
  >
    <T kind="note" style={{ fontWeight: "600" }}>
      {label}
    </T>
  </Pressable>
);

const styles = StyleSheet.create({
  top: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 44 },
  count: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 20 },
  number: { minWidth: 150, flexDirection: "row", alignItems: "baseline", justifyContent: "center", gap: 8 },
  half: { flex: 1, alignItems: "center" },
  figure: { fontSize: 36, lineHeight: 44, fontWeight: "700", letterSpacing: -1, fontVariant: ["tabular-nums"] },
  unit: { fontSize: 13, lineHeight: 16, marginTop: 2 },
  skip: { flexDirection: "row", justifyContent: "space-between", minHeight: 44, marginTop: 6 },
});
