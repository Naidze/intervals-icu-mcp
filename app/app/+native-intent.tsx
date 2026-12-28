// Links that open the app. Coming back from the sign-in and from Garmin is handled where it started (lib/browser.ts); a
// link like that from anywhere else does nothing.
export const redirectSystemPath = ({ path }: { path: string; initial: boolean }) => (/^(wattsnext:)?\/*(signin|garmin)\b/.test(path) ? "/" : path);
