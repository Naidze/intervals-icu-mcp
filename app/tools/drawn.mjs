// Writes app/lib/drawn.js: the website's own drawing of the share card (src/watts/workouts/share.tsx), of the year's story
// (src/watts/progress/yearstory.ts) and of the map on About you (src/watts/coach/aboutpage.tsx), so the app's pictures are the same. The app gives it something that takes a browser
// canvas's orders (lib/pen.ts). After changing one: npx tsx app/tools/drawn.mjs (test-app.mjs tells when it's behind).
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { KG_MAP_JS } from "../../src/watts/coach/aboutpage.tsx";
import { CARD_JS } from "../../src/watts/workouts/share.tsx";
import { YEAR_DRAW_JS } from "../../src/watts/progress/yearstory.ts";

const FILE = new URL("../lib/drawn.js", import.meta.url);
const js = `// Made by app/tools/drawn.mjs from the website's code. Don't change it here.
/* eslint-disable */
/** The share card D in st.look, with the numbers in order. Draws at (x, y), W wide; answers with its height (draw=false only measures). */
export function shareCard(D, st, order) {
${CARD_JS}
return card;
}
/** A year's cards: draw(canvas, card, t) with t from 0 to 1, and wait(canvas, ms) while they're being made. */
export function yearCards(year, still, Path2D) {
var c = null, cv = null;
${YEAR_DRAW_JS}
return { draw: draw, wait: function (on, ms) { cv = on; c = on.getContext("2d"); wait(ms); } };
}
/** The map of what the coach knows: draw(c, W, H, ry, rx, sel) turned that far, at(x, y) the node drawn there, say(node) two lines about it. */
export ${KG_MAP_JS}
`;
export const upToDate = () => readFileSync(FILE, "utf8") === js;
if (process.argv[1] === fileURLToPath(import.meta.url)) writeFileSync(FILE, js);
