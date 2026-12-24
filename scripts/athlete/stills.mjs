// Makes the still pictures of the exercise lists: public/watts-next/athlete/stills/<man|woman>/<exercise>.webp, cut out
// on nothing so they fit the light and the dark theme. Run it after changing a pose, the body or the equipment:
//   npm run css && node scripts/athlete/stills.mjs [exercise ...]      (needs Playwright with Chromium)
// It also writes down where each picture belongs in the moving view (src/train/figure/real/places.json).
// Then run `npm run css` again, for the new version in the files' addresses.
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const { chromium } = createRequire(import.meta.url)("playwright");
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../.."), FILES = join(ROOT, "public/watts-next/athlete"), only = process.argv.slice(2);
const js = (await build({
  stdin: { contents: `export { studio } from "./real/studio.js"; export { MOVES } from "./poses.ts"; export { bounds, jointsAt } from "./body.ts"; export { pixels } from "./real/frame.js";`, resolveDir: join(ROOT, "src/train/figure") },
  bundle: true, format: "esm", write: false,
})).outputFiles[0].text;
const server = createServer((q, r) => {
  const name = q.url.slice(1).split("?")[0];
  if (!name) return r.setHeader("content-type", "text/html").end("<!doctype html>");
  if (name === "stills.js") return r.setHeader("content-type", "text/javascript").end(js);
  try { r.end(readFileSync(join(FILES, name))); } catch { r.writeHead(404).end(); }
}).listen(0);
const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });

// The biggest a list shows them (150 px high), at two pixels to one.
const HIGH = 300, WIDE = 420;
let bytes = 0, count = 0;
const PLACES = join(ROOT, "src/train/figure/real/places.json"), places = existsSync(PLACES) ? JSON.parse(readFileSync(PLACES, "utf8")) : { man: {}, woman: {} };
await Promise.all(["man", "woman"].map(async (who) => {
  const page = await browser.newPage();
  page.on("pageerror", (e) => { throw e; });
  await page.goto(`http://localhost:${server.address().port}/`);
  const ids = await page.evaluate(async (who) => {
    const m = await import("/stills.js"), cv = document.createElement("canvas"), s = await m.studio(cv, who, { file: (f) => "/" + f, jointsAt: m.jointsAt, moves: m.MOVES });
    s.dark(false, "#8f9593"); // a wall for both themes
    s.noLines();
    await s.clothes();
    window.one = async (id, HIGH, WIDE) => {
      const x = m.MOVES[id], at = x.at ?? 0.5, [yaw, pitch] = x.view || [0.5, 0.16], b = m.bounds(x, [at]), c = Math.abs(Math.cos(yaw)), n = Math.abs(Math.sin(yaw));
      s.at(id, at, false);
      // From far enough for the bar and the machine, then cut to what's there.
      const S = 1400, far = /^(bar|pull|press|row|wall|band-[ps]|dip)|bench-p/.test(x.prop || "") ? 1.9 : 1.25;
      s.draw({ yaw, pitch, at: b.at, w: (b.w * c + b.d * n) * far, h: (b.h * Math.cos(pitch) + (b.w * n + b.d * c) * Math.sin(pitch)) * far }, S, S);
      const o = document.createElement("canvas"), g = o.getContext("2d", { willReadFrequently: true });
      o.width = o.height = S;
      const cut = () => {
        g.clearRect(0, 0, S, S);
        g.drawImage(cv, 0, 0);
        const d = g.getImageData(0, 0, S, S).data;
        let l = S, r = 0, t = S, e = 0;
        for (let i = 0; i < S * S; i++) if (d[i * 4 + 3] > 40) { const X = i % S, Y = (i / S) | 0; l = Math.min(l, X); r = Math.max(r, X); t = Math.min(t, Y); e = Math.max(e, Y); }
        l = Math.max(0, l - 4); t = Math.max(0, t - 4);
        return [l, t, Math.min(S, r + 5) - l, Math.min(S, e + 5) - t];
      };
      // The same pose the way the page's moving view frames it (camera() in client.js): where the picture belongs there.
      const [l, t, w, h] = cut(), v = m.bounds(x), wide = Math.max(v.w, v.d);
      const cam = { yaw, pitch, at: v.at, w: wide * 1.04 * far, h: Math.max(v.h, v.h * Math.cos(pitch) + (v.w * n + v.d * c) * Math.sin(pitch)) * 1.04 * far };
      const pose = o.cloneNode();
      pose.getContext("2d").drawImage(o, 0, 0);
      s.draw(cam, S, S);
      const p = cut(), u = m.pixels(cam, S, S, s.scale), place = [p[0] - S / 2, p[1] - S / 2, p[2], p[3]].map((a) => Math.round((a / u) * 10) / 10);
      const k = Math.min(1, HIGH / h, WIDE / w), q = document.createElement("canvas"), z = q.getContext("2d");
      q.width = Math.round(w * k);
      q.height = Math.round(h * k);
      z.imageSmoothingQuality = "high";
      z.drawImage(pose, l, t, w, h, 0, 0, q.width, q.height);
      return [q.toDataURL("image/webp", 0.82).split(",")[1], place, s.scale];
    };
    return Object.keys(m.MOVES);
  }, who);
  mkdirSync(join(FILES, "stills", who), { recursive: true });
  for (const id of ids.filter((i) => !only.length || only.includes(i))) {
    const [picture, place, scale] = await page.evaluate(([id, h, w]) => window.one(id, h, w), [id, HIGH, WIDE]), data = Buffer.from(picture, "base64");
    places[who].scale = scale;
    places[who][id] = place;
    writeFileSync(join(FILES, "stills", who, id + ".webp"), data);
    bytes += data.length;
    count++;
  }
}));
await browser.close();
server.close();
const lines = (o) => Object.entries(o).map(([id, v]) => `    ${JSON.stringify(id)}: ${JSON.stringify(v)}`).join(",\n");
writeFileSync(PLACES, `{\n${["man", "woman"].map((w) => `  "${w}": {\n${lines(places[w])}\n  }`).join(",\n")}\n}\n`);
console.log(`${count} pictures, ${Math.round(bytes / 1024)} KB`);
