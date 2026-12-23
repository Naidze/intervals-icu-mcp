// The answer when something failed unexpectedly, on either side.
export function sorry(request: Request) {
  const headers = { "cache-control": "no-store" }, text = "Something went wrong on our side. Try again in a minute.";
  if (!(request.headers.get("accept") || "").includes("text/html")) return Response.json({ error: text }, { status: 500, headers });
  return new Response(
    `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Something went wrong</title>
<style>:root{color-scheme:light dark}body{font:17px/1.5 system-ui,sans-serif;max-width:26em;margin:20vh auto 0;padding:0 24px}h1{font-size:28px;line-height:1.2;margin:0 0 8px}p{margin:0 0 24px}a{color:light-dark(#1f7a5a,#5fcfa0)}</style>
<h1>Something went wrong</h1><p>It's on our side, and we've been told about it. Try again in a minute.</p><a href="">Try again</a></html>`,
    { status: 500, headers: { ...headers, "content-type": "text/html; charset=utf-8" } }
  );
}
