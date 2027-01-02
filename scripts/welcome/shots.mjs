// Takes the pictures on the signed-out home page (src/watts/account/welcomepage.tsx) from the portfolio demo, which is the
// real app with a made-up rider: node scripts/welcome/shots.mjs ../naidze.github.io/public/portfolio/watts-next
// Writes public/watts-next/welcome/<name>-<light|dark>.webp. After new pictures, raise PICS_V in welcomepage.tsx.
// Needs Playwright with Chromium, which isn't one of the app's dependencies.
import { createServer } from "node:http";
import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const { chromium } = createRequire(import.meta.url)("playwright");
const DEMO = process.argv[2],
  AT = "/portfolio/watts-next",
  W = 390;
if (!DEMO) throw new Error("usage: node scripts/welcome/shots.mjs <demo folder>");
const OUT = join(dirname(fileURLToPath(import.meta.url)), "../../public/watts-next/welcome");
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css",
  ".js": "text/javascript",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
};

const server = createServer((q, s) => {
  let f = join(DEMO, normalize(decodeURIComponent(new URL(q.url, "http://x").pathname)).replace(AT, ""));
  if (existsSync(f) && statSync(f).isDirectory()) f = join(f, "index.html");
  if (!existsSync(f)) return s.writeHead(404).end();
  s.writeHead(200, { "content-type": TYPES[extname(f)] || "application/octet-stream" }).end(readFileSync(f));
}).listen(0);
const HOME = `http://localhost:${server.address().port}${AT}/`;

// Each picture: its page, what to do there first, and which part to keep ([top, height], full width).
const SHOTS = {
  today: [
    "",
    async (p) => {
      await p.evaluate(() => {
        const d = [...document.querySelectorAll("main *")].find(
          (e) => !e.children.length && /^\w+day \d+ \w+$/.test(e.textContent.trim()),
        );
        if (d) d.textContent = d.textContent.trim().split(" ")[0];
      });
      return [0, 800];
    },
  ],
  plan: ["plan/", async (p) => [(await p.getByText("Race", { exact: true }).first().boundingBox()).y - 14, 284]],
  after: [
    "evening/",
    async (p) => [(await p.getByText("Done today").filter({ visible: true }).first().boundingBox()).y - 14, 340],
  ],
  coach: [
    "coach/",
    async (p) => {
      await p.getByRole("button", { name: "Build me a threshold run" }).click();
      await p.waitForTimeout(3500);
      const ask = p.getByText("Build me a threshold run").first();
      await ask.evaluate((e) => {
        for (let x = e.previousElementSibling; x; x = x.previousElementSibling) x.style.visibility = "hidden";
      });
      return [(await ask.boundingBox()).y - 24, 330];
    },
  ],
  strength: [
    "workouts/exercise/goblet/",
    async (p) => {
      await p.waitForTimeout(3500);
      return [(await p.locator("[data-stage]").first().boundingBox()).y, 336];
    },
  ],
};

const browser = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"] });
const encoder = await browser.newPage();
const webp = (png) =>
  encoder.evaluate(async (b64) => {
    const img = await createImageBitmap(await (await fetch("data:image/png;base64," + b64)).blob());
    const c = Object.assign(document.createElement("canvas"), { width: img.width, height: img.height });
    c.getContext("2d").drawImage(img, 0, 0);
    return c.toDataURL("image/webp", 0.86).split(",")[1];
  }, png.toString("base64"));
await Promise.all(
  ["light", "dark"].map(async (colorScheme) => {
    for (const [name, [path, prepare]] of Object.entries(SHOTS)) {
      const page = await browser.newPage({ viewport: { width: W, height: 1700 }, deviceScaleFactor: 2, colorScheme });
      await page.goto(HOME + path);
      await page.addStyleTag({ content: ".demo-bar,.tabs{display:none!important}" });
      await page.waitForTimeout(800);
      const [y, height] = await prepare(page);
      const png = await page.screenshot({ clip: { x: 0, y: Math.max(0, Math.round(y)), width: W, height } });
      writeFileSync(join(OUT, `${name}-${colorScheme}.webp`), Buffer.from(await webp(png), "base64"));
      await page.close();
    }
  }),
);
await browser.close();
server.close();
