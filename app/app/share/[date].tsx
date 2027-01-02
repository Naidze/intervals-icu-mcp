// Sharing a done session: its card, how it looks, a photo behind it, then Share, Copy or Save; as the website's page
// (sharePage in src/watts/workouts/share.tsx). The photo stays on the phone.
import { useLocalSearchParams } from "expo-router";
import { useMemo, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import type { ShareData } from "../../../src/watts/phone/apptypes";
import { Trouble } from "../../lib/api";
import { shareCard } from "../../lib/drawn";
import { copy, pickPhoto, save, share } from "../../lib/pictures";
import { useShare } from "../../lib/share";
import { useTheme } from "../../theme";
import { Checks } from "../../ui/check";
import { Drawing, loadPhoto, type Photo, render, scrap, type Sketch } from "../../ui/drawing";
import { Button, Card, PAD, Section, T } from "../../ui/parts";
import { Wait } from "../../ui/workout";

const LOOKS = [
    ["dark", "Dark"],
    ["light", "Light"],
    ["clear", "Clear"],
    ["green", "Green"],
  ] as const,
  PLACES = [
    ["top", "Top"],
    ["mid", "Middle"],
    ["bottom", "Bottom"],
  ] as const;
type Look = (typeof LOOKS)[number][0];
type Place = (typeof PLACES)[number][0];
const ALONE =
    "For stories: tap Copy, open a new story and paste it in. The card comes in as a sticker you can move and resize.",
  ON_PHOTO =
    "Share sends the photo with the card on it (1080×1920, story size). Or save it and post it from your photos.";

/** The card alone, 1000 wide and as high as it gets; or a photo the size of a story with the card on it. */
function sketch(d: ShareData, look: Look, order: number[], photo: Photo | null, place: Place): Sketch {
  const card = shareCard(d.card, { look }, order),
    c = scrap().getContext("2d");
  if (!photo)
    return {
      width: 1000,
      height: Math.ceil(card(c, 0, 0, 1000, false)),
      draw: (on) => void card(on.getContext("2d"), 0, 0, 1000, true),
    };
  const W = 1080 * 0.74,
    H = card(c, 0, 0, W, false),
    y = place === "top" ? 230 : place === "mid" ? (1920 - H) / 2 : 1920 - H - 300;
  return {
    width: 1080,
    height: 1920,
    draw(on) {
      const by = Math.max(1080 / photo.width, 1920 / photo.height),
        w = photo.width * by,
        h = photo.height * by,
        c = on.getContext("2d");
      c.drawImage(photo.image, (1080 - w) / 2, (1920 - h) / 2, w, h);
      card(c, (1080 - W) / 2, Math.max(40, y), W, true);
    },
  };
}

export default function Share() {
  const t = useTheme(),
    { date, id = "" } = useLocalSearchParams<{ date: string; id?: string }>(),
    { data, trouble, load, isSample } = useShare(date, id);
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <ScrollView contentContainerStyle={{ paddingHorizontal: PAD, paddingTop: 8, paddingBottom: 60 }}>
        {data?.state === "plan" ? (
          <Page d={data as ShareData} />
        ) : trouble || data ? (
          <Wait
            title={isSample ? "Not in the sample" : "Nothing to share"}
            text={trouble || (data as { text: string }).text}
          >
            {isSample ? null : <Button label="Try again" onPress={load} />}
          </Wait>
        ) : (
          <ActivityIndicator style={{ marginTop: 120 }} color={t.muted} />
        )}
      </ScrollView>
    </View>
  );
}

function Page({ d }: { d: ShareData }) {
  const t = useTheme(),
    screen = useWindowDimensions(),
    [look, setLook] = useState<Look>("dark"),
    [place, setPlace] = useState<Place>("bottom"),
    [photo, setPhoto] = useState<Photo | null>(null);
  // The numbers go on the card in the order they're picked, the first at the top left.
  const [order, setOrder] = useState(() => d.card.stats.flatMap(([, , on], i) => (on ? [i] : []))),
    [said, setSaid] = useState(ALONE),
    [busy, setBusy] = useState("");
  const of = useMemo(() => sketch(d, look, order, photo, place), [d, look, order, photo, place]);
  const inside = Math.min(screen.width, 700) - 2 * PAD - 34,
    wide = photo ? Math.min(inside, (screen.height * 0.62 * 9) / 16) : Math.min(380, inside - 36);
  const pick = (i: number) => {
    if (order.includes(i)) setOrder(order.filter((x) => x !== i));
    else if (order.length >= d.most) setSaid(`The card fits ${d.most} numbers. Take one off first.`);
    else setOrder([...order, i]);
  };
  const put = (p: Photo | null) => {
    setPhoto(p);
    setSaid(p ? ON_PHOTO : ALONE);
  };
  const add = async () => {
    try {
      const uri = await pickPhoto();
      if (uri) put(await loadPhoto(uri));
    } catch {
      setSaid("That photo could not be opened. Try another one.");
    }
  };
  const act = async (
    what: string,
    wrong: string,
    go: (name: string, base64: string) => Promise<unknown>,
    done?: string,
  ) => {
    setBusy(what);
    try {
      await go(d.card.file + (photo ? ".jpg" : ".png"), render(of, !!photo));
      if (done) setSaid(done);
    } catch (e) {
      setSaid(e instanceof Trouble ? e.message : wrong);
    } finally {
      setBusy("");
    }
  };
  return (
    <>
      <T kind="title" accessibilityRole="header" style={{ marginBottom: 14 }}>
        {d.title}
      </T>
      <Card>
        <View
          accessible
          accessibilityRole="image"
          accessibilityLabel={`${d.card.title}: ${order.map((i) => d.card.stats[i].slice(0, 2).join(" ")).join(", ")}`}
          style={[{ alignItems: "center", borderRadius: 12, overflow: "hidden" }, !photo && { padding: 18 }]}
        >
          {photo ? null : <Checks dim={look === "clear"} />}
          <Drawing of={of} wide={wide} round={photo ? 12 : 0} />
        </View>
        <View style={{ flexDirection: "row", flexWrap: "wrap", rowGap: 8, columnGap: 12, marginTop: 14 }}>
          <Seg label="Look" options={LOOKS} value={look} onPick={setLook} />
          {photo ? <Seg label="Place on the photo" options={PLACES} value={place} onPick={setPlace} /> : null}
        </View>
        <T kind="small" style={{ marginTop: 14, marginBottom: 6 }}>
          Numbers on the card, in the order you pick them (up to {d.most})
        </T>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          {d.card.stats.map(([name], i) => {
            const at = order.indexOf(i),
              on = at >= 0;
            return (
              <Pressable
                key={name}
                onPress={() => pick(i)}
                hitSlop={3}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                style={[
                  styles.chip,
                  on ? { borderColor: t.accent, backgroundColor: t.accent + "24" } : { borderColor: t.line },
                ]}
              >
                {on ? (
                  <View style={[styles.at, { backgroundColor: t.accent }]}>
                    <T
                      kind="small"
                      color={t.accentInk}
                      maxFontSizeMultiplier={1.2}
                      style={{ fontSize: 12, lineHeight: 18, fontWeight: "600" }}
                    >
                      {at + 1}
                    </T>
                  </View>
                ) : null}
                <T
                  kind="small"
                  color={on ? t.ink : t.muted}
                  style={{ fontSize: 14, lineHeight: 21, fontWeight: "600" }}
                >
                  {name}
                </T>
              </Pressable>
            );
          })}
        </View>
        <Section
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 16,
            marginTop: 16,
            paddingTop: 14,
            paddingBottom: 0,
          }}
        >
          <T kind="small" style={{ flex: 1 }}>
            {photo
              ? "Your photo stays on this phone: nothing is uploaded."
              : "Add a photo to put the card on it, or share the card alone as a sticker."}
          </T>
          {photo ? (
            <Button label="Remove photo" onPress={() => put(null)} />
          ) : (
            <Button label="Add photo" onPress={add} />
          )}
        </Section>
        <View style={{ flexDirection: "row", gap: 8, marginTop: 14 }}>
          <View style={{ flex: 1 }}>
            <Button
              main
              compact
              label="Share"
              busy={busy === "share"}
              disabled={!!busy}
              onPress={() => act("share", "Sharing didn't work here. Use Save, then post it from your photos.", share)}
            />
          </View>
          {photo ? null : (
            <View style={{ flex: 1 }}>
              <Button
                label="Copy"
                busy={busy === "copy"}
                disabled={!!busy}
                onPress={() =>
                  act(
                    "copy",
                    "Copying didn't work here. Use Save instead.",
                    (_, x) => copy(x),
                    "Copied. Open a new story and paste it in (tap and hold, then Paste).",
                  )
                }
              />
            </View>
          )}
          <View style={{ flex: 1 }}>
            <Button
              label="Save"
              busy={busy === "save"}
              disabled={!!busy}
              onPress={() =>
                act("save", "The picture couldn't be saved. Take a screenshot instead.", save, "Saved to your photos.")
              }
            />
          </View>
        </View>
        <T kind="small" style={{ marginTop: 10 }} accessibilityLiveRegion="polite">
          {said}
        </T>
      </Card>
    </>
  );
}

function Seg<V extends string>({
  label,
  options,
  value,
  onPick,
}: {
  label: string;
  options: readonly (readonly [V, string])[];
  value: V;
  onPick: (v: V) => void;
}) {
  const t = useTheme();
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      style={{ flexDirection: "row", padding: 3, borderRadius: 10, backgroundColor: t.soft }}
    >
      {options.map(([v, name]) => (
        <Pressable
          key={v}
          onPress={() => onPick(v)}
          hitSlop={{ top: 6, bottom: 6 }}
          accessibilityRole="radio"
          accessibilityState={{ checked: v === value }}
          style={[
            { paddingVertical: 6, paddingHorizontal: 14, borderRadius: 8 },
            v === value && { backgroundColor: t.card, boxShadow: "0 1px 2px rgba(0,0,0,0.12)" },
          ]}
        >
          <T
            kind="small"
            color={v === value ? t.ink : t.muted}
            maxFontSizeMultiplier={1.2}
            style={{ fontSize: 14, lineHeight: 21, fontWeight: "600" }}
          >
            {name}
          </T>
        </Pressable>
      ))}
    </View>
  );
}
const styles = StyleSheet.create({
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
  },
  at: { minWidth: 18, height: 18, borderRadius: 9, alignItems: "center" },
});
