// Picking a day months ahead: a field, and a month at a time from the bottom of the screen. Only the days that work can be tapped.
import { useState } from "react";
import { Pressable, View } from "react-native";
import { addDays, dayName } from "../lib/days";
import { useTheme } from "../theme";
import { PAD, T } from "./parts";
import { Sheet } from "./select";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"], DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const next = (month: string, by: number) => { const n = Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1 + by; return `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, "0")}`; };
const nameOf = (month: string) => `${MONTHS[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`;

export function DateField({ label, value, min, max, onPick }: { label: string; value: string; min: string; max: string; onPick: (date: string) => void }) {
  const t = useTheme(), [open, setOpen] = useState(false), [month, setMonth] = useState((value || min).slice(0, 7));
  const first = month + "-01", gap = (new Date(first + "T12:00:00Z").getUTCDay() + 6) % 7, start = addDays(first, -gap);
  const cells = Array.from({ length: 42 }, (_, i) => addDays(start, i));
  const turn = (by: number, word: string, sign: string) => {
    const to = next(month, by), can = to >= min.slice(0, 7) && to <= max.slice(0, 7);
    return <Pressable onPress={() => setMonth(to)} disabled={!can} accessibilityRole="button" accessibilityLabel={word} accessibilityState={{ disabled: !can }} style={({ pressed }) => ({ width: 48, height: 44, alignItems: "center", justifyContent: "center", opacity: !can ? 0.3 : pressed ? 0.6 : 1 })}><T kind="big" color={t.accent}>{sign}</T></Pressable>;
  };
  return (
    <View style={{ gap: 6 }}>
      <T kind="strong" accessible={false}>{label}</T>
      <Pressable onPress={() => { setMonth((value || min).slice(0, 7)); setOpen(true); }} accessibilityRole="button" accessibilityLabel={`${label}: ${value ? dayName(value) : "not picked"}`} style={({ pressed }) => ({ minHeight: 46, justifyContent: "center", paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, borderColor: t.line, backgroundColor: t.bg, opacity: pressed ? 0.6 : 1 })}>
        <T kind="text" color={value ? t.ink : t.muted} style={{ fontSize: 16 }}>{value ? `${dayName(value)} ${value.slice(0, 4)}` : "Pick a day"}</T>
      </Pressable>
      <Sheet title={label} open={open} onClose={() => setOpen(false)}>
        <View style={{ paddingHorizontal: PAD }}>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
            {turn(-1, "The month before", "‹")}
            <T kind="strong" style={{ fontSize: 16 }} accessibilityLiveRegion="polite">{nameOf(month)}</T>
            {turn(1, "The next month", "›")}
          </View>
          <View style={{ flexDirection: "row" }} accessible={false}>{DAYS.map((d) => <T key={d} kind="small" maxFontSizeMultiplier={1.2} style={{ width: `${100 / 7}%`, textAlign: "center" }}>{d}</T>)}</View>
          <View style={{ flexDirection: "row", flexWrap: "wrap", marginBottom: 8 }}>
            {cells.map((d) => {
              const here = d.slice(0, 7) === month, can = here && d >= min && d <= max, on = d === value;
              return (
                <Pressable key={d} onPress={() => { setOpen(false); onPick(d); }} disabled={!can} accessible={here} accessibilityRole="button" accessibilityLabel={dayName(d)} accessibilityState={{ selected: on, disabled: !can }} style={({ pressed }) => ({ width: `${100 / 7}%`, height: 44, alignItems: "center", justifyContent: "center", opacity: !here ? 0 : !can ? 0.35 : pressed ? 0.6 : 1 })}>
                  <View style={{ width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center", backgroundColor: on ? t.accent : "transparent" }}><T kind="text" maxFontSizeMultiplier={1.3} color={on ? t.accentInk : t.ink} style={{ fontSize: 16, fontWeight: on ? "700" : "400" }}>{Number(d.slice(8))}</T></View>
                </Pressable>
              );
            })}
          </View>
        </View>
      </Sheet>
    </View>
  );
}
