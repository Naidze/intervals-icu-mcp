/// <reference types="expo/types/metro-require" />
// A small picture of the athlete doing each exercise: the website's own files, inside the app.
const files = require.context("../../public/watts-next/athlete/stills/man", false, /\.webp$/);
const known = new Set(files.keys());
export const still = (id: string): number | null => (known.has(`./${id}.webp`) ? files(`./${id}.webp`) : null);
