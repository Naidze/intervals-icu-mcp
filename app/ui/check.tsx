// The checkerboard behind a picture that is see-through.
import { StyleSheet } from "react-native";
import Svg, { Defs, Path, Pattern, Rect } from "react-native-svg";
import { useTheme } from "../theme";

/** dim: dark in light mode too, for white words. */
export function Checks({ dim }: { dim: boolean }) {
  const t = useTheme(), [soft, line] = dim ? ["#3b4040", "#2e3232"] : [t.soft, t.line];
  return (
    <Svg style={StyleSheet.absoluteFill} width="100%" height="100%">
      <Defs><Pattern id="checks" width={20} height={20} patternUnits="userSpaceOnUse"><Path d="M0 0h10v10H0zM10 10h10v10H10z" fill={line} /></Pattern></Defs>
      <Rect width="100%" height="100%" fill={soft} /><Rect width="100%" height="100%" fill="url(#checks)" />
    </Svg>
  );
}
