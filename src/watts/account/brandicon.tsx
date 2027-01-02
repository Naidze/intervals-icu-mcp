// The sign in front of each connection in "Devices and apps" (devicescard.tsx): a line drawing of the brand's logo, in the
// text's own colour. A brand without one shows its first letter.
//
// Drawings from Arcticons (https://github.com/Arcticons-Team/Arcticons), CC BY-SA 4.0, credited on the card; here with thicker
// lines. Wahoo's is a word, too small to read here. Garmin is a plain watch of our own on purpose: Garmin's picture may
// not be recoloured to match the others (garmincard.tsx shows it as it is).

import { render, type Child } from "../../jsx.js";

const SHAPES: Record<string, Child> = {
  garmin: (
    <>
      <rect x="13" y="13" width="22" height="22" rx="7" />
      <path d="M17 13l1.5-8h11l1.5 8M17 35l1.5 8h11l1.5-8M24 19v5.5l3.5 2.5" />
    </>
  ),
  zwift: (
    <path d="M10.952 6.776a5.452 5.452 0 0 0 0 10.905h4.258L6.245 33.019a5.452 5.452 0 0 0 4.707 8.204h22.524a5.452 5.452 0 1 0 0-10.905H28.74L42.5 6.776Z" />
  ),
  coros: (
    <>
      <path d="M39.096 12.644L26.364 5.5l-12.02 7.57l-.512 14.289" />
      <path d="m27.247 11.62l10.966 7.456v15.825L27.418 42.5" />
      <path d="m33.94 31.713l-12.36 6.689l-12.334-7.315l-.342-15.227" />
    </>
  ),
  suunto: <path d="M24 11L4.5 37h39z" />,
  polar: (
    <path d="M24 2.5A21.5 21.5 0 0 0 4.975 14H26a2.5 2.5 0 0 1 0 5H3.115a21.5 21.5 0 0 0-.615 5c0 11.874 9.626 21.5 21.5 21.5S45.5 35.874 45.5 24S35.874 2.5 24 2.5" />
  ),
  zepp: <path d="M39.875 5.5H8.13c1.264 7.02 2.363 15.061 21.027 18.679C19.278 26.976 7.84 29.837 8.13 42.5h31.743" />,
  hevy: (
    <path d="M30.48 29.447V36.5a2.767 2.767 0 0 0 3.53 2.66l6.525-1.87a3.7 3.7 0 0 0 2.683-3.391c.12-2.681.282-6.884.282-10.187c0-3.133-.182-6.489-.33-8.698a3.71 3.71 0 0 0-2.519-3.27l-7.432-2.5a2.424 2.424 0 0 0-3.197 2.298v4.524a7.65 7.65 0 0 1-3.624 6.505l-4.796 2.97a7.65 7.65 0 0 0-3.624 6.505v4.047a2.767 2.767 0 0 1-3.65 2.623l-6.98-2.348a3.71 3.71 0 0 1-2.518-3.27c-.148-2.209-.33-5.565-.33-8.698c0-3.303.161-7.506.282-10.187a3.7 3.7 0 0 1 2.683-3.392l6.962-1.995a2.424 2.424 0 0 1 3.092 2.33v7.509" />
  ),
  oura: (
    <>
      <circle cx="24" cy="27" r="16.5" />
      <path d="M16.217 4.5h15.566" />
    </>
  ),
  whoop: (
    <>
      <circle cx="24" cy="24" r="21.5" />
      <path d="m16.47 26.68l-3.71-11.047m5.62 16.735L24 15.633m1.91 5.687l3.71 11.047l5.62-16.735" />
    </>
  ),
  google: (
    <>
      <path d="M38.66 40.3c4.065-3.752 6.41-9.264 6.41-15.811c0-1.525-.137-2.99-.39-4.398H24.43v8.326H36c-.507 2.678-2.032 4.945-4.319 6.47M5.236 33.656C8.774 40.672 16.026 45.5 24.43 45.5c5.805 0 10.672-1.915 14.23-5.2l-6.979-5.413c-1.915 1.29-4.358 2.072-7.251 2.072c-5.59 0-10.34-3.773-12.04-8.854M5.236 14.364C3.771 17.257 2.93 20.521 2.93 24s.84 6.743 2.306 9.636l5.57-4.34l1.584-1.211c-.43-1.29-.684-2.658-.684-4.085s.254-2.795.684-4.085" />
      <path d="M24.43 11.06c3.166 0 5.98 1.095 8.229 3.206l6.156-6.156C35.082 4.63 30.235 2.5 24.43 2.5c-8.405 0-15.656 4.828-19.194 11.864l7.154 5.551c1.7-5.082 6.45-8.854 12.04-8.854Z" />
    </>
  ),
  strava: <path d="M31.016 26.855L19.839 4.5L8.661 26.855m14.033 0L31.016 43.5l8.323-16.645" />,
  "TrainingPeaks Virtual": (
    <>
      <circle cx="24" cy="24" r="21.5" />
      <path d="M11.664 14.679h12.35m-9.346 18.642l3.287-18.642m6.081 18.642l3.287-18.642h6.058a5.116 5.116 0 0 1 5.183 6.292a7.796 7.796 0 0 1-7.401 6.291h-6.059" />
    </>
  ),
};

const Drawing = ({ id, name }: { id?: string; name: string }) => (
  <svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
    {SHAPES[id || name]}
  </svg>
);
const drawn = ({ id, name }: { id?: string; name: string }) => Object.hasOwn(SHAPES, id || name);

/** The drawing as SVG text for the phone app, or null for a brand without one. */
export const brandDrawing = (brand: { id?: string; name: string }) =>
  drawn(brand) ? render(<Drawing {...brand} />) : null;
/** id: the brand's (devices.ts), or nothing for an app that sends its own files; name is what the row says. */
export const BrandIcon = (brand: { id?: string; name: string }) => (
  <i class="brandic" aria-hidden="true">
    {drawn(brand) ? <Drawing {...brand} /> : brand.name.slice(0, 1).toUpperCase()}
  </i>
);
