// The answer when something failed unexpectedly, on either side.

import { render } from "./jsx.js";
import { SORRY_CSS } from "./styles/styles.gen.js";

const SorryPage = () => (
  <html lang="en">
    <head>
      <meta charset="utf-8" />
      <meta name="viewport" content="width=device-width,initial-scale=1" />
      <title>Something went wrong</title>
      <style dangerouslySetInnerHTML={{ __html: SORRY_CSS }} />
    </head>
    <body>
      <h1>Something went wrong</h1>
      <p>It's on our side, and we've been told about it. Try again in a minute.</p>
      <a href="">Try again</a>
    </body>
  </html>
);

export function sorry(request: Request) {
  const headers = { "cache-control": "no-store" };
  if (!(request.headers.get("accept") || "").includes("text/html")) {
    const error = "Something went wrong on our side. Try again in a minute.";
    return Response.json({ error }, { status: 500, headers });
  }
  return new Response("<!doctype html>" + render(<SorryPage />), {
    status: 500,
    headers: { ...headers, "content-type": "text/html; charset=utf-8" },
  });
}
