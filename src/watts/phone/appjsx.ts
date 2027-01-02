// The website's components for the phone app: reads what a component draws (hono/jsx) and gives its words, links and
// buttons as data (AppCard and Setting in apptypes.ts). So a card on Today or a step of the setup guide is written once.
//
// It knows the few shapes those use: cards (.fsteps, .lesson, .testcard), rows (.actrow), numbered steps (.howto), rows that
// open (details). A form's button becomes `send` {do: "page", path, ...its fields}, which api.ts posts to that page for the
// rider (PAGES there says which ones).

import type { Child } from "../../jsx.js";
import type { AppCard, CardAction, Marked, Send, Setting } from "./apptypes.js";

interface El {
  tag: string;
  props: Record<string, any>;
  kids: Kid[];
}
type Kid = El | string;

/** What a component draws, as plain tags and text. */
export function tree(x: unknown): Kid[] {
  if (x == null || typeof x === "boolean") return [];
  if (typeof x === "string" || typeof x === "number") return [String(x)];
  if (Array.isArray(x)) return x.flatMap(tree);
  const { tag, props = {}, children = [] } = x as { tag?: unknown; props?: Record<string, any>; children?: unknown[] };
  if (typeof tag === "function")
    return tree(
      tag({ ...props, ...(children.length ? { children: children.length === 1 ? children[0] : children } : {}) }),
    );
  if (tag === "") return tree(children);
  return typeof tag === "string" ? [{ tag, props, kids: tree(children) }] : [];
}
const has = (e: Kid, cls: string) =>
  typeof e !== "string" &&
  String(e.props.class || "")
    .split(" ")
    .includes(cls);
const all = (kids: Kid[], is: (e: El) => boolean): El[] =>
  kids.flatMap((k) => (typeof k === "string" ? [] : is(k) ? [k] : all(k.kids, is)));
const one = (kids: Kid[], tag: string) => all(kids, (e) => e.tag === tag)[0] as El | undefined;
// What only the browser needs: how to put the page on a home screen.
const web = (e: Kid) => has(e, "fs-web") || (typeof e !== "string" && e.tag === "script");
const words = (kids: Kid[]): string =>
  kids.map((k) => (typeof k === "string" ? k : web(k) ? "" : words(k.kids))).join("");
const text = (e: El | undefined) => (e ? words(e.kids).replace(/\s+/g, " ").trim() : "");

const openOf = (href: string, base: string) =>
  /^https?:/.test(href) ? href : href.startsWith(base) ? href.slice(base.length) || "/" : href;
/** A sentence with its bold words and links. */
function marked(e: El, base: string): Marked {
  const bold = all(e.kids, (x) => x.tag === "b")
      .map(text)
      .filter(Boolean),
    links = all(e.kids, (x) => x.tag === "a").map((a) => ({ text: text(a), open: openOf(a.props.href, base) }));
  return { text: text(e), ...(bold.length ? { bold } : {}), ...(links.length ? { links } : {}) };
}
const hidden = (form: El) =>
  Object.fromEntries(
    all(form.kids, (x) => x.tag === "input" && x.props.type === "hidden").map((x) => [x.props.name, x.props.value]),
  );
// Where the website goes after a button that opens something.
const LEADS: [RegExp, string][] = [
  [/^\/news\?.*learn=open/, "/learn"],
  [/^\/news\?.*setup=open/, "/setup"],
  [/^\/news\?.*garmin=open/, "/settings#garmin"],
  [/^\/history\?.*do=here/, "/setup#history"],
];
function pressed(form: El, b: El, base: string): Pick<CardAction, "send" | "open"> {
  const path = openOf(b.props.formaction || form.props.action || "/", base),
    fields = { ...hidden(form), ...(b.props.name ? { [b.props.name]: b.props.value } : {}) };
  // `do` says what the app wants; the form's own goes as `act`.
  const { do: act, ...rest } = fields,
    lead = LEADS.find(([is]) => is.test(`${path}?${new URLSearchParams(fields)}`))?.[1];
  return { send: { do: "page", path, ...rest, ...(act ? { act } : {}) } as Send, ...(lead ? { open: lead } : {}) };
}
const isButton = (e: El) => e.tag === "button" || (e.tag === "a" && has(e, "btn"));
const kindOf = (b: El): CardAction["kind"] =>
  has(b, "linkbtn") || has(b, "fs-off") ? "quiet" : has(b, "ghost") ? "plain" : "main";
const actions = (form: El, base: string): CardAction[] =>
  all(form.kids, isButton).map((b) => ({
    label: text(b),
    kind: kindOf(b),
    ...(b.props["aria-label"] ? { name: b.props["aria-label"] } : {}),
    ...(b.tag === "a" ? { open: openOf(b.props.href, base) } : pressed(form, b, base)),
  }));

/** The bar of what's done (StepsDone, the Learn page). */
const progress = (e: El) => {
  const bar = all(e.kids, (x) => x.tag === "i");
  return {
    done: bar.filter((x) => has(x, "on")).length,
    of: bar.length,
    text: text(e.kids.filter((k): k is El => typeof k !== "string").at(-1)),
  };
};

export const progressOf = (x: Child) => progress(tree(x)[0] as El);

/** A card on Today: first steps, news, a lesson, what a test found. Null when the component draws nothing. */
export function cardOf(x: Child, base: string): AppCard | null {
  const card = tree(x).find((e): e is El => typeof e !== "string" && e.tag === "section");
  if (!card) return null;
  const out: AppCard = { plain: has(card, "lesson"), title: text(one(card.kids, "h2")), lines: [], actions: [] };
  const read = (e: Kid) => {
    if (typeof e === "string" || web(e) || e.tag === "h2") return;
    if (has(e, "fs-top")) out.top = actions(one(e.kids, "form")!, base)[0];
    else if (has(e, "lprog")) out.progress = progress(e);
    else if (has(e, "eyebrow") || e.tag === "small") out.eyebrow = text(e);
    else if (has(e, "big")) out.big = text(e);
    else if (e.tag === "h3") out.next = text(e);
    else if (e.tag === "p") out.lines.push({ ...marked(e, base), ...(has(e, "err") ? { bad: true } : {}) });
    else if (isButton(e)) out.actions.push({ label: text(e), kind: kindOf(e), open: openOf(e.props.href, base) });
    else if (e.tag === "a") out.link = { text: text(e), open: openOf(e.props.href, base) };
    else if (e.tag === "form" && one(e.kids, "small"))
      (out.rows ||= []).push({
        title: text(one(e.kids, "b")),
        text: text(one(e.kids, "small")),
        action: actions(e, base)[0],
      });
    else if (e.tag === "form") out.actions.push(...actions(e, base));
    else e.kids.forEach(read);
  };
  card.kids.forEach(read);
  return out;
}

/** A row with its button: opens something, or does something. */
function row(e: El, base: string): Extract<Setting, { kind: "row" }> {
  const b = all(e.kids, isButton)[0],
    label = b.props["aria-label"];
  return {
    kind: "row",
    title: text(one(e.kids, "b")),
    text: text(one(e.kids, "small")),
    button: text(b),
    ...(label ? { label } : {}),
    ...(kindOf(b) === "main" ? { main: true } : {}),
    ...(b.tag === "a" ? { open: openOf(b.props.href, base) } : pressed(e, b, base)),
  };
}
/** The parts of a page's section, as the app's settings draw them. */
export const partsOf = (x: Child, base: string) => parts(tree(x), base);
function parts(of: Kid[], base: string): Setting[] {
  const out: Setting[] = [];
  const read = (e: Kid) => {
    if (typeof e === "string" || web(e)) return;
    if (has(e, "actrow")) out.push(row(e, base));
    else if (e.tag === "p") {
      const button = all(e.kids, isButton)[0],
        ask = button?.props["data-ask"];
      if (button)
        out.push({
          kind: "button",
          label: text(button),
          open: openOf(button.props.href, base),
          ...(ask ? { send: { do: "page", path: openOf(ask, base), act: "asked", back: "setup" } } : {}),
        });
      else if (text(e))
        out.push({
          kind: "note",
          ...marked(e, base),
          ...(has(e, "note") ? {} : { ink: true }),
          ...(has(e, "ok") ? { tone: "good" } : has(e, "err") ? { tone: "bad" } : {}),
        });
    } else if (e.tag === "ol")
      out.push({ kind: "steps", of: all(e.kids, (l) => l.tag === "li").map((l) => marked(l, base)) });
    else if (e.tag === "h4") out.push({ kind: "note", text: text(e), bold: [text(e)], ink: true });
    else if (has(e, "actx")) {
      const [head, ...rest] = e.kids.filter((k): k is El => typeof k !== "string");
      out.push({
        kind: "row",
        title: text(one(head.kids, "b")),
        text: text(one(head.kids, "small")),
        button: text(one(head.kids, "i")),
        inside: parts(rest, base),
      });
    } else if (has(e, "devs"))
      out.push({
        kind: "guide",
        of: all(e.kids, (d) => d.tag === "details").map((d) => ({
          id: d.props.id,
          name: text(one(d.kids, "span")),
          text: text(one(d.kids, "em")),
          on: !!d.props["data-on"],
          inside: parts(
            all(d.kids, (k) => has(k, "setin")),
            base,
          ),
        })),
      });
    else e.kids.forEach(read);
  };
  of.forEach(read);
  return out;
}
/** "What Watts Next can see" (SeenRows). */
export function seenOf(x: Child, base: string) {
  const all0 = tree(x),
    rows = all(all0, (e) => has(e, "seen"));
  return {
    title: text(one(all0, "h2")),
    rows: rows.map((e) => {
      const a = one(e.kids, "a");
      return {
        ok: has(e, "have"),
        title: text(one(e.kids, "b")),
        text: text(one(e.kids, "small")),
        ...(a ? { button: text(a), open: openOf(a.props.href, base) } : {}),
      };
    }),
  };
}
