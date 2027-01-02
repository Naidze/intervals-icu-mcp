// The way back above a page on top of the tabs: a line of quiet text, as on the website. The iPhone's own is a big
// round glass button, light on our dark pages, in a bar as high as two lines. Swiping back works as well.
import { Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Path } from "react-native-svg";
import { SAMPLE, useSession } from "../lib/session";
import { useTheme } from "../theme";
import { PAD, T } from "./parts";

function Back({ onBack }: { onBack: () => void }) {
  const t = useTheme();
  return (
    <Pressable
      onPress={onBack}
      accessibilityRole="button"
      accessibilityLabel="Back"
      hitSlop={{ top: 8, bottom: 4, right: 24 }}
      style={({ pressed }) => ({
        alignSelf: "flex-start",
        flexDirection: "row",
        alignItems: "center",
        gap: 5,
        height: 36,
        paddingLeft: PAD,
        paddingRight: 12,
        opacity: pressed ? 0.5 : 1,
      })}
    >
      <Svg width={8} height={14} viewBox="0 0 8 14">
        <Path
          d="M7 1L1 7l6 6"
          fill="none"
          stroke={t.muted}
          strokeWidth={1.8}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </Svg>
      <T kind="note" maxFontSizeMultiplier={1.4} style={{ fontSize: 15 }}>
        Back
      </T>
    </Pressable>
  );
}

export function BackBar({ onBack }: { onBack: () => void }) {
  const t = useTheme(),
    { top, left } = useSafeAreaInsets();
  return (
    <View style={{ paddingTop: top, paddingLeft: left, backgroundColor: t.bg }}>
      <Back onBack={onBack} />
    </View>
  );
}

/** Above every tab while someone looks around the sample: back to the first screen, where you sign in. */
export function SampleBar() {
  const { token, leave } = useSession();
  return token === SAMPLE ? (
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingRight: PAD }}>
      <Back onBack={leave} />
      <T kind="note" maxFontSizeMultiplier={1.4}>
        Sample day
      </T>
    </View>
  ) : null;
}
