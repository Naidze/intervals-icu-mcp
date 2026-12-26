// The small sign of what a workout is: a cyclist, a runner, a dumbbell (strength) or a gentle stretch to the side (mobility, physio).
// One colour, the text's own, because the colours in the app mean zones. It carries its own name for screen readers
// and as a tooltip; `quiet` where the words beside it already say the sport.
import { Raw } from "./jsx.js";

export type SportSign = "ride" | "run" | "strength" | "mobility";
const SHAPES: Record<SportSign, string> = {
  ride: '<circle cx="5.5" cy="17" r="3.7"/><circle cx="18.5" cy="17" r="3.7"/><path d="M12 17.2v-3.7l-3-2.7 4.3-3.6 2.2 3.1h3"/><circle cx="16.2" cy="4.4" r="1.4" fill="currentColor"/>',
  run: '<circle cx="14.8" cy="4" r="1.5" fill="currentColor"/><path d="M6.8 11.2l1.6-3.3 4.6-.6 2.7 3.6 3.3.6"/><path d="M13 7.3l-2.2 6 3.8 2.8-.8 5"/><path d="M10.4 14.6l-1.7 3.2-4.7.2"/>',
  strength: '<path d="M9 12h6M7.5 6v12M16.5 6v12M3.8 8.5v7M20.2 8.5v7" stroke-width="2.6"/>',
  mobility: '<circle cx="14.2" cy="7" r="2" fill="currentColor" stroke="none"/><path d="M5.5 21.5l4-6.5 4.5 6.5"/><path d="M9.5 15c0-2 .2-3.5 1-5"/><path d="M10.5 10C8.3 6.5 10.5 2.8 17 2.5"/><path d="M10.5 10l5.7 2.5-2.7 2.7"/>',
};
const WORD: Record<SportSign, string> = { ride: "Ride", run: "Run", strength: "Strength", mobility: "Mobility" };

export const SportIcon = ({ s, quiet = false }: { s: SportSign | null | undefined; quiet?: boolean }) =>
  s ? (
    <Raw
      html={`<svg class="sport" data-sport="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" ${quiet ? 'aria-hidden="true"' : `role="img" aria-label="${WORD[s]}"`}>${quiet ? "" : `<title>${WORD[s]}</title>`}${SHAPES[s]}</svg>`}
    />
  ) : null;

/** The sign of a finished session: its kind, or for anything else (Garmin sends physio as a plain "Workout") its name. */
export const signOf = (l: { kind?: string; type?: string; name?: string }): SportSign | null =>
  l.kind === "ride" || l.kind === "run" ? l.kind : l.kind === "gym" ? "strength" : /yoga|pilates|stretch|mobility|physio|foam|fizio|tempim/i.test(`${l.type || ""} ${l.name || ""}`) ? "mobility" : null;

/** Today's row to do another sport instead: one button each, with its sign. The buttons post `name` = ride, run or
 *  strength; `fields` go along. */
export const InsteadRow = ({ action, text, signs, name = "do", fields = {} }: { action: string; text: string; signs: SportSign[]; name?: string; fields?: Record<string, string> }) => (
  <form class="cardfoot instead" method="post" action={action}>
    {Object.entries(fields).map(([k, v]) => (
      <input type="hidden" name={k} value={v} />
    ))}
    <span>{text}</span>
    <div>
      {signs.map((s) => (
        <button type="submit" class="ghost small" name={name} value={s} aria-label={`${WORD[s]} instead`}>
          <SportIcon s={s} quiet />
          {WORD[s]}
        </button>
      ))}
    </div>
  </form>
);
