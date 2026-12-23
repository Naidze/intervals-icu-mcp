// App-wide constants: name, version, URL prefix, supported MCP protocol versions.

export const APP_NAME = "intervals.icu MCP";

// Optional path prefix, for serving under e.g. https://naidzinavicius.dev/intervals-mcp via a Worker route.
// Requests with or without the prefix both work, and every link the Worker
// generates keeps the prefix the request came in with, so workers.dev URLs keep working too.
export const BASE_PATH = "/intervals-mcp";

// Watts Next's own address, where it's at the root (base path ""), and the domains that only send people there.
export const WATTS_HOST = "watts-next.cc";
export const WATTS_ALIASES = ["www.watts-next.cc", "wattsnext.cc", "www.wattsnext.cc"];
// The connector's address on that domain: the MCP endpoint itself, with its sign-in and pages below it (/mcp/join, ...).
// It's a different thing from Watts Next, which has no pages under it.
export const MCP_BASE = "/mcp";
export const MCP_URL = "https://" + WATTS_HOST + MCP_BASE;
// The logo, for MCP apps that read it from here. Claude's connector list is reported to show the domain's own favicon
// instead, as Google's favicon service has it: public/favicon.ico.
export const LOGO_URL = "https://" + WATTS_HOST + "/icon-192.png";
export const SERVER_INFO = {
  name: "intervals-icu", title: APP_NAME, version: "2.3.0",
  icons: [{ src: LOGO_URL, mimeType: "image/png", sizes: ["192x192"] }, { src: "https://" + WATTS_HOST + "/icon-512.png", mimeType: "image/png", sizes: ["512x512"] }],
};
// The domain both lived on before: Watts Next at /watts-next (and /train before that), the connector at BASE_PATH, which
// keeps working for everyone who connected there.
export const OLD_HOST = "naidzinavicius.dev";

// Newest first: initialize answers with the client's version when it's listed, otherwise the first one.
// Transport is stateless Streamable HTTP with plain JSON replies. The spec lets a server answer every POST
// with application/json and refuse GET with 405, so no SSE stream is needed while no tool sends progress
// notifications or asks the client anything mid-call.
export const SUPPORTED_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
