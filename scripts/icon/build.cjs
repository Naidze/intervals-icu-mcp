// Draws the Watts Next icons (src/watts/ui/icons.ts) from icon.svg. Run from the repo root: node scripts/icon/build.cjs
// Needs Playwright with Chromium, which isn't one of the app's dependencies. After a new drawing, raise ICON_V in
// src/watts/ui/pwa.tsx and copy the shape into .brand i in src/watts/styles/components/shell.css.
const { readFileSync, writeFileSync } = require("node:fs");
const { chromium } = require("playwright");

(async () => {
  const svg = readFileSync("scripts/icon/icon.svg", "utf8");
  const browser = await chromium.launch();
  let out =
    "// Home-screen icons for Watts Next (PNG, base64), drawn from scripts/icon/icon.svg: workout bars, the yellow one is next.\n";
  for (const size of [192, 180, 512]) {
    const page = await browser.newPage({ viewport: { width: size, height: size } });
    await page.setContent(`<style>body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`);
    out += `export const ICON_${size} = "${(await page.screenshot()).toString("base64")}";\n`;
  }
  writeFileSync("src/watts/ui/icons.ts", out);
  await browser.close();
})();
