// Skeletons: grey shapes where the content will be, while the rider waits. Two uses:
//   - moving to a page the phone holds no copy of (pagecache.ts): skel.js (skel/client.js) puts that page's shape on
//     screen at once, as this phone last showed it, or as in the demo (skel/shapes.json, `npm run skeletons`)
//   - a page that shows before all its data is in: Readiness waiting for its data, Today during the day's first update
// Only for content on its way. Work the rider asked for (forms) has the loading screen instead (BUSY_JS, live.ts).

import { SKEL_V } from "./skel/skel.gen.js";

export const skelSrc = (base: string) => `${base}/skel.js?v=${SKEL_V}`;

const bar = (w: string, h = 14) => `<span class="sk" style="width:${w};height:${h}px"></span>`;
const hidden = (inner: string) => `<div class="skw" aria-hidden="true">${inner}</div>`;
/** What Readiness is missing until its data comes, under its title (filled in by skel.js). */
export const garminSkeleton = '<div class="skw" data-skel="readiness" aria-hidden="true"></div>';
/** Today's readiness ring, its line of text, the compact stats and the coach's note, until the first update is done. */
export const ringSkeleton = '<span class="sk sk-ring skw" aria-hidden="true"></span>';
export const leadSkeleton = hidden(bar("100%"));
export const miniSkeleton = `<div class="rmini skw" aria-hidden="true">${Array.from({ length: 6 }, () => `<a>${bar("66%", 9)}<div>${bar("44%", 13)}${bar("40%", 13)}</div></a>`).join("")}</div>`;
export const noteSkeleton = `<div class="cnote skw" aria-hidden="true"><i>C</i><div><p>${["92%", "97%", "88%", "95%", "70%"].map((w) => bar(w)).join("")}</p>${bar("112px", 12)}</div></div>`;
