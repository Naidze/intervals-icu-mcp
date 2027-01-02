// Strength and mobility in the workout library: the sessions (/workouts?s=strength), the exercises
// (/workouts/exercises), one session and one exercise, with the 3D athlete (figure/). And the card a session gets on
// its day and on Today.

import { dayLabel } from "../days.js";
import { SportIcon } from "../workouts/sporticon.js";
import { DATE_RE } from "../../util.js";
import {
  AREAS,
  EXERCISES,
  KIT,
  KITS,
  MUSCLE,
  exerciseById,
  hasKit,
  needsText,
  type Exercise,
  type Kit,
} from "./exercises.js";
import { BUILD_JS } from "./gymbuild.js";
import { MOVES } from "../figure/poses.js";
import {
  GYM,
  GYM_CATS,
  LOOKS,
  SPORT_TEXT,
  doseText,
  gymItems,
  gymMinutes,
  gymOn,
  kindText,
  lacks,
  mobilityHow,
  warmUpOf,
  type Body,
  type GymItem,
  type GymKind,
  type GymSession,
  type Look,
} from "./gym.js";
import { secsText, logName, logText } from "./gymtext.js";
import type { Child } from "../../jsx.js";
import { render } from "../../jsx.js";
import { ActRow, OpenRow, wattsPage } from "../ui/layout.js";
import { lastTimes, usedIn } from "./gymdata.js";
import { canRecord, type Past } from "./gymlog.js";
import { Hero, HeroStats } from "../ui/pageparts.js";
import {
  CATS_JS,
  LEN_JS,
  SWAP_JS,
  NeedOwner,
  Pick,
  SearchBox,
  SportSwitch,
  VIEW_EARLY_JS,
  VIEW_JS,
  ViewToggle,
  fold,
  matches,
  searchJs,
  words,
  ListBack,
  listNoteJs,
} from "../workouts/workoutpages.js";
import type { Plan } from "../../types.js";

interface Ctx {
  base: string;
  url: URL;
  owner: unknown;
}
const kindOf = (url: URL): GymKind => (url.searchParams.get("s") === "mobility" ? "mobility" : "strength");
const dayOf = (url: URL) => (DATE_RE.test(url.searchParams.get("for") || "") ? url.searchParams.get("for")! : "");
const query = (o: Record<string, string | undefined>) => {
  const t = new URLSearchParams(Object.entries(o).filter((x): x is [string, string] => !!x[1])).toString();
  return t ? "?" + t : "";
};

/** An exercise name inside a sentence: "back squat", but "Romanian deadlift". */
const midSentence = (n: string) =>
  n
    .toLowerCase()
    .replace(
      /\b(romanian|bulgarian|nordic|copenhagen|russian|turkish|spanish|pallof)\b/g,
      (w) => w[0].toUpperCase() + w.slice(1),
    );

/** A still picture of an exercise, drawn in the browser (figure/client.js). */
export const Still = ({ id }: { id: string }) => <canvas data-still={id} aria-hidden="true"></canvas>;

export const LENGTHS: [string, string, (m: number) => boolean][] = [
  ["10", "About 10 min", (m) => m <= 15],
  ["30", "About half an hour", (m) => m > 15 && m <= 42],
  ["60", "About an hour", (m) => m > 42],
];

// What the rider has at home or in the gym. Sessions swap exercises to fit it.
const KitMenu = ({ base, kit, back }: { base: string; kit: Kit[] | null; back: string }) => (
  <details class="wklen kitmenu">
    <summary>Equipment</summary>
    <form method="post" action={`${base}/workouts/kit`}>
      <input type="hidden" name="back" value={back} />
      <p class="note">Sessions only use what you have.</p>
      {KITS.map((k) => (
        <label>
          <input type="checkbox" name="kit" value={k} checked={!!kit?.includes(k)} />
          {KIT[k]}
        </label>
      ))}
      <div class="actrow">
        <span>
          <small>{kit ? "Saved for every session." : "Nothing ticked: no equipment."}</small>
        </span>
        <button class="ghost small" type="submit">
          Save
        </button>
      </div>
    </form>
  </details>
);
// Sessions | Exercises
const Tabs = ({
  base,
  kind,
  on,
  own,
  forDay,
  children,
}: {
  base: string;
  kind: GymKind;
  on: "sessions" | "exercises";
  own: GymSession[];
  forDay: string;
  children: Child;
}) => {
  const s = kind,
    n = {
      sessions: [...own, ...GYM].filter((x) => x.kind === kind).length,
      exercises: EXERCISES.filter((x) => x.mob === (kind === "mobility")).length,
    };
  return (
    <div class="gymtabs">
      <nav aria-label="Show">
        <a href={`${base}/workouts${query({ s, for: forDay })}`} aria-current={on === "sessions" ? "page" : undefined}>
          Sessions <small>{n.sessions}</small>
        </a>
        <a
          href={`${base}/workouts/exercises${query({ s, for: forDay })}`}
          aria-current={on === "exercises" ? "page" : undefined}
        >
          {kind === "mobility" ? "Moves" : "Exercises"} <small>{n.exercises}</small>
        </a>
      </nav>
      {children}
    </div>
  );
};
// The part both lists share: title, tabs, search row, chips, count.
function listPage(
  ctx: Ctx,
  o: {
    kind: GymKind;
    tab: "sessions" | "exercises";
    path: string;
    unit: string;
    note: string;
    blurb?: string;
    kit: Kit[] | null;
    own: GymSession[];
    menus?: Child;
    cats: Child;
    shown: number;
    search: string;
    keep: Record<string, string>;
    cards: Child;
  },
) {
  const { base, owner, url } = ctx,
    forDay = dayOf(url);
  return wattsPage(
    base,
    "Workouts",
    <>
      {owner ? null : <NeedOwner base={base} />}
      <div class="wkhead">
        <h1>Workouts</h1>
        <SportSwitch base={base} on={o.kind} forDay={forDay} />
      </div>
      <Tabs base={base} kind={o.kind} on={o.tab} own={o.own} forDay={forDay}>
        <KitMenu base={base} kit={o.kit} back={url.pathname.slice(base.length) + url.search} />
      </Tabs>
      {forDay ? <div class="flash">Pick a session for {dayLabel(forDay)}.</div> : null}
      <div class="wkfind">
        <SearchBox
          action={base + o.path}
          placeholder={`Search ${o.unit}s`}
          value={o.search}
          keep={{ s: o.kind, for: forDay, ...o.keep }}
        />
        {o.menus}
      </div>
      <nav class="wkcats" id="wkcats" aria-label="Type">
        {o.cats}
      </nav>
      <script dangerouslySetInnerHTML={{ __html: CATS_JS }} />
      {o.blurb ? <p class="note wkblurb">{o.blurb}</p> : null}
      <div class="wkbar">
        <p class="note">
          <span id="wkn">
            {o.shown} {o.unit}
            {o.shown === 1 ? "" : "s"}
          </span>{" "}
          · {o.note}
        </p>
        <ViewToggle />
      </div>
      {/* data-still: the page loads the 3D athlete for a list without pictures too, the next type picked may have them. */}
      <div class="wkgrid gymgrid" id="wkgrid" data-view="list" data-still="">
        <script dangerouslySetInnerHTML={{ __html: VIEW_EARLY_JS }} />
        {o.cards}
        <p class="note" id="wke" hidden={o.shown > 0}>
          Nothing matches. Try another filter.
        </p>
      </div>
      <script
        dangerouslySetInnerHTML={{
          __html:
            searchJs(o.unit) + SWAP_JS + VIEW_JS + LEN_JS + listNoteJs(base, `${o.kind}-${o.tab}`, `All ${o.unit}s`),
        }}
      />
    </>,
    { active: "/workouts" },
  );
}

/** "For cycling", or whose own session it is. */
export const tag = (s: GymSession) => (s.physio ? "Yours · physio" : s.own ? "Yours" : SPORT_TEXT[s.sport]);
/** A kind's sessions, your own first, as this rider would do them, with what a search looks through. */
export const sessionList = (kind: GymKind, kit: Kit[] | null, own: GymSession[]) =>
  [...own, ...GYM]
    .filter((s) => s.kind === kind)
    .map((s) => {
      const items = gymItems(s, kit || []);
      return {
        s,
        items,
        min: gymMinutes(s, items),
        hay: fold(
          [
            s.n,
            s.about,
            s.needs ? s.needs.map((k) => KIT[k]).join(" ") + (s.cat === "roll" ? " rolling" : "") : "",
            s.own ? "yours own" : GYM_CATS[kind].find((c) => c[0] === s.cat)![1],
            tag(s),
            ...items.map((i) => i.x.n),
          ].join(" "),
        ),
      };
    });
/** What fits the rider's equipment, beside the count. */
export const fitText = (cat: string | undefined, kit: Kit[] | null) =>
  cat === "roll"
    ? "with a foam roller"
    : cat === "ball"
      ? "with a gym ball or a medicine ball"
      : kit?.length
        ? "fit your equipment"
        : "no equipment needed";
export const shortLength = (name: string) =>
  name.replace("About ", "").replace("half an hour", "30 min").replace("an hour", "1 hour");
const CARD =
  "wk no-underline bg-card border border-solid border-line rounded-[14px] transition-[border-color] duration-150 hover:border-accent";

export function gymLibraryPage(ctx: Ctx, kit: Kit[] | null, own: GymSession[]) {
  const { base, url } = ctx,
    kind = kindOf(url),
    forDay = dayOf(url),
    get = (k: string) => url.searchParams.get(k) || "";
  const cats = GYM_CATS[kind],
    cat = cats.find((c) => c[0] === get("c")),
    sport = !cat && ["ride", "run"].includes(get("c")) ? get("c") : "",
    len = LENGTHS.find((l) => l[0] === get("d"));
  const search = get("q").trim().slice(0, 60),
    ws = words(search);
  const yours = get("c") === "own";
  const list = sessionList(kind, kit, own).filter(
    ({ s, min }) =>
      (!yours || !!s.own) &&
      (!cat || s.cat === cat[0]) &&
      (!sport || s.sport === sport || s.sport === "both") &&
      (!len || len[2](min)),
  );
  const href = (c: string, d = len?.[0] || "") => `${base}/workouts${query({ s: kind, c, d, for: forDay, q: search })}`,
    c = yours ? "own" : cat?.[0] || sport;
  return listPage(ctx, {
    kind,
    kit,
    own,
    tab: "sessions",
    path: "/workouts",
    unit: "session",
    search,
    blurb: cat?.[2],
    note: fitText(cat?.[0], kit),
    shown: list.filter((x) => matches(x.hay, ws)).length,
    keep: { c, d: len?.[0] || "" },
    menus: (
      <details class="wklen">
        <summary class={len ? "on" : ""}>{len ? shortLength(len[1]) : "Length"}</summary>
        <nav aria-label="Length">
          <Pick href={href(c, "-").replace(/d=-&?/, "").replace(/[?&]$/, "")} on={!len}>
            Any length
          </Pick>
          {LENGTHS.map((l) => (
            <Pick href={href(c, l[0])} on={len === l}>
              {l[1]}
            </Pick>
          ))}
        </nav>
      </details>
    ),
    cats: (
      <>
        <Pick href={href("")} on={!c}>
          All
        </Pick>
        <Pick href={href("own")} on={yours}>
          Yours
        </Pick>
        <Pick href={href("ride")} on={sport === "ride"}>
          For cycling
        </Pick>
        <Pick href={href("run")} on={sport === "run"}>
          For running
        </Pick>
        {cats.map((x) => (
          <Pick href={href(x[0])} on={cat === x}>
            {x[1]}
          </Pick>
        ))}
      </>
    ),
    cards: (
      <>
        {!cat && !sport && !len ? (
          <a class={`${CARD} newcard`} href={`${base}/workouts/build${query({ s: kind })}`}>
            <i aria-hidden="true">+</i>
            <span>
              <b>Build your own</b>
              <small>
                {kind === "mobility"
                  ? "Stretches, rolling, or what your physio gave you"
                  : "Your exercises, sets and rests"}
              </small>
            </span>
          </a>
        ) : null}
        {list.map(({ s, items, min, hay }) => (
          <a
            data-q={hay}
            hidden={!matches(hay, ws)}
            class={CARD}
            href={`${base}/workouts/session/${s.id}${query({ for: forDay })}`}
          >
            <h3>{s.n}</h3>
            <div class="wkmeta">
              {min} min
              <span class="wkcount">
                {" "}
                · {items.length} exercise{items.length === 1 ? "" : "s"}
              </span>
              <span class="wklvl"> · {tag(s).toLowerCase()}</span>
              {lacks(s, kit) ? (
                <span class="needs">
                  <span class="sep"> · </span>needs {lacks(s, kit)}
                </span>
              ) : null}
            </div>
            <div class="stills">
              {items
                .filter((i) => i.x.id)
                .slice(0, 4)
                .map((i) => (
                  <Still id={i.x.id} />
                ))}
            </div>
          </a>
        ))}
      </>
    ),
  });
}

export function exercisesPage(ctx: Ctx, kit: Kit[] | null, own: GymSession[]) {
  const { base, url } = ctx,
    kind = kindOf(url),
    forDay = dayOf(url),
    get = (k: string) => url.searchParams.get(k) || "";
  const areas = AREAS[kind],
    area = areas.find((a) => a[0] === get("c")),
    search = get("q").trim().slice(0, 60),
    ws = words(search);
  const list = EXERCISES.filter((x) => x.mob === (kind === "mobility") && (!area || x.area === area[0])).map((x) => ({
    x,
    hay: fold(
      [
        x.n,
        ...x.aka,
        areas.find((a) => a[0] === x.area)![1],
        needsText(x),
        ...MOVES[x.id].m.map((m) => MUSCLE[m]),
      ].join(" "),
    ),
  }));
  const href = (c: string) => `${base}/workouts/exercises${query({ s: kind, c, for: forDay, q: search })}`;
  return listPage(ctx, {
    kind,
    kit,
    own,
    tab: "exercises",
    path: "/workouts/exercises",
    unit: kind === "mobility" ? "move" : "exercise",
    search,
    note: "working muscles in red",
    shown: list.filter((x) => matches(x.hay, ws)).length,
    keep: { c: area?.[0] || "" },
    cats: (
      <>
        <Pick href={href("")} on={!area}>
          All
        </Pick>
        {areas.map((a) => (
          <Pick href={href(a[0])} on={area === a}>
            {a[1]}
          </Pick>
        ))}
      </>
    ),
    cards: list.map(({ x, hay }) => (
      <a
        data-q={hay}
        hidden={!matches(hay, ws)}
        class={`${CARD} excard`}
        href={`${base}/workouts/exercise/${x.id}${query({ for: forDay })}`}
      >
        <Still id={x.id} />
        <h3>{x.n}</h3>
        <div class="wkmeta">
          {MOVES[x.id].m.map((m) => MUSCLE[m]).join(", ")}
          {x.kit.length && !hasKit(x, kit || []) ? (
            <span class="needs"> · needs {needsText(x).toLowerCase()}</span>
          ) : null}
        </div>
      </a>
    )),
  });
}

// ---------- the athlete ----------
const BODIES: [Body, string][] = [
  ["man", "Man"],
  ["woman", "Woman"],
];
const BodyPick = ({ on }: { on?: Body | null }) => (
  <div class="bodypick">
    {BODIES.map(([id, name]) => (
      <button
        type="submit"
        name="body"
        value={id}
        aria-pressed={on === undefined ? undefined : on === id ? "true" : "false"}
      >
        <canvas data-still="goblet" data-body={id} aria-hidden="true"></canvas>
        {name}
      </button>
    ))}
  </div>
);
// In the picture of the last look it's a figure of light on a dark panel, so its box is dark too (gym.css).
const LookPick = ({ on, body }: { on?: Look; body: Body }) => (
  <div class="bodypick looks">
    {LOOKS.map(([id, name]) => (
      <button
        type="submit"
        name="look"
        value={id}
        aria-pressed={on === undefined ? undefined : on === id ? "true" : "false"}
      >
        <canvas data-still="goblet" data-body={body} data-in={id} aria-hidden="true"></canvas>
        {name}
      </button>
    ))}
  </div>
);
/** What the router writes on pages with the athlete: the rider's choices, and the question when they never chose man or
 * woman (`ask`: not in Settings, which has it on the page). WN_LOOK is empty until a look is chosen. */
export const figureHtml = (base: string, body: Body | null, look: Look | null, ask = true) =>
  render(
    <>
      <script
        dangerouslySetInnerHTML={{
          __html: `${body ? `window.WN_BODY="${body}";` : ""}window.WN_LOOK="${look || ""}";window.WN_FIGURE=${JSON.stringify(`${base}/settings/figure`)}`,
        }}
      />
      {body || !ask ? null : (
        <dialog id="bodyask" data-save={`${base}/settings/figure`} aria-labelledby="bodyask-h">
          <div>
            <h2 id="bodyask-h" tabindex={-1} autofocus>
              Who should show the exercises?
            </h2>
            <BodyPick />
          </div>
          {look ? null : (
            <div hidden>
              <h2 tabindex={-1}>Which look?</h2>
              <LookPick body="man" />
            </div>
          )}
          <p class="note">You can change it in Settings.</p>
        </dialog>
      )}
    </>,
  );
export const LOOK_NOTE = "For the moving athlete, on all your devices. The small pictures in lists are always dressed.";
/** Settings, 3D athlete: a tap saves. */
export const FigureCard = ({
  base,
  body,
  look,
  saved,
}: {
  base: string;
  body: Body | null;
  look: Look | null;
  saved: boolean;
}) => (
  <form method="post" action={`${base}/settings/figure`}>
    <p class={saved ? "note mt-0 text-accent" : "note mt-0"}>
      {saved ? "Saved." : "Shows every exercise and stretch."}
    </p>
    <BodyPick on={body} />
    <h3 class="lookh">Look</h3>
    <LookPick on={look || "athlete"} body={body || "man"} />
    <p class="note">{LOOK_NOTE}</p>
  </form>
);
const Seg = ({ label, children }: { label: string; children: Child }) => (
  <div class="figseg" role="group" aria-label={label}>
    {children}
  </div>
);
const VIEWS: [string, string][] = [
  ["Side", "0,.1"],
  ["3/4", ".62,.2"],
  ["Front", "1.5708,.1"],
  ["Back", "-1.5708,.1"],
  ["Top", "0,1.35"],
];
const LookSeg = () => (
  <Seg label="Look">
    {LOOKS.map(([id, name]) => (
      <button type="button" data-look={id} aria-pressed={id === "athlete" ? "true" : "false"}>
        {name}
      </button>
    ))}
  </Seg>
);
/** The moving 3D athlete, with the buttons for its look. `ids`: one exercise, or several that take turns. `full`: buttons for the side and the speed too. */
export const Stage = ({ ids, label, full = false }: { ids: string[]; label: string; full?: boolean }) => (
  <div class="stage" data-stage={JSON.stringify(ids)} data-names={JSON.stringify(ids.map((id) => exerciseById(id)!.n))}>
    <canvas
      tabindex={0}
      role="img"
      aria-label={`${label}, shown in 3D. Drag or use the arrow keys to turn it.`}
    ></canvas>
    <p class="stage-off note">This browser can't show the 3D athlete.</p>
    <p class="stage-hint">
      <span data-hint="">Drag to turn</span>
      {ids.length > 1 ? <b data-name="">{exerciseById(ids[0])!.n}</b> : null}
    </p>
    <div class="stage-set">
      {full ? (
        <>
          <Seg label="View">
            {VIEWS.map(([n, v]) => (
              <button type="button" data-view={v}>
                {n}
              </button>
            ))}
          </Seg>
          <Seg label="Speed">
            <button type="button" data-speed="1" aria-pressed="true">
              Normal
            </button>
            <button type="button" data-speed=".35" aria-pressed="false">
              Slow
            </button>
            <button type="button" data-speed="0" aria-pressed="false">
              Pause
            </button>
          </Seg>
        </>
      ) : null}
      <LookSeg />
    </div>
  </div>
);

/** What stands under an exercise's name in a session. */
export const itemText = (i: GymItem, own: boolean, kit: Kit[] | null) =>
  `${doseText(i)}${i.rest >= 30 ? ` · rest ${secsText(i.rest)}` : ""}${i.instead ? ` · instead of ${midSentence(i.instead.n)}` : ""}${own && !hasKit(i.x, kit || []) ? ` · needs ${needsText(i.x).toLowerCase()}` : ""}`;
/** How to go about a session, over its exercises. */
export const howText = (s: GymSession, items: GymItem[]) => {
  const warm = warmUpOf(s);
  return s.kind === "strength"
    ? `${warm ? `Warm up for ${warm} minutes first: an easy spin, a jog or a brisk walk. ` : ""}Stop each set when you could still do two more with good form.`
    : s.physio
      ? "Do them the way your physio showed you. If something hurts more than they said it would, stop and ask them."
      : mobilityHow(items);
};
export const kitLine = (s: GymSession, items: GymItem[], kit: Kit[] | null) =>
  `${kit?.length ? kit.map((k) => KIT[k]).join(", ") : "None set"}${items.some((i) => i.instead) ? ". Some exercises are swapped to fit it." : ""}${lacks(s, kit) ? `. You need a ${lacks(s, kit)} for this one.` : ""}`;
export const usesText = (plan: Plan | null, strength: boolean) =>
  !plan
    ? "Goes to your Intervals.icu calendar."
    : strength
      ? "Makes it a strength day: a ride or run planned there comes off, and the next day stays easy."
      : "Your rides and runs stay as they are.";
/** The days ahead that have the session. */
export const daysWith = (plan: Plan | null, id: string, today: string) =>
  plan
    ? Object.keys(plan.gym || {})
        .filter((d) => d >= today && gymOn(plan, d).some((x) => x.s.id === id))
        .sort()
    : [];

/** The exercises of a session as rows: picture, name, sets and reps. */
const ExRows = ({ base, items, from, kit }: { base: string; items: GymItem[]; from: string; kit: Kit[] | null }) => (
  <div class="exrows">
    {items.map((i) => {
      const El = i.x.id ? "a" : "div";
      return (
        <El class="exrow" href={i.x.id ? `${base}/workouts/exercise/${i.x.id}${query({ from })}` : undefined}>
          {i.x.id ? (
            <Still id={i.x.id} />
          ) : (
            <i class="nostill" aria-hidden="true">
              {i.x.n[0].toUpperCase()}
            </i>
          )}
          <span>
            <b>{i.x.n}</b>
            <small>{itemText(i, from.startsWith("my-"), kit)}</small>
            {i.note ? <small class="exnote">{i.note}</small> : null}
          </span>
          {i.x.id ? <em aria-hidden="true">›</em> : null}
        </El>
      );
    })}
  </div>
);

export function sessionPage(
  { base, url, owner }: Ctx,
  s: GymSession,
  kit: Kit[] | null,
  today: string,
  plan: Plan | null,
  msg = "",
  mine = false,
) {
  const items = gymItems(s, kit || []),
    min = gymMinutes(s, items),
    strength = s.kind === "strength",
    cat = GYM_CATS[s.kind].find((c) => c[0] === s.cat) || ["own", "Yours"];
  const sent = url.searchParams.get("sent") || "";
  const ids = [...new Set(items.map((i) => i.x.id).filter(Boolean))];
  const forDay = dayOf(url) >= today ? dayOf(url) : today;
  const on = daysWith(plan, s.id, today);
  return wattsPage(
    base,
    s.n,
    <div class="tday">
      <ListBack
        base={base}
        list={`${s.kind}-sessions`}
        href={`${base}/workouts${query({ s: s.kind, c: s.cat })}`}
        name={cat[1]}
      />
      {msg ? (
        <div class="flash err">{msg}</div>
      ) : DATE_RE.test(sent) ? (
        <div class="flash ok">
          Added to your Intervals.icu calendar on {dayLabel(sent)}.{" "}
          <a href={`${base}/calendar?m=${sent.slice(0, 7)}`}>Open calendar</a>
        </div>
      ) : url.searchParams.get("saved") ? (
        <div class="flash ok">
          Saved.
          {url.searchParams.get("late")
            ? " Intervals.icu couldn't be reached, so your calendar still has the old one: use Sync now on the Plan page."
            : ""}
        </div>
      ) : null}
      <Hero
        eyebrow={
          <>
            <SportIcon s={s.kind} quiet />
            {`${kindText(s)} · ${s.own ? "Yours" : SPORT_TEXT[s.sport]}`}
          </>
        }
        title={s.n}
      >
        {s.about ? <p class="lead">{s.about}</p> : null}
      </Hero>
      {ids.length ? <Stage ids={ids} label={s.n} /> : null}
      <HeroStats
        items={[
          [`${min} min`, "Duration"],
          [items.length, "Exercises"],
          [items.reduce((t, i) => t + i.sets, 0), "Sets"],
          strength ? null : ["No load", "On your week"],
        ]}
      />
      {items.length ? (
        <ActRow
          title="Follow along"
          sub="Set by set, with timers for holds and rests."
          button="Start"
          label={`Start ${s.n}`}
          href={`${base}/workouts/session/${s.id}/go`}
        />
      ) : null}
      {on.length ? (
        <p class="note">
          On your plan:{" "}
          {on.map((d, i) => (
            <>
              {i ? ", " : ""}
              <a href={`${base}/day/${d}`}>{dayLabel(d)}</a>
            </>
          ))}
          .
        </p>
      ) : null}
      <h2>Exercises</h2>
      <p class="note gymhow">{howText(s, items)}</p>
      <ExRows base={base} items={items} from={s.id} kit={kit} />
      {s.own ? null : (
        <div class="actrow">
          <span>
            <b>Your equipment</b>
            <small>{kitLine(s, items, kit)}</small>
          </span>
          <KitMenu
            base={base}
            kit={kit}
            back={url.pathname.slice(base.length) + (dayOf(url) ? query({ for: dayOf(url) }) : "")}
          />
        </div>
      )}
      {s.own ? null : (
        <ActRow
          title="Make it your own"
          sub="Copy it and change anything."
          button="Copy"
          label="Copy this session"
          href={`${base}/workouts/build/${s.id}`}
        />
      )}
      {mine ? (
        <>
          <ActRow
            title="Change this session"
            sub="Days you already put it on follow."
            button="Edit"
            label="Edit this session"
            href={`${base}/workouts/build/${s.id}`}
          />
          <OpenRow title="Delete this session" sub="Days you already put it on keep it." button="Delete">
            <form
              method="post"
              action={`${base}/workouts/session/${s.id}/delete`}
              onsubmit="return confirm('Delete this session from your list?')"
            >
              <p class="note mt-0">It goes from your list for good.</p>
              <button class="danger" type="submit">
                Delete it
              </button>
            </form>
          </OpenRow>
        </>
      ) : null}
      {plan || owner ? (
        <form method="post" action={`${base}/workouts/session/${s.id}/put`}>
          <h2>Use this session</h2>
          <div class="actrow">
            <label for="d">Day</label>
            <input id="d" type="date" name="date" value={forDay} min={today} required />
          </div>
          <div class="actrow">
            <span>
              <b>{plan ? "Put on my plan" : "Add to calendar"}</b>
              <small>{usesText(plan, strength)}</small>
            </span>
            <button class="ghost small" type="submit">
              {plan ? "Use" : "Send"}
            </button>
          </div>
        </form>
      ) : null}
      {owner ? null : <NeedOwner base={base} />}
      <script dangerouslySetInnerHTML={{ __html: LEN_JS }} />
    </div>,
    { active: "/workouts", status: msg ? 502 : 200 },
  );
}

export function exercisePage({ base, url }: Ctx, x: Exercise, past: Past[] = []) {
  const m = MOVES[x.id],
    kind: GymKind = x.mob ? "mobility" : "strength",
    from = GYM.find((s) => s.id === url.searchParams.get("from")),
    area = AREAS[kind].find((a) => a[0] === x.area)!;
  const like = EXERCISES.filter(
      (o) => o !== x && o.mob === x.mob && o.area === x.area && MOVES[o.id].m[0] === m.m[0],
    ).slice(0, 4),
    used = usedIn(x);
  return wattsPage(
    base,
    x.n,
    <div class="tday">
      {from ? (
        <a class="back" href={`${base}/workouts/session/${from.id}`}>
          ← {from.n}
        </a>
      ) : (
        <ListBack
          base={base}
          list={`${kind}-exercises`}
          href={`${base}/workouts/exercises${query({ s: kind, c: x.area })}`}
          name={area[1]}
        />
      )}
      <Hero eyebrow={`${needsText(x)}${x.side ? " · each side" : ""}`} title={x.n}>
        <p class="lead">{x.why}</p>
      </Hero>
      <div class="expage">
        <Stage ids={[x.id]} label={x.n} full />
        <div>
          <dl class="muscles">
            <div>
              <dt>{x.mob ? "Feel it in" : "Main"}</dt>
              <dd>{m.m.map((k) => MUSCLE[k]).join(", ")}</dd>
            </div>
            {m.s.length ? (
              <div>
                <dt>{x.mob ? "Also" : "Helping"}</dt>
                <dd>{m.s.map((k) => MUSCLE[k]).join(", ")}</dd>
              </div>
            ) : null}
          </dl>
          <h2>How to do it</h2>
          <ol class="cues">
            {x.cue.map((c) => (
              <li>{c}</li>
            ))}
          </ol>
        </div>
      </div>
      {past.length ? (
        <>
          <h2>Your last times</h2>
          <dl class="gymsets">
            {lastTimes(x, past).map((p) => (
              <div>
                <dt>{p.day}</dt>
                <dd>{p.text}</dd>
              </div>
            ))}
          </dl>
        </>
      ) : null}
      {used.length ? (
        <>
          <h2>In these sessions</h2>
          {used.map((s) => (
            <a class="actrow golink" href={`${base}/workouts/session/${s.id}`}>
              <span>
                <b>{s.n}</b>
                <small>{SPORT_TEXT[s.sport]}</small>
              </span>
              <em aria-hidden="true">›</em>
            </a>
          ))}
        </>
      ) : null}
      {like.length ? (
        <>
          <h2>Similar</h2>
          <div class="wkgrid gymgrid similar" data-view="grid">
            {like.map((o) => (
              <a class={`${CARD} excard`} href={`${base}/workouts/exercise/${o.id}`}>
                <Still id={o.id} />
                <h3>{o.n}</h3>
                <div class="wkmeta">{needsText(o)}</div>
              </a>
            ))}
          </div>
        </>
      ) : null}
    </div>,
    { active: "/workouts" },
  );
}

/** A day's strength and mobility sessions from the library, each opening its page. */
export const GymRows = ({
  base,
  plan,
  date,
  today,
  failed,
}: {
  base: string;
  plan: Plan;
  date: string;
  today: string;
  failed?: boolean;
}) => {
  const list = gymOn(plan, date);
  if (!list.length) return null;
  return (
    <div class="gymday">
      {list.map(({ s, e }) => (
        <div class="gymcard">
          <a href={`${base}/workouts/session/${s.id}`}>
            <span class="gymcard-h">
              <span>
                <b>
                  <SportIcon s={s.kind} />
                  {s.n}
                </b>
                <small>
                  {e.done ? (
                    <>
                      <i class="mk ok">✓</i>{" "}
                      {e.done.sets === e.done.of ? "Done" : `${e.done.sets} of ${e.done.of} sets`} · {e.done.min} min
                      {e.done.rpe ? ` · effort ${e.done.rpe}/10` : ""}
                    </>
                  ) : (
                    <>
                      {kindText(s)} · {e.min} min
                    </>
                  )}
                </small>
              </span>
              <em aria-hidden="true">›</em>
            </span>
            <span class="stills">
              {e.x.slice(0, 4).map((id) => (
                <Still id={id} />
              ))}
            </span>
          </a>
          {e.done?.log?.length ? (
            <details class="stepsx">
              <summary>
                <span>What you did</span>
                <em>
                  {e.done.log.length} exercise{e.done.log.length === 1 ? "" : "s"}
                </em>
              </summary>
              <dl class="gymsets">
                {e.done.log.map((l) => (
                  <div>
                    <dt>{logName(l)}</dt>
                    <dd>{logText(l)}</dd>
                  </div>
                ))}
              </dl>
              {e.done.sent && !e.done.kept ? <p class="note">These sets are on Intervals.icu too.</p> : null}
            </details>
          ) : null}
          {canRecord(plan, date, s, e, today) ? (
            <form class="cardfoot" method="post" action={`${base}/workouts/session/${s.id}/record`}>
              <input type="hidden" name="date" value={date} />
              <span>
                {failed
                  ? "Intervals.icu didn't take it. Try again in a while."
                  : "Didn't record it on a watch? Add it to Intervals.icu"}
              </span>
              <button class="ghost small" type="submit" aria-label={`Add ${s.n} to Intervals.icu`}>
                Add
              </button>
            </form>
          ) : null}
          {date === today && !e.done ? (
            <div class="cardfoot">
              <span>Follow it set by set</span>
              <a class="btn ghost small" href={`${base}/workouts/session/${s.id}/go`} aria-label={`Start ${s.n}`}>
                Start
              </a>
            </div>
          ) : null}
        </div>
      ))}
    </div>
  );
};

/** A session offered on Today beside the day's training: nothing is planned until the rider starts it. */
/** `hide`: with a ✕ that puts it away for the day (POST /tip). */
export const GymTip = ({
  base,
  title,
  tip: { s, why },
  kit,
  hide,
}: {
  base: string;
  title: string;
  tip: { s: GymSession; why: string };
  kit: Kit[] | null;
  hide?: boolean;
}) => {
  const items = gymItems(s, kit || []);
  return (
    <section class="rsec gymtip" id={hide ? "tip" : undefined}>
      {hide ? (
        <form class="tiphead" method="post" action={`${base}/tip`}>
          <p class="eyebrow">{title}</p>
          <button type="submit" aria-label={`Hide ${s.n} for today`} title="Hide for today">
            <span aria-hidden="true">✕</span>
          </button>
        </form>
      ) : title ? (
        <p class="eyebrow">{title}</p>
      ) : null}
      <div class="gymcard">
        <a href={`${base}/workouts/session/${s.id}`}>
          <span class="gymcard-h">
            <span>
              <b>
                <SportIcon s={s.kind} />
                {s.n}
              </b>
              <small>
                {kindText(s)} · {gymMinutes(s, items)} min
              </small>
            </span>
            <em aria-hidden="true">›</em>
          </span>
          <span class="stills">
            {items.slice(0, 4).map((i) => (
              <Still id={i.x.id} />
            ))}
          </span>
        </a>
        <div class="cardfoot">
          <span>{why}</span>
          <a class="btn ghost small" href={`${base}/workouts/session/${s.id}/go`} aria-label={`Start ${s.n}`}>
            Start
          </a>
        </div>
      </div>
    </section>
  );
};

/** Nothing to see: where the page stays after the ✕, instead of jumping to the top. */
export const TipGone = () => <div id="tip"></div>;

// ---------- the builder ----------
/** `from`: the library session it was copied from. The list, the steppers and the picker are gymbuild.ts. */
export function buildPage({ base, url }: Ctx, s: GymSession, kit: Kit[] | null, from: GymSession | null, msg = "") {
  const kind = s.physio ? "physio" : s.kind,
    back = from || (s.id ? s : null);
  const def = { id: s.id, kind, n: s.n, about: s.about, own: s.own || [] };
  // What the script needs of each exercise: name, each side, held, seconds a rep, needs equipment.
  const ex = Object.fromEntries(EXERCISES.map((x) => [x.id, [x.n, +x.side, +x.hold, x.rep, x.kit.length, +x.mob]]));
  const json = JSON.stringify({ def, ex }).replace(/</g, "\\u003c");
  return wattsPage(
    base,
    s.id ? "Edit session" : "New session",
    <div class="tday build">
      <a class="back" href={back ? `${base}/workouts/session/${back.id}` : `${base}/workouts${query({ s: s.kind })}`}>
        ← {back ? back.n : s.kind === "mobility" ? "Mobility" : "Strength"}
      </a>
      <Hero
        eyebrow={from ? `Copied from ${from.n}` : s.id ? kindText(s) : "Your own"}
        title={s.id ? "Edit session" : "New session"}
      />
      <div class="flash err" id="b-err" role="alert" hidden={!msg}>
        {msg}
      </div>
      <form method="post" action={`${base}/workouts/build`} id="b-form">
        <input type="hidden" name="def" id="b-def" />
        {s.id ? null : (
          <div class="figseg b-kind" role="radiogroup" aria-label="Kind">
            {[
              ["strength", "Strength"],
              ["mobility", "Mobility"],
              ["physio", "Physio"],
            ].map(([id, n]) => (
              <button
                type="button"
                role="radio"
                data-kind={id}
                aria-checked={id === kind ? "true" : "false"}
                aria-pressed={id === kind ? "true" : "false"}
              >
                {n}
              </button>
            ))}
          </div>
        )}
        <p class="note" id="b-physio" hidden={kind !== "physio"}>
          Type the exercises the way your physio wrote them. The AI coach never changes them.
        </p>
        <label for="b-n">Name</label>
        <input id="b-n" type="text" maxlength={60} autocomplete="off" value={s.n} placeholder="Leg day" />
        <label for="b-about">
          What it's for <span class="muted">(optional)</span>
        </label>
        <input id="b-about" type="text" maxlength={200} autocomplete="off" value={s.about} />
        <div class="b-head">
          <h2>Exercises</h2>
          <span id="b-sum" class="muted" aria-live="polite"></span>
        </div>
        <div id="b-list"></div>
        <ActRowButton id="b-add" title="From the library" sub="All with the 3D athlete." button="Add" />
        <ActRowButton id="b-type" title="Type your own" sub="Anything the library doesn't have." button="Type" />
        <div class="actrow">
          <span>
            <b>{s.id ? "Save the changes" : "Save the session"}</b>
            <small>{s.id ? "Days you already put it on follow." : "Then put it on any day."}</small>
          </span>
          <button class="ghost small" type="submit">
            Save
          </button>
        </div>
      </form>
      <dialog id="b-pick" aria-label="Add exercises">
        <div class="b-top">
          <input type="search" id="b-q" placeholder="Search" aria-label="Search exercises" autocomplete="off" />
          <button class="ghost small" type="button" id="b-done">
            Done
          </button>
        </div>
        <div class="b-rows">
          {(s.kind === "mobility" ? [true, false] : [false, true]).map((mob) => (
            <section>
              <h3>{mob ? "Stretches, mobility and rolling" : "Strength"}</h3>
              {EXERCISES.filter((x) => x.mob === mob).map((x) => (
                <button
                  type="button"
                  class="exrow"
                  data-x={x.id}
                  data-q={fold([x.n, ...x.aka, ...MOVES[x.id].m.map((m) => MUSCLE[m])].join(" "))}
                >
                  <Still id={x.id} />
                  <span>
                    <b>{x.n}</b>
                    <small>
                      {MOVES[x.id].m.map((m) => MUSCLE[m]).join(", ")}
                      {hasKit(x, kit || []) ? "" : ` · needs ${needsText(x).toLowerCase()}`}
                    </small>
                  </span>
                  <em>Add</em>
                </button>
              ))}
            </section>
          ))}
          <p class="note" id="b-none" hidden>
            Nothing matches. Close this and type your own.
          </p>
        </div>
      </dialog>
      <script type="application/json" id="b-data" dangerouslySetInnerHTML={{ __html: json }} />
      <script dangerouslySetInnerHTML={{ __html: BUILD_JS }} />
    </div>,
    { active: "/workouts", status: msg ? 400 : 200 },
  );
}
const ActRowButton = ({ id, title, sub, button }: { id: string; title: string; sub: string; button: string }) => (
  <div class="actrow">
    <span>
      <b>{title}</b>
      <small>{sub}</small>
    </span>
    <button class="ghost small" type="button" id={id}>
      {button}
    </button>
  </div>
);
