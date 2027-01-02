// Building a session of your own: a new one (id "new"), a copy of a library one, or changing yours; as the website's page
// (buildPage in src/watts/strength/gympages.tsx).
import { useLocalSearchParams, useRouter } from "expo-router";
import { useMemo, useRef, useState } from "react";
import { ActivityIndicator, ScrollView, type ScrollViewInstance, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { BuildData } from "../../../src/watts/phone/apptypes";
import { saveBuild, Trouble as Failed } from "../../lib/api";
import { added, type Item, missing, total, typed } from "../../lib/build";
import { changed } from "../../lib/changes";
import { NOT_SAMPLE } from "../../lib/plan";
import { useSession } from "../../lib/session";
import { useBuild } from "../../lib/share";
import { useTheme } from "../../theme";
import { BuildItem, Field, PickMoves } from "../../ui/builder";
import { Choice } from "../../ui/choice";
import { ActionRow, Button, Heading, PAD, T } from "../../ui/parts";
import { Unfolds } from "../../ui/unfold";
import { Trouble, Wait } from "../../ui/workout";

export default function Build() {
  const t = useTheme(),
    { id, s = "" } = useLocalSearchParams<{ id: string; s?: string }>(),
    { data, trouble, load, isSample } = useBuild(id === "new" ? "" : id, s);
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      {data?.state === "plan" ? (
        <Page d={data as BuildData} isSample={isSample} />
      ) : trouble || data ? (
        <Wait title={isSample ? "Not in the sample" : "No answer"} text={trouble || (data as { text: string }).text}>
          {isSample ? null : <Button label="Try again" onPress={load} />}
        </Wait>
      ) : (
        <ActivityIndicator style={{ marginTop: 120 }} color={t.muted} />
      )}
    </View>
  );
}

function Page({ d, isSample }: { d: BuildData; isSample: boolean }) {
  const router = useRouter(),
    { token, leave } = useSession(),
    { bottom } = useSafeAreaInsets(),
    top = useRef<ScrollViewInstance>(null),
    keys = useRef(0);
  const [kind, setKind] = useState(d.def.kind),
    [n, setN] = useState(d.def.n),
    [about, setAbout] = useState(d.def.about),
    [own, setOwn] = useState<Item[]>(() => d.def.own.map((o) => ({ ...o, key: ++keys.current })));
  const [open, setOpen] = useState<number | null>(null),
    [picking, setPicking] = useState(false),
    [wrong, setWrong] = useState(""),
    [busy, setBusy] = useState(false);
  const moves = useMemo(() => new Map(d.library.flatMap((s) => s.list).map((x) => [x.id, x])), [d]);
  const say = (text: string) => {
    setWrong(text);
    if (text) top.current?.scrollTo({ y: 0, animated: true });
  };
  const add = (o: Omit<Item, "key">, opened = false) => {
    if (own.length >= d.most) return (setPicking(false), say(`A session holds up to ${d.most} exercises.`));
    const item = { ...o, key: ++keys.current };
    setWrong("");
    setOwn((was) => [...was, item]);
    if (opened) setOpen(item.key);
  };
  const change = (key: number, to: Partial<Item>) => {
    setWrong("");
    setOwn((was) => was.map((o) => (o.key === key ? { ...o, ...to } : o)));
  };
  const move = (key: number, by: -1 | 1) =>
    setOwn((was) => {
      const i = was.findIndex((o) => o.key === key),
        j = i + by,
        now = [...was];
      if (j < 0 || j >= was.length) return was;
      [now[i], now[j]] = [now[j], now[i]];
      return now;
    });
  const save = async () => {
    const bad = missing(n, own);
    if (bad) return say(bad);
    if (isSample || !token) return say(NOT_SAMPLE);
    setBusy(true);
    try {
      const x = await saveBuild(token, {
        id: d.def.id,
        kind,
        n: n.trim(),
        about: about.trim(),
        own: own.map(({ key: _, ...o }) => o),
      });
      changed();
      if (x.state === "signedout") return leave();
      if (x.state !== "sent") return say(x.text);
      const to = { pathname: "/session/[id]" as const, params: { id: x.to, said: x.message } };
      // Changed: back to its page, which is under this one. A new one takes the builder's place.
      if (d.def.id) router.dismissTo(to);
      else router.replace(to);
    } catch (e) {
      say(e instanceof Failed ? e.message : "Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  };
  const sum = total(own, kind, moves);
  return (
    <>
      <Trouble text={wrong} onClose={() => setWrong("")} />
      <ScrollView
        ref={top}
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ paddingHorizontal: PAD, paddingTop: 8, paddingBottom: bottom + 48 }}
      >
        <T kind="note" style={{ marginBottom: 4 }}>
          {d.line}
        </T>
        <T kind="title" accessibilityRole="header">
          {d.title}
        </T>
        {d.kinds ? (
          <View style={{ marginTop: 16 }}>
            <Choice options={d.kinds.map((k) => [k.id, k.name] as const)} value={kind} onPick={setKind} />
          </View>
        ) : null}
        {kind === "physio" ? (
          <T kind="note" style={{ marginTop: 12 }}>
            {d.physio}
          </T>
        ) : null}
        <View style={{ marginTop: 18, gap: 18 }}>
          <Field
            label="Name"
            hint="Leg day"
            value={n}
            most={60}
            onChange={(v) => {
              setWrong("");
              setN(v);
            }}
          />
          <Field label="What it's for (optional)" value={about} most={200} onChange={setAbout} />
        </View>
        <View style={{ flexDirection: "row", alignItems: "baseline", justifyContent: "space-between" }}>
          <Heading>Exercises</Heading>
          <T kind="note" accessibilityLiveRegion="polite">
            {sum}
          </T>
        </View>
        <Unfolds scroll={top}>
          {own.length ? (
            own.map((o) => (
              <BuildItem
                key={o.key}
                of={o}
                x={o.id ? moves.get(o.id) : undefined}
                who={d.who}
                note={kind === "physio" ? "Note, in your physio's words" : "Note, like 20 kg"}
                open={open === o.key}
                onOpen={() => setOpen(open === o.key ? null : o.key)}
                onChange={(to) => change(o.key, to)}
                onMove={(by) => move(o.key, by)}
                onRemove={() => setOwn(own.filter((x) => x !== o))}
              />
            ))
          ) : (
            <T kind="note" style={{ marginBottom: 12 }}>
              Nothing here yet. Add from the library, or type your own.
            </T>
          )}
        </Unfolds>
        <View style={{ height: 12 }} />
        <ActionRow
          title="From the library"
          text="All with the 3D athlete."
          button="Add"
          onPress={() => setPicking(true)}
        />
        <ActionRow
          title="Type your own"
          text="Anything the library doesn't have."
          button="Type"
          onPress={() => add(typed(kind), true)}
        />
        <ActionRow title={d.save.title} text={d.save.text} side={<Button label="Save" onPress={save} busy={busy} />} />
      </ScrollView>
      <PickMoves
        open={picking}
        onClose={() => setPicking(false)}
        of={d.library}
        who={d.who}
        onAdd={(x) => add(added(x))}
      />
    </>
  );
}
