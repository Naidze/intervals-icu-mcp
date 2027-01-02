// Server-side JSX for the Watts Next pages: Hono's JSX renderer (hono/jsx), turned into plain HTML strings on
// the Worker. Text in JSX is escaped automatically, so pages don't call escapeHtml() themselves.
//
// While pages move from template strings to JSX, both kinds mix: `Raw` puts an HTML string that was built and
// escaped the old way into a JSX tree as it is, and `render` turns a JSX tree into a string for code that still
// joins strings. Components must be synchronous (data is fetched before rendering), so render() never waits.

import { raw } from "hono/html";
import type { Child } from "hono/jsx";

export type { Child };

/** Renders JSX to an HTML string. */
export function render(node: Child): string {
  if (node == null || node === false || node === true) return "";
  const out = (node as { toString(): string | Promise<string> }).toString();
  if (typeof out !== "string") throw new Error("Watts Next pages render synchronously; an async component slipped in.");
  return out;
}

/** An HTML string that is already escaped (built the old way), placed into JSX without escaping it again. */
export const Raw = ({ html }: { html: string | null | undefined }) => raw(html ?? "");

/** Old-style string or JSX: both become an HTML string. */
export const html = (x: Child): string => (typeof x === "string" ? x : render(x));
