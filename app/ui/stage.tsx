// The 3D athlete of a session: its exercises take turns, and what he wears can be picked (Stage in src/watts/strength/gympages.tsx).
import { useEffect, useState } from "react";
import { useWindowDimensions, View } from "react-native";
import { exerciseById } from "../../src/watts/strength/exercises";
import { MOVES, roundOf } from "../../src/watts/figure/poses";
import { Athlete, type Who } from "../figure/Athlete";
import { useLook } from "../lib/look";
import { useTheme } from "../theme";
import { Looks } from "./looks";
import { PAD, T } from "./parts";

/** on: the screen is in front. Under another one the athlete is put away: two at once are too much for a small phone. */
export function Stage({ ids, who, on }: { ids: string[]; who: Who; on: boolean }) {
  const t = useTheme(),
    { height } = useWindowDimensions(),
    [n, setN] = useState(0),
    look = useLook(),
    [turned, setTurned] = useState(false),
    id = ids[n % ids.length];
  // Each plays a couple of rounds, then the next.
  useEffect(() => {
    if (!on || ids.length < 2) return;
    const timer = setTimeout(() => setN((was) => was + 1), Math.max(4, roundOf(MOVES[id])) * 1000);
    return () => clearTimeout(timer);
  }, [on, n, id, ids.length]);
  const size = { height: Math.min(height * 0.44, 340), marginHorizontal: -PAD, marginTop: 12 };
  return (
    <>
      {on ? (
        <Athlete
          id={id}
          who={who}
          look={look}
          speed={1}
          theme={t}
          keepTurn
          onTurn={() => setTurned(true)}
          style={size}
        />
      ) : (
        <View style={size} />
      )}
      <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 12, paddingBottom: 4 }}>
        <T kind="small" color={t.ink} style={{ flexShrink: 1, fontWeight: "600" }}>
          {ids.length > 1 ? exerciseById(id)!.n : ""}
        </T>
        <T kind="small" style={{ opacity: turned ? 0 : 1 }}>
          Drag to turn
        </T>
      </View>
      <View style={{ paddingTop: 8 }}>
        <Looks />
      </View>
    </>
  );
}
