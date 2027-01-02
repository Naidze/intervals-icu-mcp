// What a day holds besides its workout: sessions from the library with their pictures, and what was done without a plan.
import { Image, Pressable, View } from "react-native";
import Svg, { Line, Polyline } from "react-native-svg";
import type { Extra, GymCard, Offer, PulseData, Send, TodayData } from "../../src/watts/phone/apptypes";
import { useGo } from "../lib/go";
import { useTheme } from "../theme";
import { Button, Card, Fold, Row, T } from "./parts";
import { Bests, EffectBars } from "./score";
import { SportSign } from "./sign";
import { still } from "./stills";
import { Zones } from "./zones";
import { useWidth } from "./width";

type Act = { send: (s: Send) => void; busy: boolean };
export function InsteadButtons({
  options,
  send,
  busy,
}: Act & { options: NonNullable<TodayData["instead"]>["options"] }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
      {options.map((o) => (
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
  );
}

/** A row that does something, or leads somewhere. */
export function OfferRow({ o, send, busy }: { o: Offer } & Act) {
  const go = useGo();
  return (
    <Row button={o.button} onPress={() => (o.open ? go(o.open) : send(o.send))} disabled={busy && !o.open}>
      {o.text}
    </Row>
  );
}

export function Session({ of: s, ...act }: { of: GymCard } & Act) {
  const t = useTheme(),
    go = useGo();
  return (
    <Card style={{ paddingTop: 14, paddingBottom: s.offers.length || s.log.length ? 0 : 10 }}>
      <Pressable
        onPress={() => go(s.open)}
        accessibilityRole="link"
        accessibilityLabel={`${s.name}, ${s.text}`}
        style={({ pressed }) => ({
          opacity: pressed ? 0.6 : 1,
          paddingBottom: s.offers.length || s.log.length ? 10 : 0,
        })}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 6 }}>
          <View style={{ flex: 1 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
              <SportSign s={s.sign} color={t.muted} size={19} />
              <T kind="strong" style={{ flexShrink: 1, fontWeight: "700" }}>
                {s.name}
              </T>
            </View>
            <T kind="small">
              {s.done ? (
                <T kind="small" color={t.accent} style={{ fontWeight: "700" }}>
                  ✓{" "}
                </T>
              ) : null}
              {s.text}
            </T>
          </View>
          <T kind="note">›</T>
        </View>
        <View style={{ flexDirection: "row", gap: 4 }}>
          {s.stills.map((id, i) => {
            const picture = still(id);
            return picture ? (
              <Image
                key={i}
                source={picture}
                style={{ flex: 1, width: 0, height: 84 }}
                resizeMode="contain"
                accessible={false}
              />
            ) : null;
          })}
        </View>
      </Pressable>
      {s.log.length ? (
        <Fold name="What you did" hint={`${s.log.length} ${s.log.length === 1 ? "exercise" : "exercises"}`}>
          {s.log.map((l, i) => (
            <View key={i} style={{ flexDirection: "row", gap: 12, paddingVertical: 4 }}>
              <T kind="text" style={{ flex: 1 }}>
                {l.name}
              </T>
              <T kind="text">{l.text}</T>
            </View>
          ))}
        </Fold>
      ) : null}
      {s.offers.map((o) => (
        <OfferRow key={o.button} o={o} {...act} />
      ))}
    </Card>
  );
}

/** A finished ride, run or session that wasn't the plan. */
export function ExtraCard({ of: x, ...act }: { of: Extra } & Act) {
  const t = useTheme(),
    offers: Offer[] = [
      ...(x.share
        ? [
            {
              text: "Post it to your story, on a photo or as a sticker.",
              button: "Share",
              send: { do: "open" },
              open: x.share,
            },
          ]
        : []),
      ...(x.offer ? [x.offer] : []),
    ];
  return (
    <Card style={{ paddingBottom: offers.length ? 2 : 16 }}>
      <View
        style={{
          flexDirection: "row",
          flexWrap: "wrap",
          justifyContent: "space-between",
          alignItems: "center",
          columnGap: 16,
          rowGap: 2,
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexShrink: 1 }}>
          <SportSign s={x.sign} color={t.muted} size={21} />
          <T kind="head" style={{ flexShrink: 1 }}>
            {x.name}{" "}
            <T kind="head" color={t.accent} accessibilityLabel="Done">
              ✓
            </T>
          </T>
        </View>
        {x.tag ? (
          <T kind="small" style={{ fontSize: 14 }}>
            {x.tag}
          </T>
        ) : null}
      </View>
      {x.credit ? (
        <T kind="small" style={{ marginTop: 4 }}>
          {x.credit}
        </T>
      ) : null}
      <T kind="text" style={{ marginTop: 6 }}>
        {x.line || x.text}
      </T>
      {x.highlights ? (
        <View style={{ marginTop: 12 }}>
          <Bests of={x.highlights} />
        </View>
      ) : null}
      {x.effect ? (
        <View style={{ marginTop: 12 }}>
          <EffectBars of={x.effect} />
        </View>
      ) : null}
      {x.graph ? <Pulse of={x.graph} name={x.name} /> : null}
      <View style={{ height: 14 }} />
      {x.zones ? (
        <Fold name="Time in zones" hint={x.zones.hint}>
          <Zones of={x.zones.parts} />
        </Fold>
      ) : null}
      {offers.map((o) => (
        <OfferRow key={o.button} o={o} {...act} />
      ))}
    </Card>
  );
}

const H = 120,
  TOP = 20,
  LEFT = 30;
/** Heart rate, and a run's pace, over the time it took. */
function Pulse({ of: g, name }: { of: PulseData; name: string }) {
  const t = useTheme(),
    [w, box] = useWidth(),
    left = g.beats.length ? LEFT : 0,
    right = g.paces.length ? 34 : 0,
    wide = w - left - right;
  const y = (v: number) => TOP + (1 - v) * H,
    points = (l: [number, number][]) => l.map(([a, b]) => `${left + a * wide},${y(b)}`).join(" ");
  const small = { position: "absolute", fontSize: 11, lineHeight: 14 } as const;
  return (
    <View
      style={{ marginTop: 14, height: TOP + H + 20 }}
      {...box}
      accessible
      accessibilityRole="image"
      accessibilityLabel={`${name}: ${g.pace.length ? "pace and heart rate" : "heart rate"} graph`}
    >
      {w ? (
        <>
          <Svg width={w} height={TOP + H + 1}>
            <Line x1={left} x2={w - right} y1={y(0)} y2={y(0)} stroke={t.line} />
            <Polyline
              points={points(g.pace)}
              fill="none"
              stroke={t.ink}
              strokeWidth={1.6}
              strokeLinejoin="round"
              opacity={0.85}
            />
            <Polyline
              points={points(g.hr)}
              fill="none"
              stroke={t.hr}
              strokeWidth={1.4}
              strokeLinejoin="round"
              opacity={0.8}
            />
          </Svg>
          {g.beats.length ? (
            <T kind="small" maxFontSizeMultiplier={1.1} style={[small, { left: 0, top: 0 }]}>
              bpm
            </T>
          ) : null}
          {g.beats.map((b) => (
            <T key={b.text} kind="small" maxFontSizeMultiplier={1.1} style={[small, { left: 0, top: y(b.y) - 7 }]}>
              {b.text}
            </T>
          ))}
          {g.paces.length ? (
            <T kind="small" maxFontSizeMultiplier={1.1} style={[small, { right: 0, top: 0 }]}>
              min/km
            </T>
          ) : null}
          {g.paces.map((b) => (
            <T key={b.y} kind="small" maxFontSizeMultiplier={1.1} style={[small, { right: 0, top: y(b.y) - 7 }]}>
              {b.text}
            </T>
          ))}
          {g.minutes.map((m) => (
            <T
              key={m.text}
              kind="small"
              maxFontSizeMultiplier={1.1}
              style={[small, { width: 40, textAlign: "center", left: left + m.x * wide - 20, top: TOP + H + 5 }]}
            >
              {m.text === "0" ? "0" : `${m.text}′`}
            </T>
          ))}
        </>
      ) : null}
    </View>
  );
}

/** Everything else on a day: the library's sessions as cards, the rest folded or shown. shown: no need to unfold. */
export function Besides({
  title,
  gym = [],
  others,
  also,
  shown = false,
  ...act
}: { title: string; gym?: GymCard[]; others: Extra[]; also?: { hint: string; open: boolean }; shown?: boolean } & Act) {
  const extra = others.filter((x) => !x.session),
    cards = (
      <View style={{ gap: 12 }}>
        {extra.map((x, i) => (
          <ExtraCard key={i} of={x} {...act} />
        ))}
      </View>
    );
  return (
    <>
      {gym.length ? (
        <View style={{ gap: 12, marginVertical: 20 }}>
          {gym.map((s) => (
            <Session key={s.id} of={s} {...act} />
          ))}
        </View>
      ) : null}
      {!extra.length ? null : shown ? (
        <View style={{ marginVertical: 20 }}>{cards}</View>
      ) : (
        <Fold name={title} hint={also?.hint} start={also?.open}>
          {cards}
        </Fold>
      )}
    </>
  );
}

/** Something that would do good today, offered and not planned. The ✕ puts it away for the day. */
export function Tip({ of, title, ...act }: { of: GymCard; title: string } & Act) {
  return (
    <View style={{ marginTop: 8, marginBottom: 24 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <T kind="small">{title}</T>
        <Pressable
          onPress={() => act.send({ do: "hidetip" })}
          disabled={act.busy}
          accessibilityRole="button"
          accessibilityLabel={`Hide ${of.name} for today`}
          style={({ pressed }) => ({
            width: 44,
            height: 44,
            marginRight: -14,
            alignItems: "center",
            justifyContent: "center",
            opacity: pressed ? 0.6 : 1,
          })}
        >
          <T kind="small" style={{ fontSize: 14 }}>
            ✕
          </T>
        </Pressable>
      </View>
      <Session of={of} {...act} />
    </View>
  );
}
