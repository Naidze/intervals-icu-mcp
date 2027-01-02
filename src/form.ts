// Forms people send. A body that isn't a form (scanners and scripts post anything) is the sender's mistake, not a fault
// here: it gets a plain 400, and the owner isn't told (alerts.ts).

export class BadRequest extends Error {}

export async function readForm(request: Request): Promise<FormData> {
  try {
    return await request.formData();
  } catch (e) {
    // A body in the wrong shape is a TypeError; anything else, like a connection lost half way, stays what it is.
    if (e instanceof TypeError) throw new BadRequest(e.message);
    throw e;
  }
}

/** The answer to a request that couldn't be read, or null when it was something else that failed. */
export function refused(request: Request, e: unknown): Response | null {
  if (!(e instanceof BadRequest)) return null;
  // Which address and what sent it, to tell a scanner from an app that has it wrong.
  console.log(
    `request refused: ${request.method} ${new URL(request.url).pathname.slice(0, 100)}, not a form (${(request.headers.get("content-type") || "no type").slice(0, 60)}), from ${(request.headers.get("user-agent") || "unknown").slice(0, 120)}`,
  );
  return new Response("Bad request: the form couldn't be read.", {
    status: 400,
    headers: { "cache-control": "no-store" },
  });
}
