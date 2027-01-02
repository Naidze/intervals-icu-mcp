// A photo of a workout for the coach: made small enough to send, and a tiny copy for the chat.
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import { Trouble } from "./api";

async function shrink(from: ImagePicker.ImagePickerAsset, longest: number, compress: number) {
  const by = Math.min(1, longest / Math.max(from.width, from.height, 1));
  const picture = ImageManipulator.manipulate(from.uri);
  if (by < 1) picture.resize({ width: Math.round(from.width * by) });
  const { base64 } = await (await picture.renderAsync()).saveAsync({ base64: true, compress, format: SaveFormat.JPEG });
  if (!base64) throw new Error("no picture");
  return "data:image/jpeg;base64," + base64;
}

/** Null: the rider changed their mind. */
export async function takePhoto(camera: boolean): Promise<{ photo: string; thumb: string } | null> {
  if (camera && !(await ImagePicker.requestCameraPermissionsAsync()).granted)
    throw new Trouble(
      "Watts Next may not use the camera. You can allow it in your phone's settings, or pick a photo you already have.",
    );
  try {
    const r = await (camera
      ? ImagePicker.launchCameraAsync({ mediaTypes: ["images"] })
      : ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"] }));
    if (r.canceled) return null;
    const [photo, thumb] = await Promise.all([shrink(r.assets[0], 1600, 0.82), shrink(r.assets[0], 400, 0.7)]);
    return { photo, thumb };
  } catch {
    throw new Trouble("Couldn't open that photo. Try another one, or take a screenshot of it.");
  }
}
