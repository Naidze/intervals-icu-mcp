// The session builder's sums and words, as in the website's script (src/watts/strength/gymbuild.ts).
import type { BuildData, BuildDef, OwnItem } from "../../src/watts/phone/apptypes";

export type Move = BuildData["library"][number]["list"][number];
/** A row of the list: an exercise with a name of its own, so that it stays the same one while it moves. */
export type Item = OwnItem & { key: number };
export const secs = (n: number) =>
  n < 60 || n % 60
    ? n > 90
      ? `${Math.floor(n / 60)}:${String(n % 60).padStart(2, "0")} min`
      : `${n} s`
    : `${n / 60} min`;
export const held = (o: OwnItem, x?: Move) => !!(x ? x.hold : o.hold);
const sides = (o: OwnItem, x?: Move) => !!(x ? x.side : o.side);
export const dose = (o: OwnItem, x?: Move) =>
  `${o.sets} × ${held(o, x) ? secs(o.reps) : o.reps}${sides(o, x) ? " each side" : ""}${o.rest ? ` · rest ${secs(o.rest)}` : ""}`;
/** "about 35 min", with five to warm up when there's weight in it. */
export function total(own: OwnItem[], kind: BuildDef["kind"], moves: Map<string, Move>) {
  if (!own.length) return "";
  let s = 0,
    warm = 0;
  for (const o of own) {
    const x = o.id ? moves.get(o.id) : undefined,
      rep = x ? (x.rep > 1 && x.rep < 2 ? 3 : x.rep) : 3;
    s += o.sets * ((held(o, x) ? o.reps : o.reps * rep) * (sides(o, x) ? 2 : 1) + o.rest) + 15;
    if (x?.kit) warm = 5;
  }
  return `about ${Math.round(s / 60) + (kind === "strength" ? warm : 0)} min`;
}
/** What the steppers go by, and how far. */
export const STEPS = {
  sets: { by: 1, from: 1, to: 10 },
  reps: { by: 1, from: 1, to: 100 },
  hold: { by: 5, from: 5, to: 600 },
  rest: { by: 15, from: 0, to: 600 },
};
export const step = (now: number, { by, from, to }: (typeof STEPS)["sets"], up: boolean) =>
  Math.max(from, Math.min(to, (up ? Math.floor(now / by) + 1 : Math.ceil(now / by) - 1) * by));
export const added = (x: Move): OwnItem => ({
  id: x.id,
  sets: x.mob ? 2 : 3,
  reps: x.hold ? (x.mob ? 45 : 30) : x.mob ? 8 : 10,
  rest: x.mob ? 10 : x.hold ? 30 : 60,
});
export const typed = (kind: BuildDef["kind"]): OwnItem => ({
  n: "",
  sets: 3,
  reps: 10,
  rest: kind === "strength" ? 60 : 30,
});
export const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
/** What's still missing. */
export const missing = (n: string, own: OwnItem[]) =>
  !n.trim()
    ? "Give your session a name."
    : !own.length
      ? "Add at least one exercise."
      : own.some((o) => !o.id && !o.n?.trim())
        ? "One of your exercises has no name yet."
        : "";
