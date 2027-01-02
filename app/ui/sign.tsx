// The small sign of a sport: the website's own drawings (src/watts/strength/signs.ts).
import { SvgXml } from "react-native-svg";
import type { Sign } from "../../src/watts/phone/apptypes";
import { SIGNS } from "../../src/watts/strength/signs";

export const SportSign = ({ s, color, size = 20 }: { s: Sign; color: string; size?: number }) =>
  s ? (
    <SvgXml
      width={size}
      height={size}
      color={color}
      xml={`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${SIGNS[s]}</svg>`}
    />
  ) : null;
