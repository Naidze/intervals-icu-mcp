/** The light of the Glow look: the body's, and the brighter one along its edges. */
export const LIGHT = ["#0a4dff", "#38b6ff"];

// How far the camera stands from the athlete. Shared by the studio, which draws, and the page, which lays the still
// picture where the athlete will be (places.json).
export const FOV = 26;
const HALF = Math.tan((FOV / 2) * (Math.PI / 180));
/** `cam`: what must fit, `aspect`: the picture's width / height, `scale`: the body's size (a studio's `scale`). */
export const distance = (cam, aspect, scale) =>
  Math.max(cam.h / 2 / HALF, cam.w / 2 / (HALF * aspect)) * 1.06 * scale + 34;
/** Pixels to one unit of the scene, where the athlete stands. */
export const pixels = (cam, w, h, scale) => h / (2 * HALF * distance(cam, w / h, scale));
