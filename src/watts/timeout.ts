// Waiting for something only so long.

// A call that ran out of time.
export class TooSlow extends Error {
  [k: string]: any;
  constructor(what: string) {
    super(`${what} took too long`);
    this.timeout = true;
  }
}
export const withTimeout = (p: any, ms: number, what: string) => {
  let t: any;
  return Promise.race([
    p,
    new Promise((_, rej) => (t = setTimeout(() => rej(new TooSlow(what)), Math.max(0, ms)))),
  ]).finally(() => clearTimeout(t));
};
