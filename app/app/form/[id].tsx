// A form of the website: a new plan, the usual week, this week only, strength days, daily suggestions (src/watts/plan/formdata.ts).
import { type Href, useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { FormPage } from "../../../src/watts/phone/apptypes";
import { useForm } from "../../lib/form";
import { tell } from "../../lib/told";
import { PAGES, placeOf } from "../../lib/tabs";
import { useTheme } from "../../theme";
import { Busy } from "../../ui/busy";
import { holds, Parts, type Values } from "../../ui/form";
import { ActionRow, Button, Flash, PAD, T } from "../../ui/parts";
import { Without } from "../../ui/without";
import { Trouble, Wait } from "../../ui/workout";

export default function FormScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <Form key={id} id={id} />;
}

function Form({ id }: { id: string }) {
  const t = useTheme(),
    router = useRouter(),
    { data, busy, trouble, clear, load, send } = useForm(id),
    [changedTo, setChangedTo] = useState<Values>({});
  const d = data?.state === "plan" ? data : null,
    values = { ...d?.values, ...changedTo };
  const done = async (what: Values) => {
    const x = await send(what);
    if (!x) return;
    await new Promise((r) => setTimeout(r, 350)); // the iPhone doesn't like leaving a page while something over it is fading out
    tell({ text: x.text, bad: x.bad });
    router.dismissTo(x.open in PAGES ? placeOf(x.open) : (x.open as Href));
  };
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      {d ? (
        <>
          <Page
            d={d}
            values={values}
            set={(name, value) => {
              clear();
              setChangedTo((was) => ({ ...was, [name]: value }));
            }}
            busy={busy}
            trouble={trouble}
            clear={clear}
            done={done}
          />
          <Busy on={busy} lines={d.busyFor && holds(d.busyFor.when, values) ? d.busyFor.busy : d.busy} />
        </>
      ) : data ? (
        <Without of={data as Exclude<typeof data, FormPage>} title="Nothing to change" />
      ) : trouble ? (
        <Wait title="No answer" text={trouble}>
          <Button label="Try again" onPress={load} />
        </Wait>
      ) : (
        <ActivityIndicator style={{ marginTop: 120 }} color={t.muted} />
      )}
    </View>
  );
}

function Page({
  d,
  values,
  set,
  busy,
  trouble,
  clear,
  done,
}: {
  d: FormPage;
  values: Values;
  set: (name: string, value: string) => void;
  busy: boolean;
  trouble: string;
  clear: () => void;
  done: (v: Values) => void;
}) {
  const { bottom } = useSafeAreaInsets();
  return (
    <ScrollView
      automaticallyAdjustKeyboardInsets
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      contentContainerStyle={{ paddingHorizontal: PAD, paddingTop: 8, paddingBottom: bottom + 32 }}
    >
      {d.line ? (
        <T kind="note" style={{ marginBottom: 4 }}>
          {d.line}
        </T>
      ) : null}
      <T kind="title" accessibilityRole="header">
        {d.title}
      </T>
      {d.line ? (
        <T style={{ marginTop: 6, marginBottom: 22, fontSize: 16 }}>{d.text}</T>
      ) : (
        <T kind="note" style={{ marginTop: 6, marginBottom: 18 }}>
          {d.text}
        </T>
      )}
      {d.news ? (
        <View style={{ marginBottom: 16 }}>
          <Flash>{d.news}</Flash>
        </View>
      ) : null}
      <Parts of={d.parts} values={values} set={set} />
      {/* Right above the button that was pressed. */}
      {trouble ? (
        <View style={{ marginHorizontal: -PAD, marginTop: 8 }}>
          <Trouble text={trouble} onClose={clear} />
        </View>
      ) : null}
      {d.foot ? (
        <View style={{ marginTop: 24 }}>
          <ActionRow
            title={d.foot.title}
            text={d.foot.text}
            button={d.button}
            onPress={() => done(values)}
            disabled={busy}
          />
        </View>
      ) : (
        <View style={{ marginTop: 16, alignItems: "flex-start", gap: 12 }}>
          <Button main label={d.button} onPress={() => done(values)} disabled={busy} />
          {d.other ? <Button label={d.other.button} onPress={() => done(d.other!.send)} disabled={busy} /> : null}
        </View>
      )}
    </ScrollView>
  );
}
