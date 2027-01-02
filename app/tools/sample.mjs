// Writes app/sample.json, app/sample-plan.json, app/sample-coach.json, app/sample-library.json, app/sample-pages.json (readiness, progress, profile) app/sample-more.json (settings, an exercise), app/sample-forms.json (the forms about the plan, daily suggestions), app/sample-learn.json (the setup guide, the lessons) and app/sample-share.json (sharing, the years, the session builder): the made-up rider's day, plan and coach chat of the website's demo (demo/snapshot.mjs), as the app gets it from the
// server. The app shows it under "See a sample day". From the repository's root: npx tsx app/tools/sample.mjs
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const dir = mkdtempSync(join(tmpdir(), "sample-")),
  out = {};
for (const [name, more] of [
  ["before", {}],
  ["after", { DEMO_EVENING: "1" }],
]) {
  const r = spawnSync("npx", ["tsx", "demo/snapshot.mjs", join(dir, "site")], {
    stdio: ["ignore", "ignore", "inherit"],
    env: { ...process.env, DEMO_TODAY: "2026-12-16", DEMO_APP: dir, ...more },
  });
  if (r.status) process.exit(1);
  out[name] = { ...JSON.parse(readFileSync(join(dir, name + ".json"), "utf8")), check: false, updating: 0 };
}
writeFileSync(new URL("../sample.json", import.meta.url), JSON.stringify(out, null, 1) + "\n");
for (const name of ["plan", "coach", "more", "library", "pages", "forms", "learn"])
  writeFileSync(
    new URL(`../sample-${name}.json`, import.meta.url),
    readFileSync(join(dir, name + ".json"), "utf8") + "\n",
  );
const read = (name) => JSON.parse(readFileSync(join(dir, name + ".json"), "utf8")),
  share = read("share");
writeFileSync(
  new URL("../sample-share.json", import.meta.url),
  JSON.stringify({ ...share, share: { ...share.share, ...read("share-after") } }) + "\n",
);
