// A line of text with words in it that stand out or lead somewhere (Marked in apptypes.ts), in pieces to draw one after the
// other: on the website and in the phone app, which takes this file as it is.

import type { Marked } from "../phone/apptypes.js";
export type { Marked };

export function marks({ text, bold = [], links = [] }: Marked): { text: string; bold?: true; open?: string }[] {
  const out: { text: string; bold?: true; open?: string }[] = [];
  let rest = text;
  for (;;) {
    const next = [
      ...bold.map((w) => ({ w, piece: { text: w, bold: true as const } })),
      ...links.map((l) => ({ w: l.text, piece: l })),
    ]
      .map((x) => ({ ...x, at: x.w ? rest.indexOf(x.w) : -1 }))
      .filter((x) => x.at >= 0)
      .sort((a, b) => a.at - b.at)[0];
    if (!next) break;
    if (next.at) out.push({ text: rest.slice(0, next.at) });
    out.push(next.piece);
    rest = rest.slice(next.at + next.w.length);
  }
  return rest ? [...out, { text: rest }] : out;
}
