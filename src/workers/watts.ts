// Watts Next's Worker (wrangler.toml, "watts-next"): the app, and what the connector's Worker may ask of it. The class is
// for Workers that bind to it by name; it has no address on the internet.

import { WorkerEntrypoint } from "cloudflare:workers";
import { wattsLink } from "../bridge/watts.js";
import type { WattsLink as Link } from "../bridge/links.js";
import { wattsRoute } from "../address.js";
import app, { joined } from "../index.js";
import type { Env } from "../types.js";

export default app;

export class WattsLink extends WorkerEntrypoint<Env> implements Link {
  private get link() {
    return wattsLink(joined(this.env, this.ctx), this.ctx);
  }
  // From the connector's Worker. One of its own requests comes here only until it's switched on: answered in this Worker,
  // never passed back.
  fetch(request: Request) {
    return app.fetch(request, wattsRoute(request, this.env) ? this.env : { ...this.env, MCP: undefined }, this.ctx);
  }
  signedIn(athleteId: string, accessToken: string, scope: string) {
    return this.link.signedIn(athleteId, accessToken, scope);
  }
  garminKey(athleteId: string) {
    return this.link.garminKey(athleteId);
  }
  garminOff(athleteId: string) {
    return this.link.garminOff(athleteId);
  }
  finishSignIn(done: any) {
    return this.link.finishSignIn(done);
  }
  report(what: string, message: string) {
    return this.link.report(what, message);
  }
  open(sealed: string[]) {
    return this.link.open(sealed);
  }
}
