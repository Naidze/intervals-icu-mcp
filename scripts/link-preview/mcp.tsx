/** @jsxRuntime automatic */
/** @jsxImportSource hono/jsx */
// Draws the picture a chat shows when the connector's join link is shared (public/mcp/link-preview.jpg, 1200×630), with
// the mark and the example chat of the join page. Run from the repo root, after `npm run css`:
//   npx tsx scripts/link-preview/mcp.tsx
// Needs Playwright with Chromium, which isn't one of the app's dependencies. The texts beside it are in src/pages/layout.tsx.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { APP_NAME } from "../../src/config.js";
import { render } from "../../src/jsx.js";
import { ChatArt, ConnectorMark } from "../../src/pages/art.js";
import { CHAT_CSS } from "../../src/styles/styles.gen.js";

const css = CHAT_CSS + readFileSync(new URL("mcp.css", import.meta.url), "utf8");
const picture = (
  <html>
    <head>
      <meta charset="utf-8" />
      <style dangerouslySetInnerHTML={{ __html: css }} />
    </head>
    <body>
      <div class="left">
        <div class="name">
          <ConnectorMark />
          {APP_NAME}
        </div>
        <h1>
          Your training, in your <em>chat</em>
        </h1>
        <p>Ask Claude or ChatGPT, or send a photo of a workout.</p>
      </div>
      <ChatArt />
    </body>
  </html>
);

const { chromium } = createRequire(import.meta.url)("playwright");
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.setContent("<!doctype html>" + render(picture));
await page.screenshot({ path: process.argv[2] || "public/mcp/link-preview.jpg", type: "jpeg", quality: 88 });
await browser.close();
