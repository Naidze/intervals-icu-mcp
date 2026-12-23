// Draws the picture a chat shows when the connector's join link is shared (public/mcp/link-preview.jpg, 1200×630), with
// the mark and the example chat of the join page. Run from the repo root: npx tsx scripts/link-preview/mcp.mjs
// Needs Playwright with Chromium, which isn't one of the app's dependencies. The texts beside it are in src/pages/layout.ts.
import { createRequire } from "node:module";
import { CHAT_CSS, MARK, chatArt } from "../../src/pages/art.ts";
import { APP_NAME } from "../../src/config.ts";

const { chromium } = createRequire(import.meta.url)("playwright");
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.setContent(`<!doctype html><meta charset="utf-8"><style>${CHAT_CSS}
*{box-sizing:border-box}body{margin:0;width:1200px;height:630px;overflow:hidden;position:relative;font-family:Inter,system-ui,sans-serif;color:#fff;background:linear-gradient(#258f6a,#17654a)}
.left{position:absolute;left:72px;top:112px;width:590px}.name{display:flex;align-items:center;gap:20px;font-size:38px;font-weight:650;letter-spacing:-.02em}.name svg{width:80px;height:80px;border-radius:18px;box-shadow:0 0 0 2px rgba(255,255,255,.35)}
h1{font-size:80px;line-height:1.02;letter-spacing:-.035em;margin:36px 0 26px}em{font-style:normal;color:#ffd34d}.left>p{font-size:30px;line-height:1.35;color:#d9ece4;margin:0}
.chat{position:absolute;left:758px;top:50px;width:466px;height:760px;zoom:.92;border-radius:36px 36px 0 0;box-shadow:0 0 0 12px #0c1210,0 30px 80px rgba(0,0,0,.4)}
</style><div class="left"><div class="name">${MARK}${APP_NAME}</div><h1>Your training, in your <em>chat</em></h1><p>Ask Claude or ChatGPT, or send a photo of a workout.</p></div>${chatArt()}`);
await page.screenshot({ path: "public/mcp/link-preview.jpg", type: "jpeg", quality: 88 });
await browser.close();
