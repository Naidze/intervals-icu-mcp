// What the connector and Watts Next ask of each other: all of it, and nothing else. Neither side imports the other or
// knows its keys (a test checks it); each reaches the other through env.MCP or env.WATTS.
//
// As two Workers these are service bindings (free, and not reachable from the internet): the classes in src/workers/.
// As one Worker, in previews and in tests, joined() in src/index.ts puts the same thing there without a network.
//
// - Sign-ins (signedIn): both use the same Intervals.icu app, and Intervals.icu keeps one token per app and athlete, so
//   a sign-in on one side ends the token the other side holds. This link stays: one app is enough.
// - The coach's tools (rpc): the coach is a client of the MCP (src/watts/coach/coachtools.ts).
// - What was shared before they were separated, copied over once per person (member). Garmin keys are the connector's
//   only: one that's still in Watts Next goes there (keepGarminKey, or garminKey when the connector asks first).
// - The two weeks before a rider signed in at Garmin, read once with that key (garminPast).
// - The owner's switch for the connector's Garmin keys (garminOff), which is in Watts Next's Settings.
//
// Credentials cross in the clear, never as stored: each side encrypts with its own CREDENTIALS_KEY.

/** The connector, as Watts Next sees it. */
export interface McpLink {
  /** Someone signed in to Watts Next: their new token, for their member record if they have one. True for a member. */
  signedIn(athleteId: string, accessToken: string, scope: string): Promise<boolean>;
  /** One MCP message, answered with this rider's own access. */
  rpc(message: any, who: { cred: any; garmin: any }): Promise<any>;
  /** What a member's record holds, for the one-time copy. */
  member(athleteId: string): Promise<any | null>;
  /** A Garmin key that leaves Watts Next: kept on their member record, if they have one that never took it over. */
  keepGarminKey(athleteId: string, theirs: { garminKey: string; garminSavedAt?: string }): Promise<void>;
  /** Their last days at Garmin, read with the key they gave the connector (src/garmin/past.ts). Null without a key that works. */
  garminPast(athleteId: string, oldest: string, newest: string): Promise<Record<string, any> | null>;
  /** To pick the owner's account from in Settings when OWNER_ATHLETE_ID isn't set. */
  members(): Promise<{ id: string; name: string }[]>;
  /** A connector request that came in at Watts Next's Worker. Only on a real binding. */
  fetch?(request: Request): Promise<Response>;
}

/** Watts Next, as the connector sees it. */
export interface WattsLink {
  signedIn(athleteId: string, accessToken: string, scope: string): Promise<void>;
  /** The Garmin key a rider saved in Watts Next, for the one-time copy. */
  garminKey(athleteId: string): Promise<{ garminKey: string; garminSavedAt?: string } | null>;
  /** Whether the owner switched riders' Garmin keys off, and this athlete ("" for anyone) isn't the owner. */
  garminOff(athleteId: string): Promise<boolean>;
  /** A Watts Next sign-in that Intervals.icu sent to the connector's callback. */
  finishSignIn(done: any): Promise<Response>;
  /** Something failed in the connector: the owner hears of it (src/watts/messages/alerts.ts). */
  report(what: string, message: string): Promise<void>;
  /** Open stored values of member records from when both sides had one CREDENTIALS_KEY (handover in src/connector/users.ts). Null
   *  for one it can't open. */
  open(sealed: string[]): Promise<(string | null)[]>;
  /** A Watts Next request that came in at the connector's Worker. Only on a real binding. */
  fetch?(request: Request): Promise<Response>;
}
