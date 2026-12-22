// Strength and mobility in the workout library: the sessions (/workouts?s=strength), the exercises
// (/workouts/exercises), one session and one exercise, with the 3D athlete (figure/). And the card a session gets on
// its day and on Today.

import { DATE_RE } from "../util.js";
import { AREAS, EXERCISES, KIT, KITS, MUSCLE, exerciseById, hasKit, needsText, type Exercise, type Kit } from "./exercises.js";
import { MOVES } from "./figure/poses.js";
import { GYM, GYM_CATS, SPORT_TEXT, doseText, gymItems, gymMinutes, gymOn, secsText, warmUpOf, type GymItem, type GymKind, type GymSession } from "./gym.js";
import type { Child } from "./jsx.js";
import { trainPage } from "./layout.js";
import { dayLabel } from "./planpages.js";
import { Hero, HeroStats } from "./todaypage.js";
import { CATS_JS, LEN_JS, NeedOwner, Pick, SearchBox, SportSwitch, VIEW_EARLY_JS, VIEW_JS, ViewToggle, fold, matches, searchJs, words } from "./workoutpages.js";
import type { Plan } from "../types.js";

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
const midSentence = (n: string) => n.toLowerCase().replace(/\b(romanian|bulgarian|nordic|copenhagen|russian|turkish|spanish|pallof)\b/g, (w) => w[0].toUpperCase() + w.slice(1));

/** A still picture of an exercise, drawn in the browser (figure/client.js). */
export const Still = ({ id }: { id: string }) => <canvas data-still={id} aria-hidden="true"></canvas>;

const LENGTHS: [string, string, (m: number) => boolean][] = [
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
        <span><small>{kit ? "Saved for every session." : "Nothing ticked: no equipment."}</small></span>
        <button class="ghost small" type="submit">Save</button>
      </div>
    </form>
  </details>
);
// Sessions | Exercises
const Tabs = ({ base, kind, on, forDay, children }: { base: string; kind: GymKind; on: "sessions" | "exercises"; forDay: string; children: Child }) => {
  const s = kind, n = { sessions: GYM.filter((x) => x.kind === kind).length, exercises: EXERCISES.filter((x) => x.mob === (kind === "mobility")).length };
  return (
    <div class="gymtabs">
    <nav aria-label="Show">
      <a href={`${base}/workouts${query({ s, for: forDay })}`} aria-current={on === "sessions" ? "page" : undefined}>Sessions <small>{n.sessions}</small></a>
      <a href={`${base}/workouts/exercises${query({ s, for: forDay })}`} aria-current={on === "exercises" ? "page" : undefined}>{kind === "mobility" ? "Stretches" : "Exercises"} <small>{n.exercises}</small></a>
    </nav>
    {children}
    </div>
  );
};
// The part both lists share: title, tabs, search row, chips, count.
function listPage(ctx: Ctx, o: { kind: GymKind; tab: "sessions" | "exercises"; path: string; unit: string; note: string; blurb?: string; kit: Kit[] | null; menus?: Child; cats: Child; shown: number; search: string; keep: Record<string, string>; cards: Child }) {
  const { base, owner, url } = ctx, forDay = dayOf(url);
  return trainPage(
    base,
    "Workouts",
    <>
      {owner ? null : <NeedOwner base={base} />}
      <div class="wkhead">
        <h1>Workouts</h1>
        <SportSwitch base={base} on={o.kind} forDay={forDay} />
      </div>
      <Tabs base={base} kind={o.kind} on={o.tab} forDay={forDay}>
        <KitMenu base={base} kit={o.kit} back={url.pathname.slice(base.length) + url.search} />
      </Tabs>
      {forDay ? <div class="flash">Pick a session for {dayLabel(forDay)}.</div> : null}
      <div class="wkfind">
        <SearchBox action={base + o.path} placeholder={`Search ${o.unit}s`} value={o.search} keep={{ s: o.kind, for: forDay, ...o.keep }} />
        {o.menus}
      </div>
      <nav class="wkcats" id="wkcats" aria-label="Type">{o.cats}</nav>
      <script dangerouslySetInnerHTML={{ __html: CATS_JS }} />
      {o.blurb ? <p class="note wkblurb">{o.blurb}</p> : null}
      <div class="wkbar">
        <p class="note"><span id="wkn">{o.shown} {o.unit}{o.shown === 1 ? "" : "s"}</span> · {o.note}</p>
        <ViewToggle />
      </div>
      <div class="wkgrid gymgrid" id="wkgrid" data-view="list">
        <script dangerouslySetInnerHTML={{ __html: VIEW_EARLY_JS }} />
        {o.cards}
        <p class="note" id="wke" hidden={o.shown > 0}>Nothing matches. Try another filter.</p>
      </div>
      <script dangerouslySetInnerHTML={{ __html: searchJs(o.unit) + VIEW_JS + LEN_JS }} />
    </>,
    { active: "/workouts" }
  );
}

const CARD = "wk no-underline bg-card border border-solid border-line rounded-[14px] transition-[border-color] duration-150 hover:border-accent";

export function gymLibraryPage(ctx: Ctx, kit: Kit[] | null) {
  const { base, url } = ctx, kind = kindOf(url), forDay = dayOf(url), get = (k: string) => url.searchParams.get(k) || "";
  const cats = GYM_CATS[kind], cat = cats.find((c) => c[0] === get("c")), sport = !cat && ["ride", "run"].includes(get("c")) ? get("c") : "", len = LENGTHS.find((l) => l[0] === get("d"));
  const search = get("q").trim().slice(0, 60), ws = words(search);
  const list = GYM.filter((s) => s.kind === kind && (!cat || s.cat === cat[0]) && (!sport || s.sport === sport || s.sport === "both"))
    .map((s) => {
      const items = gymItems(s, kit || []);
      return { s, items, min: gymMinutes(s, items), hay: fold([s.n, s.about, cats.find((c) => c[0] === s.cat)![1], SPORT_TEXT[s.sport], ...items.map((i) => i.x.n)].join(" ")) };
    })
    .filter((x) => !len || len[2](x.min));
  const href = (c: string, d = len?.[0] || "") => `${base}/workouts${query({ s: kind, c, d, for: forDay, q: search })}`, c = cat?.[0] || sport;
  return listPage(ctx, {
    kind, kit, tab: "sessions", path: "/workouts", unit: "session", search, blurb: cat?.[2],
    note: kit?.length ? "fit your equipment" : "no equipment needed",
    shown: list.filter((x) => matches(x.hay, ws)).length,
    keep: { c, d: len?.[0] || "" },
    menus: (
        <details class="wklen">
          <summary class={len ? "on" : ""}>{len ? len[1].replace("About ", "").replace("half an hour", "30 min").replace("an hour", "1 hour") : "Length"}</summary>
          <nav aria-label="Length">
            <Pick href={href(c, "-").replace(/d=-&?/, "").replace(/[?&]$/, "")} on={!len}>Any length</Pick>
            {LENGTHS.map((l) => <Pick href={href(c, l[0])} on={len === l}>{l[1]}</Pick>)}
          </nav>
        </details>
    ),
    cats: (
      <>
        <Pick href={href("")} on={!c}>All</Pick>
        <Pick href={href("ride")} on={sport === "ride"}>For cycling</Pick>
        <Pick href={href("run")} on={sport === "run"}>For running</Pick>
        {cats.map((x) => <Pick href={href(x[0])} on={cat === x}>{x[1]}</Pick>)}
      </>
    ),
    cards: list.map(({ s, items, min, hay }) => (
      <a data-q={hay} hidden={!matches(hay, ws)} class={CARD} href={`${base}/workouts/session/${s.id}${query({ for: forDay })}`}>
        <h3>{s.n}</h3>
        <div class="wkmeta">{min} min · {items.length} exercises<span class="wklvl"> · {SPORT_TEXT[s.sport].toLowerCase()}</span></div>
        <div class="stills">{items.slice(0, 4).map((i) => <Still id={i.x.id} />)}</div>
      </a>
    )),
  });
}

export function exercisesPage(ctx: Ctx, kit: Kit[] | null) {
  const { base, url } = ctx, kind = kindOf(url), forDay = dayOf(url), get = (k: string) => url.searchParams.get(k) || "";
  const areas = AREAS[kind], area = areas.find((a) => a[0] === get("c")), search = get("q").trim().slice(0, 60), ws = words(search);
  const list = EXERCISES.filter((x) => x.mob === (kind === "mobility") && (!area || x.area === area[0])).map((x) => ({
    x, hay: fold([x.n, ...x.aka, areas.find((a) => a[0] === x.area)![1], needsText(x), ...MOVES[x.id].m.map((m) => MUSCLE[m])].join(" ")),
  }));
  const href = (c: string) => `${base}/workouts/exercises${query({ s: kind, c, for: forDay, q: search })}`;
  return listPage(ctx, {
    kind, kit, tab: "exercises", path: "/workouts/exercises", unit: kind === "mobility" ? "move" : "exercise", search,
    note: "working muscles in red",
    shown: list.filter((x) => matches(x.hay, ws)).length,
    keep: { c: area?.[0] || "" },
    cats: (
      <>
        <Pick href={href("")} on={!area}>All</Pick>
        {areas.map((a) => <Pick href={href(a[0])} on={area === a}>{a[1]}</Pick>)}
      </>
    ),
    cards: list.map(({ x, hay }) => (
      <a data-q={hay} hidden={!matches(hay, ws)} class={`${CARD} excard`} href={`${base}/workouts/exercise/${x.id}`}>
        <Still id={x.id} />
        <h3>{x.n}</h3>
        <div class="wkmeta">{MOVES[x.id].m.map((m) => MUSCLE[m]).join(", ")}{x.kit.length && !hasKit(x, kit || []) ? <span class="needs"> · needs {needsText(x).toLowerCase()}</span> : null}</div>
      </a>
    )),
  });
}

// ---------- the athlete ----------
const Seg = ({ label, children }: { label: string; children: Child }) => <div class="figseg" role="group" aria-label={label}>{children}</div>;
const VIEWS: [string, string][] = [["Side", "0,.1"], ["3/4", ".62,.2"], ["Front", "1.5708,.1"], ["Back", "-1.5708,.1"], ["Top", "0,1.35"]];
/** The moving 3D athlete. `ids`: one exercise, or several that take turns. */
const Stage = ({ ids, label, full = false }: { ids: string[]; label: string; full?: boolean }) => (
  <div class="stage" data-stage={JSON.stringify(ids)} data-names={JSON.stringify(ids.map((id) => exerciseById(id)!.n))}>
    <canvas tabindex={0} role="img" aria-label={`${label}, shown in 3D. Drag or use the arrow keys to turn it.`}></canvas>
    <p class="stage-off note">This browser can't show the 3D athlete.</p>
    <p class="stage-hint"><span data-hint="">Drag to turn</span>{ids.length > 1 ? <b data-name="">{exerciseById(ids[0])!.n}</b> : null}</p>
    {full ? (
      <div class="stage-set">
        <Seg label="View">{VIEWS.map(([n, v]) => <button type="button" data-view={v}>{n}</button>)}</Seg>
        <Seg label="Speed">
          <button type="button" data-speed="1" aria-pressed="true">Normal</button>
          <button type="button" data-speed=".35" aria-pressed="false">Slow</button>
          <button type="button" data-speed="0" aria-pressed="false">Pause</button>
        </Seg>
        <Seg label="Body">
          <button type="button" data-body="man" aria-pressed="true">Man</button>
          <button type="button" data-body="woman" aria-pressed="false">Woman</button>
        </Seg>
        <Seg label="Look">
          <button type="button" data-look="athlete" aria-pressed="true">Athlete</button>
          <button type="button" data-look="muscles" aria-pressed="false">Muscles</button>
        </Seg>
      </div>
    ) : null}
  </div>
);

/** The exercises of a session as rows: picture, name, sets and reps. */
const ExRows = ({ base, items, from }: { base: string; items: GymItem[]; from: string }) => (
  <div class="exrows">
    {items.map((i) => (
      <a class="exrow" href={`${base}/workouts/exercise/${i.x.id}${query({ from })}`}>
        <Still id={i.x.id} />
        <span>
          <b>{i.x.n}</b>
          <small>
            {doseText(i)}
            {i.rest >= 30 ? ` · rest ${secsText(i.rest)}` : ""}
            {i.instead ? ` · instead of ${midSentence(i.instead.n)}` : ""}
          </small>
        </span>
        <em aria-hidden="true">›</em>
      </a>
    ))}
  </div>
);

export function sessionPage({ base, url, owner }: Ctx, s: GymSession, kit: Kit[] | null, today: string, plan: Plan | null, msg = "") {
  const items = gymItems(s, kit || []), min = gymMinutes(s, items), strength = s.kind === "strength", cat = GYM_CATS[s.kind].find((c) => c[0] === s.cat)!, warm = warmUpOf(s);
  const sent = url.searchParams.get("sent") || "", swapped = items.some((i) => i.instead);
  const forDay = dayOf(url) >= today ? dayOf(url) : today;
  const on = plan ? Object.keys(plan.gym || {}).filter((d) => d >= today && gymOn(plan, d).some((x) => x.s.id === s.id)).sort() : [];
  return trainPage(
    base,
    s.n,
    <div class="tday">
      <a class="back" href={`${base}/workouts${query({ s: s.kind, c: s.cat })}`}>← {cat[1]}</a>
      {msg ? <div class="flash err">{msg}</div> : DATE_RE.test(sent) ? <div class="flash ok">Added to your Intervals.icu calendar on {dayLabel(sent)}.</div> : null}
      <Hero eyebrow={`${strength ? "Strength" : "Mobility"} · ${SPORT_TEXT[s.sport]}`} title={s.n}>
        <p class="lead">{s.about}</p>
      </Hero>
      <Stage ids={items.map((i) => i.x.id)} label={s.n} />
      <HeroStats
        items={[
          [`${min} min`, "Duration"],
          [items.length, "Exercises"],
          [items.reduce((t, i) => t + i.sets, 0), "Sets"],
          strength ? null : ["No load", "On your week"],
        ]}
      />
      {on.length ? <p class="note">On your plan: {on.map((d, i) => <>{i ? ", " : ""}<a href={`${base}/day/${d}`}>{dayLabel(d)}</a></>)}.</p> : null}
      <h2>Exercises</h2>
      <p class="note gymhow">
        {strength
          ? `${warm ? `Warm up for ${warm} minutes first: an easy spin, a jog or a brisk walk. ` : ""}Stop each set when you could still do two more with good form.`
          : "Go to a gentle pull, never pain, and keep breathing."}
      </p>
      <ExRows base={base} items={items} from={s.id} />
      <div class="actrow">
        <span>
          <b>Your equipment</b>
          <small>{kit?.length ? kit.map((k) => KIT[k]).join(", ") : "None set"}{swapped ? ". Some exercises are swapped to fit it." : ""}</small>
        </span>
        <KitMenu base={base} kit={kit} back={url.pathname.slice(base.length) + (dayOf(url) ? query({ for: dayOf(url) }) : "")} />
      </div>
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
              <small>
                {!plan ? "Goes to your Intervals.icu calendar." : strength ? "Makes it a strength day: a ride planned there comes off, and the next day stays easy." : "Your rides stay as they are."}
              </small>
            </span>
            <button class="ghost small" type="submit">{plan ? "Use" : "Send"}</button>
          </div>
        </form>
      ) : null}
      {owner ? null : <NeedOwner base={base} />}
      <script dangerouslySetInnerHTML={{ __html: LEN_JS }} />
    </div>,
    { active: "/workouts", status: msg ? 502 : 200 }
  );
}

const usedIn = (x: Exercise) => GYM.filter((s) => s.x.some(([ids]) => ids[0] === x.id || (ids.includes(x.id) && ids.length < 5)));
export function exercisePage({ base, url }: Ctx, x: Exercise) {
  const m = MOVES[x.id], kind: GymKind = x.mob ? "mobility" : "strength", from = GYM.find((s) => s.id === url.searchParams.get("from")), area = AREAS[kind].find((a) => a[0] === x.area)!;
  const like = EXERCISES.filter((o) => o !== x && o.mob === x.mob && o.area === x.area && MOVES[o.id].m[0] === m.m[0]).slice(0, 4), used = usedIn(x).slice(0, 5);
  return trainPage(
    base,
    x.n,
    <div class="tday">
      <a class="back" href={from ? `${base}/workouts/session/${from.id}` : `${base}/workouts/exercises${query({ s: kind, c: x.area })}`}>← {from ? from.n : area[1]}</a>
      <Hero eyebrow={`${needsText(x)}${x.side ? " · each side" : ""}`} title={x.n}>
        <p class="lead">{x.why}</p>
      </Hero>
      <div class="expage">
        <Stage ids={[x.id]} label={x.n} full />
        <div>
          <dl class="muscles">
            <div><dt>{x.mob ? "Feel it in" : "Main"}</dt><dd>{m.m.map((k) => MUSCLE[k]).join(", ")}</dd></div>
            {m.s.length ? <div><dt>{x.mob ? "Also" : "Helping"}</dt><dd>{m.s.map((k) => MUSCLE[k]).join(", ")}</dd></div> : null}
          </dl>
          <h2>How to do it</h2>
          <ol class="cues">{x.cue.map((c) => <li>{c}</li>)}</ol>
        </div>
      </div>
      {used.length ? (
        <>
          <h2>In these sessions</h2>
          {used.map((s) => (
            <a class="actrow golink" href={`${base}/workouts/session/${s.id}`}>
              <span><b>{s.n}</b><small>{SPORT_TEXT[s.sport]}</small></span>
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
    { active: "/workouts" }
  );
}

/** A day's strength and mobility sessions from the library, each opening its page. */
export const GymRows = ({ base, plan, date }: { base: string; plan: Plan; date: string }) => {
  const list = gymOn(plan, date);
  if (!list.length) return null;
  return (
    <div class="gymday">
      {list.map(({ s, e }) => (
        <a class="gymcard" href={`${base}/workouts/session/${s.id}`}>
          <span class="gymcard-h">
            <span><b>{s.n}</b><small>{s.kind === "strength" ? "Strength" : "Mobility"} · {e.min} min</small></span>
            <em aria-hidden="true">›</em>
          </span>
          <span class="stills">{e.x.slice(0, 4).map((id) => <Still id={id} />)}</span>
        </a>
      ))}
    </div>
  );
};
