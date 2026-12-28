/// <reference types="expo/types/metro-require" />
// A small picture of the athlete doing each exercise: the website's own files, inside the app.
const files = {
  man: require.context("../../public/watts-next/athlete/stills/man", false, /\.webp$/),
  woman: require.context("../../public/watts-next/athlete/stills/woman", false, /\.webp$/),
};
const known = { man: new Set(files.man.keys()), woman: new Set(files.woman.keys()) };
export const still = (id: string, who: "man" | "woman" = "man"): number | null => (known[who].has(`./${id}.webp`) ? files[who](`./${id}.webp`) : null);
