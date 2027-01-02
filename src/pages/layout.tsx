// Shared page shell and the Instructions dialog. The look is Watts Next's (green, its logo family), but the connector has
// its own mark, name and picture: they are two separate things. The styles are in src/styles/.

import { APP_NAME, MCP_URL, WATTS_HOST } from "../config.js";
import { render, type Child } from "../jsx.js";
import { PAGE_CSS } from "../styles/styles.gen.js";
import { ConnectorMark } from "./art.js";
import { Help } from "../connector/pages/help.js";

// What a chat shows when someone shares the join link. The picture needs a full address, and is one static file
// (public/mcp/link-preview.jpg, 1200×630, made by scripts/link-preview/mcp.tsx). Facebook and Messenger keep a picture by
// its address, a failed one too: raise the ?v= when it changes or got stuck. og:url: the page that has these tags.
const ABOUT =
  "Connect Intervals.icu to Claude or ChatGPT: ask about your training, or send a photo of a workout and have it on your calendar.";
const ShareTags = () => (
  <>
    <meta name="description" content={ABOUT} />
    <meta property="og:type" content="website" />
    <meta property="og:url" content={`${MCP_URL}/join`} />
    <meta property="og:site_name" content={APP_NAME} />
    <meta property="og:title" content={APP_NAME} />
    <meta property="og:description" content={ABOUT} />
    <meta property="og:image" content={`https://${WATTS_HOST}/mcp/link-preview.jpg?v=2`} />
    <meta property="og:image:type" content="image/jpeg" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta property="og:image:alt" content={`${APP_NAME}: your training, in your chat`} />
    <meta name="twitter:card" content="summary_large_image" />
  </>
);

export const HelpButton = () => (
  <button type="button" class="ghost" id="open-help">
    Instructions
  </button>
);
export const Brand = () => (
  <span class="brand">
    <ConnectorMark />
    {APP_NAME}
  </span>
);

const HELP_JS = `
(function () {
  var d = document.getElementById("help"),
    o = document.getElementById("open-help"),
    c = document.getElementById("close-help");
  if (!d || !d.showModal) {
    o.style.display = "none";
    return;
  }
  o.addEventListener("click", function () {
    d.showModal();
  });
  c.addEventListener("click", function () {
    d.close();
  });
  d.addEventListener("click", function (e) {
    if (e.target === d) d.close();
  });
})();
`;

const HelpDialog = () => (
  <>
    <dialog id="help" aria-labelledby="help-title">
      <div class="dlg-head">
        <h2 id="help-title">How it works</h2>
        <button type="button" class="ghost" id="close-help">
          Close
        </button>
      </div>
      <div class="dlg-body">
        <Help />
      </div>
    </dialog>
    <script dangerouslySetInnerHTML={{ __html: HELP_JS }} />
  </>
);

interface PageOptions {
  /** With the Instructions dialog. */
  help?: boolean;
  /** Browser code only this page needs. */
  script?: string;
  /** The page's own green top in place of the plain bar (it holds Brand and HelpButton itself). */
  hero?: Child;
  /** With the link preview tags. */
  share?: boolean;
  /** Styles only this page needs (src/styles/). */
  css?: string;
  /** The mark in the browser tab, when it isn't the connector's. */
  icon?: Child;
}

export function page(
  title: string,
  inner: Child,
  { help = false, script = "", hero, share = false, css = "", icon = <ConnectorMark /> }: PageOptions = {},
) {
  const html = (
    <html lang="en">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width,initial-scale=1" />
        <title>{title}</title>
        <link rel="icon" type="image/svg+xml" href={`data:image/svg+xml,${encodeURIComponent(render(icon))}`} />
        <meta name="theme-color" content="#1f7a5a" />
        {share ? <ShareTags /> : null}
        <style dangerouslySetInnerHTML={{ __html: PAGE_CSS + css }} />
      </head>
      <body>
        {hero ?? (
          <header class="green">
            <div class="bar">
              <Brand />
              {help ? <HelpButton /> : null}
            </div>
          </header>
        )}
        <main>{inner}</main>
        {help ? <HelpDialog /> : null}
        {script ? <script dangerouslySetInnerHTML={{ __html: script }} /> : null}
      </body>
    </html>
  );
  return new Response("<!doctype html>" + render(html), {
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-frame-options": "DENY" },
  });
}

export const GARMIN_CONSENT =
  "I understand that Garmin's terms say a Personal API key is for my own use, and that this shared service, run by the group's admin, will store my key and use it to read my Garmin data. Garmin could revoke the key.";
