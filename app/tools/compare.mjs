// The athlete as the website draws it (WebGL, left) beside the phone app's (WebGPU, right), in Chromium:
//   node app/tools/compare.mjs <out.png> [exercise ...] [--muscles] [--glow] [--dark] [--woman] [--plain]
// To see that both look the same after a change to either. Needs `npm ci` and Playwright with Chromium.
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const { chromium } = createRequire(import.meta.url)("playwright");
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../.."),
  FILES = join(ROOT, "public/watts-next/athlete");
const flags = process.argv.slice(2).filter((a) => a.startsWith("--")),
  [out, ...ids] = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const three = {
  name: "three",
  setup: (b) => {
    b.onResolve({ filter: /^three$/ }, () => ({ path: join(ROOT, "node_modules/three/build/three.webgpu.js") }));
    b.onResolve({ filter: /^three\/(tsl|addons\/.*)$/ }, (a) => ({
      path:
        a.path === "three/tsl"
          ? join(ROOT, "node_modules/three/build/three.tsl.js")
          : join(ROOT, "node_modules/three/examples/jsm", a.path.slice(13)),
    }));
  },
};
const bundle = async (contents, plugins = []) =>
  (
    await build({
      stdin: { contents, resolveDir: ROOT },
      bundle: true,
      format: "esm",
      write: false,
      logLevel: "error",
      plugins,
    })
  ).outputFiles[0].text;
const [web, gpu] = await Promise.all([
  bundle(
    `export { studio } from "./src/watts/figure/real/web.js"; export { LIGHT } from "./src/watts/figure/real/frame.js"; export { MOVES } from "./src/watts/figure/poses.ts"; export { bounds, jointsAt } from "./src/watts/figure/body.ts";`,
  ),
  bundle(
    `
import * as T from "three";
export { studio } from "./app/figure/gpu.js";
export const image = (url) => new T.TextureLoader().loadAsync(url);
`,
    [three],
  ),
]);
const server = createServer((q, r) => {
  const name = q.url.slice(1).split("?")[0],
    js = { "web.js": web, "gpu.js": gpu }[name];
  if (!name) return r.setHeader("content-type", "text/html").end("<!doctype html>");
  if (js) return r.setHeader("content-type", "text/javascript").end(js);
  try {
    r.end(readFileSync(join(FILES, name)));
  } catch {
    r.writeHead(404).end();
  }
}).listen(0);
const browser = await chromium.launch({
  args: [
    "--enable-unsafe-webgpu",
    "--use-webgpu-adapter=swiftshader",
    "--enable-features=Vulkan",
    "--enable-unsafe-swiftshader",
    "--ignore-gpu-blocklist",
  ],
});
const page = await browser.newPage();
page.on("pageerror", (e) => console.log("error:", e.message));
page.on("console", (m) => console.log(m.type() + ":", m.text().slice(0, 1500)));
await page.goto(`http://localhost:${server.address().port}/`);
const png = await page.evaluate(
  async ([ids, flags]) => {
    const has = (f) => flags.includes("--" + f),
      W = 420,
      H = 560;
    const w = await import("/web.js"),
      g = await import("/gpu.js"),
      all = document.createElement("canvas"),
      c = all.getContext("2d");
    const files = {
      bytes: async (u) =>
        new Response((await fetch(u)).body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer(),
      image: g.image,
      pixels: async (u) => {
        const b = await createImageBitmap(await (await fetch(u)).blob()),
          o = new OffscreenCanvas(b.width, b.width).getContext("2d");
        o.drawImage(b, 0, 0);
        return { n: b.width, data: o.getImageData(0, 0, b.width, b.width).data };
      },
    };
    // A canvas that keeps its picture where it can be read back (Chromium without a screen shows nothing of a WebGPU one).
    // The phone app's canvas is such a stand-in too (app/figure/Athlete.tsx).
    const paper = () => {
      let set, tex, dev;
      const cv = {
        width: 1,
        height: 1,
        style: {},
        addEventListener() {},
        removeEventListener() {},
        getContext: () => ({
          canvas: cv,
          configure(o) {
            set = o;
            dev = o.device;
          },
          unconfigure() {},
          getCurrentTexture() {
            if (!tex || tex.width !== cv.width || tex.height !== cv.height)
              tex = dev.createTexture({
                size: [cv.width, cv.height],
                format: set.format,
                usage: set.usage | GPUTextureUsage.COPY_SRC | GPUTextureUsage.RENDER_ATTACHMENT,
              });
            return tex;
          },
        }),
      };
      cv.read = async () => {
        const { width: w, height: h } = cv,
          row = Math.ceil((w * 4) / 256) * 256,
          buf = dev.createBuffer({ size: row * h, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }),
          e = dev.createCommandEncoder();
        e.copyTextureToBuffer({ texture: tex }, { buffer: buf, bytesPerRow: row }, [w, h]);
        dev.queue.submit([e.finish()]);
        await buf.mapAsync(GPUMapMode.READ);
        const from = new Uint8Array(buf.getMappedRange()),
          d = new ImageData(w, h),
          bgr = set.format.startsWith("bgra");
        for (let y = 0; y < h; y++)
          for (let x = 0; x < w; x++) {
            const i = y * row + x * 4,
              o = (y * w + x) * 4,
              a = from[i + 3] || 1;
            for (let k = 0; k < 3; k++) d.data[o + k] = (from[i + (bgr ? 2 - k : k)] * 255) / a; // it holds colours times alpha
            d.data[o + 3] = from[i + 3];
          }
        return createImageBitmap(d);
      };
      return cv;
    };
    const both = await Promise.all(
      [w, g].map(async (m) => {
        const cv = m === g ? paper() : document.createElement("canvas"),
          s = await m.studio(cv, has("woman") ? "woman" : "man", {
            file: (f) => "/" + f,
            jointsAt: w.jointsAt,
            moves: w.MOVES,
            files,
            ...(m === g && { device: await (await navigator.gpu.requestAdapter()).requestDevice() }),
          });
        s.dark(has("dark"));
        s.noLines();
        if (has("plain")) s.plain();
        if (has("glow")) s.glow(w.LIGHT, has("dark") ? "#101413" : null);
        if (!has("muscles")) await s.clothes();
        return [cv, s];
      }),
    );
    all.width = W * 2;
    all.height = H * ids.length;
    c.fillStyle = has("dark") ? "#101413" : "#f4f6f5";
    c.fillRect(0, 0, all.width, all.height);
    for (const [row, id] of ids.entries())
      for (const [col, [cv, s]] of both.entries()) {
        const x = w.MOVES[id],
          b = w.bounds(x),
          [yaw, pitch] = x.view || [0.5, 0.16],
          wide = Math.max(b.w, b.d);
        // A few times: some pictures reach the graphics chip after the first.
        for (let i = 0; i < 4; i++) {
          s.at(id, x.at ?? 0.5, has("muscles"));
          s.draw({ yaw, pitch, at: b.at, w: wide * 1.04, h: b.h * 1.1 }, W, H);
          if (i < 3) await new Promise((ok) => setTimeout(ok, 400));
        }
        c.drawImage(cv.read ? await cv.read() : cv, col * W, row * H);
      }
    return all.toDataURL("image/png").split(",")[1];
  },
  [ids.length ? ids : ["goblet", "plank"], flags],
);
writeFileSync(out, Buffer.from(png, "base64"));
await browser.close();
server.close();
