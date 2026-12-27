// Headers every answer gets, on both Workers.

// Pages have their scripts and styles in them, so those are allowed; what this stops is a page loading a script from
// elsewhere, sending what's on it elsewhere, being shown inside another site, or having its links rebased.
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://watts-next.cc",
  "media-src 'self' blob:",
  // The 3D athlete's pictures are unpacked in the page.
  "connect-src 'self' blob: data:",
  "object-src 'none'",
  "base-uri 'none'",
  "frame-ancestors 'none'",
].join("; ");

export function withHeaders(res: Response): Response {
  // Not readable from here, or nothing to add to.
  if (res.status === 101 || res.status < 200) return res;
  const out = new Response(res.body, res);
  const add = (k: string, v: string) => void (out.headers.has(k) || out.headers.set(k, v));
  add("x-content-type-options", "nosniff");
  // Not "no-referrer": with it, browsers don't say where a form was sent from, and sameOrigin (util.ts) refuses it.
  add("referrer-policy", "strict-origin-when-cross-origin");
  if ((out.headers.get("content-type") || "").startsWith("text/html")) add("content-security-policy", CSP);
  return out;
}
