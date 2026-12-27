// The small sign of what a day holds: a cyclist, a runner, a dumbbell (strength), a gentle stretch to the side (mobility,
// physio) or Zzz (rest). Solid figures, like a sports watch draws them: a thick body, thinner arms. One colour, the
// text's own, because the colours in the app mean zones. It carries its own name for screen readers and as a tooltip; `quiet` where the words beside it already say the sport.
import { Raw } from "./jsx.js";

export type SportSign = "ride" | "run" | "strength" | "mobility" | "rest";
const SHAPES: Record<SportSign, string> = {
  ride: '<circle cx="5.3" cy="17.2" r="3.6" stroke-width="1.8"/><circle cx="18.7" cy="17.2" r="3.6" stroke-width="1.8"/><circle cx="16.5" cy="4.2" r="1.9" fill="currentColor" stroke="none"/><path d="M9.3 10.6l4-3.4" stroke-width="3.4"/><path d="M13.7 7.3l2.2 3.2h2.8" stroke-width="1.9"/><path d="M9.3 11.2l3.2 2.7v3.6" stroke-width="2.3"/>',
  run: '<circle cx="15.4" cy="3.9" r="1.9" fill="currentColor" stroke="none"/><path d="M12.9 8.2l-1.7 4.8" stroke-width="3.6"/><path d="M12.6 7.7L8.8 8.3 7 11.3M13.6 8.2l2.2 3 3.3.5" stroke-width="1.9"/><path d="M11.7 13.4l3 2.8-.7 5M10.7 13.7l-1.7 3.8-4.6.3" stroke-width="2.4"/>',
  strength: '<path d="M8 12h8" stroke-width="2.4"/><path d="M7.2 6.5v11M16.8 6.5v11" stroke-width="3.2"/><path d="M3.2 9.3v5.4M20.8 9.3v5.4" stroke-width="2.4"/>',
  rest: '<path d="M3 11.5h8.2L3 21h8.2" stroke-width="2.4"/><path d="M13 7.5h5L13 13.5h5" stroke-width="2"/><path d="M17.8 2.5h3.4l-3.4 4h3.4" stroke-width="1.7"/>',
  mobility: '<circle cx="16.6" cy="6.9" r="1.9" fill="currentColor" stroke="none"/><path d="M11.3 8.2l3.4 2.2-1.5 4.8-3.8-.3z" fill="currentColor" stroke-width="1.6"/><path d="M11.5 8.5C12 6 13.8 4 17.3 2.5" stroke-width="2"/><path d="M9.9 14.9L6 21.5M12.7 15.1l3.5 6.4" stroke-width="2.4"/><path d="M14.7 10.4l3.2 2.9-4 2" stroke-width="1.6"/>',
};
const WORD: Record<SportSign, string> = { ride: "Ride", run: "Run", strength: "Strength", mobility: "Mobility", rest: "Rest" };

export const SportIcon = ({ s, quiet = false }: { s: SportSign | null | undefined; quiet?: boolean }) =>
  s ? (
    <Raw
      html={`<svg class="sport" data-sport="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" ${quiet ? 'aria-hidden="true"' : `role="img" aria-label="${WORD[s]}"`}>${quiet ? "" : `<title>${WORD[s]}</title>`}${SHAPES[s]}</svg>`}
    />
  ) : null;

/** The sign of a finished session: its kind, or for anything else (Garmin sends physio as a plain "Workout") its name. */
export const signOf = (l: { kind?: string; type?: string; name?: string }): SportSign | null =>
  l.kind === "ride" || l.kind === "run" ? l.kind : l.kind === "gym" ? "strength" : /yoga|pilates|stretch|mobility|physio|foam|fizio|tempim/i.test(`${l.type || ""} ${l.name || ""}`) ? "mobility" : null;

/** Today's row to do another sport instead: one button each, with its sign. The buttons post `name` = ride, run,
 *  strength or mobility; `fields` go along. */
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
