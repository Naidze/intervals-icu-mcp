// The same as drawing.tsx with the browser's own canvas.
import { useLayoutEffect, useRef } from "react";
import type { Drawable } from "../lib/drawn";
import type { Photo, Sketch } from "./drawing";

export const Path2D = globalThis.Path2D;
const canvasOf = (of: Sketch, el = document.createElement("canvas")) => {
  el.width = of.width;
  el.height = of.height;
  of.draw(el);
  return el;
};
export const scrap = (): Drawable => document.createElement("canvas");
export function Drawing({ of, wide, round = 0 }: { of: Sketch; wide: number; round?: number }) {
  const el = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    if (el.current) canvasOf(of, el.current);
  }, [of]);
  return (
    <canvas
      ref={el}
      style={{
        display: "block",
        position: "relative",
        width: wide,
        height: (wide * of.height) / of.width,
        borderRadius: round,
      }}
    />
  );
}
export const render = (of: Sketch, jpeg = false) =>
  canvasOf(of)
    .toDataURL(jpeg ? "image/jpeg" : "image/png", 0.92)
    .split(",")[1];
export async function loadPhoto(uri: string): Promise<Photo> {
  const image = new Image();
  image.src = uri;
  await image.decode();
  return { image, width: image.naturalWidth, height: image.naturalHeight };
}
