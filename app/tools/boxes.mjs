// How much room each movement takes (`bounds` in src/watts/figure/body.ts), for the phone app: npx tsx app/tools/boxes.mjs
// Run it after a change to poses.ts; test-app.mjs says when it's needed.
import { writeFileSync } from "node:fs";
import { bounds } from "../../src/watts/figure/body.ts";
import { MOVES } from "../../src/watts/figure/poses.ts";

const rows = Object.entries(MOVES).map(([id, m]) => {
  const b = bounds(m);
  return `  ${JSON.stringify(id)}: ${JSON.stringify([...b.at, b.w, b.h, b.d].map((v) => Math.round(v * 10) / 10))}`;
});
writeFileSync(new URL("../figure/boxes.json", import.meta.url), `{\n${rows.join(",\n")}\n}\n`);
