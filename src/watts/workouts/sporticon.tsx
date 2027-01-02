// The small sign of what a day holds: a cyclist, a runner, a dumbbell (strength), a gentle stretch to the side (mobility,
// physio) or Zzz (rest). Solid figures, like a sports watch draws them: a thick body, thinner arms. One colour, the
// text's own, because the colours in the app mean zones. It carries its own name for screen readers and as a tooltip; `quiet` where the words beside it already say the sport.
import { Raw } from "../../jsx.js";
import { SIGNS, type SportSign } from "../strength/signs.js";

export type { SportSign };
const WORD: Record<SportSign, string> = {
  ride: "Ride",
  run: "Run",
  strength: "Strength",
  mobility: "Mobility",
  rest: "Rest",
};

export const SportIcon = ({ s, quiet = false }: { s: SportSign | null | undefined; quiet?: boolean }) =>
  s ? (
    <svg
      class="sport"
      data-sport={s}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
      {...(quiet ? { "aria-hidden": "true" } : { role: "img", "aria-label": WORD[s] })}
    >
      {quiet ? null : <title>{WORD[s]}</title>}
      <Raw html={SIGNS[s]} />
    </svg>
  ) : null;

/** The sign of a finished session: its kind, or for anything else (Garmin sends physio as a plain "Workout") its name. */
export const signOf = (l: { kind?: string; type?: string; name?: string }): SportSign | null =>
  l.kind === "ride" || l.kind === "run"
    ? l.kind
    : l.kind === "gym"
      ? "strength"
      : /yoga|pilates|stretch|mobility|physio|foam|fizio|tempim/i.test(`${l.type || ""} ${l.name || ""}`)
        ? "mobility"
        : null;

/** Today's row to do another sport instead: one button each, with its sign. The buttons post `name` = ride, run,
 *  strength or mobility; `fields` go along. */
export const InsteadRow = ({
  action,
  text,
  signs,
  name = "do",
  fields = {},
}: {
  action: string;
  text: string;
  signs: SportSign[];
  name?: string;
  fields?: Record<string, string>;
}) => (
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
