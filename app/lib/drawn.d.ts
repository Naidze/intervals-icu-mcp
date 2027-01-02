// What drawn.js (made from the website's code) takes and gives.
import type { AboutData, ShareCard, YearCard } from "../../src/watts/phone/apptypes";
export interface Drawable {
  width: number;
  height: number;
  getContext(kind: "2d"): any;
}
export function shareCard(
  D: Pick<ShareCard, "title" | "kicker" | "bars" | "zones" | "credit"> & {
    stats: (readonly [string, string, ...unknown[]])[];
  },
  st: { look: string },
  order: number[],
): (c: any, x: number, y: number, W: number, draw: boolean) => number;
export function yearCards(
  year: string | number,
  still: boolean,
  Path2D: new (d: string) => any,
): { draw(on: Drawable, card: YearCard, t: number): void; wait(on: Drawable, ms: number): void };
export interface MapNode {
  kind: "you" | "branch" | "fact";
  label: string;
}
export function kgMap(
  D: { count: number; branches: (Omit<AboutData["branches"][number], "color"> & { color: string })[] },
  col: (name: string) => string,
): {
  draw(c: any, W: number, H: number, ry: number, rx: number, sel?: MapNode | null, hover?: MapNode | null): void;
  at(x: number, y: number): MapNode | null;
  say(n: MapNode): [string, string];
};
