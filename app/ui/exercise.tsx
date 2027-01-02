// Parts of an exercise: a small picture of the athlete doing it, and how to do it.
import { Image, type StyleProp, View, type ViewStyle } from "react-native";
import { T } from "./parts";
import { still } from "./stills";

export function Picture({ id, who, height }: { id: string; who?: "man" | "woman"; height: number }) {
  const picture = still(id, who);
  return picture ? (
    <Image source={picture} style={{ width: "100%", height }} resizeMode="contain" accessible={false} />
  ) : (
    <View style={{ height }} />
  );
}

/** How to do it, in numbered points: on the exercise's own page and while following along. */
export function Cues({ of, small = false, style }: { of: string[]; small?: boolean; style?: StyleProp<ViewStyle> }) {
  const size = small ? { fontSize: 13, lineHeight: 18 } : { fontSize: 16, lineHeight: 24 };
  return (
    <View style={style}>
      {of.map((c, i) => (
        <View key={c} accessible style={{ flexDirection: "row", gap: 6 }}>
          <T kind="note" style={{ width: 16, textAlign: "right", ...size }}>
            {i + 1}.
          </T>
          <T kind="text" style={{ flexShrink: 1, ...size }}>
            {c}
          </T>
        </View>
      ))}
    </View>
  );
}
