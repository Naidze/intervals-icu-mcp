// Pictures drawn with the website's own code (lib/drawn.js): on the screen, and as a file to share. This is the phone's
// way, with Skia; drawing.web.tsx is the browser's, for looking at the app there.
import { Canvas, Picture, Skia, type SkImage } from "@shopify/react-native-skia";
import { useMemo } from "react";
import { Platform, View } from "react-native";
import type { Drawable } from "../lib/drawn";
import { path2D, pen, type Type, typeOf } from "../lib/pen";

/** Draws on something of this size, whatever size it's shown in. */
export interface Sketch {
  width: number;
  height: number;
  draw: (on: Drawable) => void;
}
export interface Photo {
  image: unknown;
  width: number;
  height: number;
}

let type: Type | undefined;
const letters = () => (type ||= typeOf(Skia, Platform.OS === "ios" ? "System" : "sans-serif"));
export const Path2D = path2D(Skia);

function record({ width, height, draw }: Sketch, scale: number) {
  const recorder = Skia.PictureRecorder(),
    canvas = recorder.beginRecording(Skia.XYWHRect(0, 0, width * scale, height * scale));
  canvas.scale(scale, scale);
  draw(pen(Skia, canvas, letters(), width, height));
  return recorder.finishRecordingAsPicture();
}
/** Something to measure with: nothing drawn on it is seen. */
export const scrap = (): Drawable =>
  pen(Skia, Skia.PictureRecorder().beginRecording(Skia.XYWHRect(0, 0, 1, 1)), letters(), 1, 1);

/** wide: how wide it's shown. It's drawn again when `of` is another one. */
export function Drawing({ of, wide, round = 0 }: { of: Sketch; wide: number; round?: number }) {
  const scale = wide / of.width,
    picture = useMemo(() => record(of, scale), [of, scale]);
  return (
    <View style={{ width: wide, height: of.height * scale, borderRadius: round, overflow: "hidden" }}>
      <Canvas style={{ flex: 1 }}>
        <Picture picture={picture} />
      </Canvas>
    </View>
  );
}

/** In its full size, as base64: a PNG (what isn't drawn on is see-through) or a JPEG. */
export function render(of: Sketch, jpeg = false): string {
  const surface = Skia.Surface.MakeOffscreen(of.width, of.height) || Skia.Surface.Make(of.width, of.height);
  if (!surface) throw new Error("nothing to draw on");
  of.draw(pen(Skia, surface.getCanvas(), letters(), of.width, of.height));
  surface.flush();
  return jpeg ? surface.makeImageSnapshot().encodeToBase64(3, 92) : surface.makeImageSnapshot().encodeToBase64();
}
export async function loadPhoto(uri: string): Promise<Photo> {
  const image: SkImage | null = Skia.Image.MakeImageFromEncoded(await Skia.Data.fromURI(uri));
  if (!image) throw new Error("not a picture");
  return { image, width: image.width(), height: image.height() };
}
