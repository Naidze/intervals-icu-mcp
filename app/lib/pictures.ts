// A drawn picture out of the app: shared, copied, or saved to the phone's photos. Nothing goes to Watts Next.
import * as Clipboard from "expo-clipboard";
import { File, Paths } from "expo-file-system";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import { requestPermissionsAsync, saveToLibraryAsync } from "expo-media-library/legacy";
import * as Sharing from "expo-sharing";
import { Trouble } from "./api";

/** name: with its ending, .png or .jpg. The phone clears these away by itself. */
async function file(name: string, base64: string) {
  const f = new File(Paths.cache, name);
  f.create({ overwrite: true });
  await f.write(base64, { encoding: "base64" });
  return f.uri;
}
export async function share(name: string, base64: string) {
  const jpeg = name.endsWith(".jpg");
  await Sharing.shareAsync(await file(name, base64), {
    mimeType: jpeg ? "image/jpeg" : "image/png",
    UTI: jpeg ? "public.jpeg" : "public.png",
  });
}
export const copy = (base64: string) => Clipboard.setImageAsync(base64);
/** Only adds to the photos; the app can't look at them. */
export async function save(name: string, base64: string) {
  if (!(await requestPermissionsAsync(true, [])).granted)
    throw new Trouble("Watts Next may not save to your photos. You can allow it in your phone's settings.");
  await saveToLibraryAsync(await file(name, base64));
}

/** A photo to put the card on, the right way up and no bigger than needed. Null: the rider changed their mind. */
export async function pickPhoto(): Promise<string | null> {
  const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"] });
  if (r.canceled) return null;
  const from = r.assets[0],
    by = Math.min(1, Math.max(1080 / from.width, 1920 / from.height)),
    picture = ImageManipulator.manipulate(from.uri);
  if (by < 1) picture.resize({ width: Math.ceil(from.width * by) });
  return (await (await picture.renderAsync()).saveAsync({ compress: 0.95, format: SaveFormat.JPEG })).uri;
}
