// Writes app/sample.json and app/sample-plan.json: the made-up rider's day and plan of the website's demo (demo/snapshot.mjs), as the app gets it from the
// server. The app shows it under "See a sample day". From the repository's root: npx tsx app/tools/sample.mjs
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const dir = mkdtempSync(join(tmpdir(), "sample-")), out = {};
for (const [name, more] of [["before", {}], ["after", { DEMO_EVENING: "1" }]]) {
  const r = spawnSync("npx", ["tsx", "demo/snapshot.mjs", join(dir, "site")], { stdio: ["ignore", "ignore", "inherit"], env: { ...process.env, DEMO_TODAY: "2026-12-16", DEMO_APP: dir, ...more } });
  if (r.status) process.exit(1);
  out[name] = { ...JSON.parse(readFileSync(join(dir, name + ".json"), "utf8")), check: false, updating: 0 };
}
writeFileSync(new URL("../sample.json", import.meta.url), JSON.stringify(out, null, 1) + "\n");
writeFileSync(new URL("../sample-plan.json", import.meta.url), readFileSync(join(dir, "plan.json"), "utf8") + "\n");
