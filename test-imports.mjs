// No two files in src may import each other, directly or through others: such a loop makes the order they load in
// matter, and none of them can be changed or tested alone. Shared code goes in a file of its own.

import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, normalize } from "node:path";

const files = readdirSync("src", { recursive: true })
  .map((f) => join("src", f))
  .filter((f) => /\.tsx?$/.test(f));
const IMPORT = /^(?:import|export)(?! type)[^;]*? from "(\.[^"]+)";/gms;
const imports = new Map(
  files.map((f) => {
    const to = [...readFileSync(f, "utf8").matchAll(IMPORT)].map((m) =>
      normalize(join(dirname(f), m[1])).replace(/\.js$/, ""),
    );
    return [f, to.map((t) => files.find((x) => x === t + ".ts" || x === t + ".tsx")).filter(Boolean)];
  }),
);

const done = new Set();
function loopFrom(file, trail = []) {
  if (trail.includes(file)) return [...trail.slice(trail.indexOf(file)), file];
  if (done.has(file)) return null;
  for (const next of imports.get(file)) {
    const loop = loopFrom(next, [...trail, file]);
    if (loop) return loop;
  }
  done.add(file);
  return null;
}

for (const f of files) {
  const loop = loopFrom(f);
  if (loop) {
    console.error("FAIL: files import each other:\n  " + loop.join("\n  "));
    process.exit(1);
  }
}
console.log(`no import loops in ${files.length} files`);
