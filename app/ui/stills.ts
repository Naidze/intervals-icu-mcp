/// <reference types="expo/types/metro-require" />
// A small picture of the athlete doing each exercise: the website's own files, inside the app.
const files = {
  man: require.context("../../public/watts-next/athlete/stills/man", false, /\.webp$/),
  woman: require.context("../../public/watts-next/athlete/stills/woman", false, /\.webp$/),
};
const known = { man: new Set(files.man.keys()), woman: new Set(files.woman.keys()) };
/** The athlete in the other looks, to pick from in the settings. */
export const LOOK_PICS = {
  man: {
    muscles: require("../../public/watts-next/athlete/looks/man-muscles.webp"),
    glow: require("../../public/watts-next/athlete/looks/man-glow.webp"),
  },
  woman: {
    muscles: require("../../public/watts-next/athlete/looks/woman-muscles.webp"),
    glow: require("../../public/watts-next/athlete/looks/woman-glow.webp"),
  },
};
export const still = (id: string, who: "man" | "woman" = "man"): number | null =>
  known[who].has(`./${id}.webp`) ? files[who](`./${id}.webp`) : null;
