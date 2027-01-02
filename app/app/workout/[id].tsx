// One ride or run of the library, as the website's page (workoutPage in src/watts/workouts/workoutpages.tsx).
import { useLocalSearchParams, useRouter } from "expo-router";
import { useRef } from "react";
import { ActivityIndicator, ScrollView, type ScrollViewInstance, View } from "react-native";
import type { Send } from "../../../src/watts/phone/apptypes";
import { useWorkout } from "../../lib/library";
import { useTheme } from "../../theme";
import { HeroGraph } from "../../ui/graph";
import { PAD } from "../../ui/parts";
import { Use } from "../../ui/use";
import { Head, Said, Stats, Trouble, Wait, WorkoutFolds } from "../../ui/workout";

export default function WorkoutScreen() {
  const t = useTheme(),
    router = useRouter(),
    { id, day } = useLocalSearchParams<{ id: string; day?: string }>(),
    { data, busy, trouble, clear, send, isSample } = useWorkout(id),
    top = useRef<ScrollViewInstance>(null);
  // On the plan: on to that day, which says what was done.
  const use = async (s: Send) => {
    const now = await send(s);
    if (now?.to) router.dismissTo({ pathname: "/day/[date]", params: { date: now.to, said: now.message } });
    else if (now) top.current?.scrollTo({ y: 0, animated: true });
  };
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <Trouble text={trouble} onClose={clear} />
      <ScrollView ref={top} contentContainerStyle={{ paddingHorizontal: PAD, paddingTop: 8, paddingBottom: 60 }}>
        {!data ? (
          busy ? (
            <ActivityIndicator style={{ marginTop: 120 }} color={t.muted} />
          ) : (
            <Wait
              title={isSample ? "Not in the sample" : "No answer"}
              text={isSample ? "The sample has a few workouts of each type." : "Go back and try again."}
            />
          )
        ) : data.state !== "plan" ? (
          <Wait title="No plan yet" text={data.text} />
        ) : (
          <>
            <Said text={data.message} see={data.see} />
            <Head line={data.head.line} title={data.head.title} text={data.head.text} sign={data.sport} />
            <HeroGraph g={data.workout.graph} label={`${data.head.title}: ${data.head.text}`} />
            <Stats of={data.stats} />
            <WorkoutFolds w={data.workout} />
            <Use of={data.use} today={data.date} day={day} busy={busy} onUse={use} />
          </>
        )}
      </ScrollView>
    </View>
  );
}
