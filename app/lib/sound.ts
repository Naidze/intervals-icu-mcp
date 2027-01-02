// The follow-along's beeps, over whatever music is playing, also with the phone on silent: they were asked for.
import { type AudioPlayer, createAudioPlayer, setAudioModeAsync } from "expo-audio";
import { Vibration } from "react-native";

const FILES = {
  tick: require("../assets/sounds/tick.wav"),
  on: require("../assets/sounds/on.wav"),
  rest: require("../assets/sounds/rest.wav"),
  go: require("../assets/sounds/go.wav"),
  done: require("../assets/sounds/done.wav"),
};
export type Beep = keyof typeof FILES;
let players: Record<Beep, AudioPlayer> | null = null;
/** Ready before the first one is needed. */
export function openSound() {
  if (players) return;
  try {
    setAudioModeAsync({ playsInSilentMode: true, interruptionMode: "mixWithOthers" }).catch(() => null);
    players = Object.fromEntries(
      Object.entries(FILES).map(([name, file]) => [name, createAudioPlayer(file)]),
    ) as Record<Beep, AudioPlayer>;
  } catch (e) {
    console.warn("no sound:", e);
  }
}
export function closeSound() {
  for (const p of Object.values(players || {})) p.remove();
  players = null;
}
/** The long ones shake the phone too, with the sound off as well. */
export function beep(name: Beep, sound: boolean) {
  if (name !== "tick" && name !== "on") Vibration.vibrate(200);
  const p = sound ? players?.[name] : null;
  if (!p) return;
  p.seekTo(0).catch(() => null);
  p.play();
}
