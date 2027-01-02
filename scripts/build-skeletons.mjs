// Takes the shapes a phone shows before it has seen a page itself (src/watts/skel/shapes.json) from the demo's pages, with
// the same code the app uses (src/watts/skel/trace.js). Run `npm run skeletons` after a page's look changed a lot; a rider's
// own phone keeps up by itself. Needs Playwright with Chromium, which isn't a dependency of this repo.
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const { chromium } = createRequire(import.meta.url)("playwright");
const dir = mkdtempSync(join(tmpdir(), "wn-skel-")),
  site = join(dir, "app");
try {
  const made = spawnSync("npx", ["tsx", join(ROOT, "demo/snapshot.mjs"), site, "/app"], {
    cwd: ROOT,
    encoding: "utf8",
  });
  if (made.status) throw new Error(made.stderr);
  const page = (path) => readFileSync(join(site, path, "index.html"), "utf8");
  const today = made.stdout.match(/app, today = (\S+)/)[1],
    days = readdirSync(join(site, "day")).sort();
  // A day with a planned ride, one with a done ride, a workout, a session and an exercise.
  const ride = days.find((d) => d > today && page("day/" + d).includes('id="move"')),
    past = days.filter((d) => d < today && page("day/" + d).includes('class="bigscore')).pop();
  const first = (d, skip = /^(q-|build$|exercises?$|session$|index)/) =>
    readdirSync(join(site, d)).filter((f) => !skip.test(f) && existsSync(join(site, d, f, "index.html")))[0];
  const PAGES = {
    today: "",
    plan: "plan",
    calendar: "calendar",
    coach: "coach",
    readiness: "readiness",
    progress: "progress",
    profile: "profile",
    year: "year",
    settings: "settings",
    "about-you": "about-you",
    learn: "learn",
    setup: "setup",
    "suggest/setup": "no-plan/suggest/setup",
    "plan/new": "plan/new",
    "plan/week": "plan/week",
    "plan/thisweek": "plan/thisweek",
    "plan/strength": "plan/strength",
    "plan/whatif": "plan/whatif",
    workouts: "workouts",
    gym: "workouts/q-c-core_s-strength",
    exercises: "workouts/exercises/" + first("workouts/exercises", /^index/),
    build: "workouts/build/" + first("workouts/build"),
    workout: "workouts/end-60",
    session: "workouts/session/" + first("workouts/session"),
    exercise: "workouts/exercise/" + first("workouts/exercise"),
    day: "day/" + ride,
    past: "day/" + past,
  };
  const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };
  const server = createServer((q, r) => {
    let f = join(dir, decodeURIComponent(new URL(q.url, "http://x").pathname));
    if (existsSync(f) && statSync(f).isDirectory()) f = join(f, "index.html");
    if (!existsSync(f)) return r.writeHead(404).end();
    r.writeHead(200, { "content-type": TYPES[extname(f)] || "application/octet-stream" }).end(readFileSync(f));
  }).listen(0);
  await new Promise((ok) => server.once("listening", ok));
  const code = (
    await build({
      entryPoints: [join(ROOT, "src/watts/skel/trace.js")],
      bundle: true,
      format: "iife",
      globalName: "SKEL",
      write: false,
    })
  ).outputFiles[0].text;
  const browser = await chromium.launch(),
    shapes = {};
  for (const [name, viewport] of [
    ["phone", { width: 390, height: 844 }],
    ["wide", { width: 1280, height: 900 }],
  ]) {
    const context = await browser.newContext({ viewport, isMobile: name === "phone", hasTouch: name === "phone" });
    shapes[name] = {};
    await Promise.all(
      Object.entries(PAGES).map(async ([kind, path]) => {
        const p = await context.newPage();
        const res = await p.goto(`http://localhost:${server.address().port}/app/${path}`);
        if (!res.ok()) throw new Error(`no page for ${kind}: ${path}`);
        // Only in the demo: its bar and the note over the library.
        await p.addStyleTag({ content: ".demo-bar,.demo-lib{display:none!important}" });
        await p.waitForTimeout(700);
        shapes[name][kind] = await p.evaluate(`${code};SKEL.trace(document.querySelector("main"))`);
        await p.close();
      }),
    );
  }
  await browser.close();
  server.close();
  const lines = (o) =>
    Object.keys(PAGES)
      .map((k) => `    ${JSON.stringify(k)}: ${JSON.stringify(o[k])}`)
      .join(",\n");
  writeFileSync(
    join(ROOT, "src/watts/skel/shapes.json"),
    `{\n${Object.entries(shapes)
      .map(([n, o]) => `  "${n}": {\n${lines(o)}\n  }`)
      .join(",\n")}\n}\n`,
  );
  console.log(`shapes.json: ${Object.keys(PAGES).length} pages, two widths`);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
