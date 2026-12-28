// Links that open the app. Coming back from the sign-in is handled where it started (lib/session.tsx).
export const redirectSystemPath = ({ path }: { path: string; initial: boolean }) => (/^(wattsnext:)?\/*signin/.test(path) ? "/" : path);
