// A small picture of the athlete doing an exercise.
import { Image, View } from "react-native";
import { still } from "./stills";

export function Picture({ id, who, height }: { id: string; who?: "man" | "woman"; height: number }) {
  const picture = still(id, who);
  return picture ? <Image source={picture} style={{ width: "100%", height }} resizeMode="contain" accessible={false} /> : <View style={{ height }} />;
}
