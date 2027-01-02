// The setup guide for the phone app (api.ts): the same steps as the website's (setup.tsx), each opening to what the app's
// settings draw (Setting in apptypes.ts).

import type { Setting, SetupData } from "../phone/apptypes.js";
import { partsOf, progressOf, seenOf } from "../phone/appjsx.js";
import { SeenRows, StepsDone } from "./firststeps.js";
import { garminOffered } from "../garmin/garmincard.js";
import { claudeRows, garminRows, saidOf } from "./settingsapp.js";
import { openSetup, SETUP_SUB, SETUP_TITLE, stepInside } from "./setup.js";
import type { Day } from "../../types.js";

const NOTIFICATIONS: Setting = { kind: "note", text: "Turn on notifications to hear from your coach.", ink: true };
// The settings' outcomes, by the step they belong to.
const STEP: Record<string, string> = { devices: "device", garmin: "garmin", claude: "claude" };

export async function setupData(ctx: any, q: URLSearchParams, today: Day): Promise<SetupData> {
  const { env, base, owner, claudeKey, isOwner } = ctx,
    now = await openSetup(ctx, today, "app", true);
  const { a, start, steps, open, seen, older, push, received } = now,
    inside = stepInside(ctx, now, null),
    said = saidOf(q, a);
  const parts = (id: string): Setting[] => {
    if (id === "garmin" && garminOffered(env, owner)) return garminRows(owner.garminLink, received, today);
    if (id === "claude") return claudeRows(claudeKey, undefined, isOwner);
    if (id === "phone")
      return [
        NOTIFICATIONS,
        {
          kind: "row",
          title: "Notifications",
          text: push?.subs.length ? "On" : "Off",
          button: "Open",
          open: "/settings#notifications",
        },
      ];
    return partsOf(inside[id], base);
  };
  return {
    state: "plan",
    title: SETUP_TITLE,
    text: SETUP_SUB,
    progress: progressOf(<StepsDone steps={steps} />),
    steps: steps.map((p) => ({
      id: p.id,
      at: p.at,
      title: p.title,
      text: p.done ? (p.skipped ? "Skipped" : "Done") : p.tag,
      done: p.done,
      open: p.id === open,
      inside: parts(p.id),
      ...(start && !start.off && !p.done && !p.waits
        ? {
            skip: {
              label: p.skip === "Skip" ? "Skip this step" : p.skip,
              send: { do: "page", path: "/first-steps", step: p.id, back: "setup" },
            },
          }
        : {}),
    })),
    seen: seen ? seenOf(<SeenRows base={base} athlete={a} seen={seen} older={older} />, base) : null,
    ...(said && STEP[said.id] ? { said: { ...said, id: STEP[said.id] } } : {}),
  };
}
