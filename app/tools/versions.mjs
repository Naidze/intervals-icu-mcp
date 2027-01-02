// Are all native packages, also the ones others bring along, at the versions this Expo SDK is made for? The types and
// the bundle don't notice when they aren't, only the long Android and iPhone builds do.
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(new URL("../package.json", import.meta.url)),
  { satisfies } = require("semver");
const read = (path) => JSON.parse(readFileSync(new URL(`../node_modules/${path}`, import.meta.url), "utf8"));
const wrong = Object.entries(read("expo/bundledNativeModules.json"))
  .filter(([name]) => existsSync(new URL(`../node_modules/${name}/package.json`, import.meta.url)))
  .map(([name, wanted]) => ({ name, wanted, has: read(`${name}/package.json`).version }))
  .filter((x) => !satisfies(x.has, x.wanted));
for (const x of wrong) console.error(`${x.name} is ${x.has}, this Expo SDK wants ${x.wanted}`);
process.exit(wrong.length ? 1 : 0);
