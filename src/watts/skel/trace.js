// A page's skeleton, taken from the page itself: one shape for every line of text, card, chart, button and divider on
// the first screen, where it really is. Used in the browser (client.js) and by scripts/build-skeletons.mjs.

/** Kinds of shape: a line of text, a block (chart, picture, bar), an outlined card or button, a divider, a button in a strong color. */
export const TEXT = 0,
  BLOCK = 1,
  CARD = 2,
  LINE = 3,
  FILL = 4;
const MAX = 170;
const SKIP = /^(SCRIPT|STYLE|TEMPLATE|OPTION|DATALIST|NOSCRIPT)$/,
  MEDIA = /^(svg|IMG|CANVAS|VIDEO)$/i,
  FIELD = /^(TEXTAREA|SELECT|METER|PROGRESS)$/;
const seen = (color) => color && color !== "transparent" && !/(,\s*0(\.0\d*)?|\/\s*0(\.0\d*)?)\)$/.test(color);
// How light a color is, 0 to 255 ("rgb(1, 2, 3)" or "color(srgb 0.1 0.2 0.3)").
const light = (color) => {
  const [r, g, b] = (color.match(/[\d.]+/g) || []).map(Number),
    l = 0.3 * r + 0.6 * g + 0.1 * b;
  return color.startsWith("color(") ? l * 255 : l;
};

/** { w: the content's width, h: the screen's height, c: where the title block ends, f: where the part at the bottom of
 *  the screen starts (the coach's message box), r: [kind, x, y, w, h, radius, ...] }. A page scrolled down is taken as seen. */
export function trace(main) {
  const cs = getComputedStyle(main),
    m = main.getBoundingClientRect(),
    r = [];
  const X = m.left + parseFloat(cs.paddingLeft),
    Y = m.top + scrollY + parseFloat(cs.paddingTop),
    limit = innerHeight,
    page = getComputedStyle(document.body).backgroundColor;
  const add = (k, x, y, w, h, rad = 0) => {
    if (y < Y) ((h += y - Y), (y = Y));
    if (r.length < MAX * 6 && w >= 1 && h >= 1)
      r.push(
        k,
        Math.round(x - X),
        Math.round(y - Y),
        Math.round(w),
        Math.round(h),
        Math.round(Math.min(rad, w / 2, h / 2)),
      );
  };
  // Words of one line that sit close together are one bar.
  const text = (t, size, clip) => {
    const x = Math.max(t.left, clip[0]),
      w = Math.min(t.right, clip[1]) - x,
      h = Math.max(6, size * 0.7),
      y = t.top + (t.height - h) / 2,
      n = r.length - 6;
    if (w < 2 || t.top > limit) return;
    const gap = Math.round(x - X) - (r[n + 1] + r[n + 3]);
    if (n >= 0 && r[n] === TEXT && Math.abs(r[n + 2] - Math.round(y - Y)) < 4 && gap > -4 && gap < 9)
      r[n + 3] = Math.round(x + w - X) - r[n + 1];
    else add(TEXT, x, y, w, h, 5);
  };
  const walk = (el, clip) => {
    // Of a closed section only its heading shows.
    const nodes = el.tagName === "DETAILS" && !el.open ? el.querySelectorAll(":scope > summary") : el.childNodes;
    for (const n of nodes) {
      if (n.nodeType === 3) {
        if (!n.data.trim()) continue;
        const range = document.createRange(),
          size = parseFloat(getComputedStyle(el).fontSize);
        range.selectNodeContents(n);
        for (const t of range.getClientRects()) text(t, size, clip);
        continue;
      }
      if (n.nodeType !== 1 || SKIP.test(n.tagName) || n.classList.contains("sr")) continue;
      const s = getComputedStyle(n);
      if (s.display === "none" || s.visibility === "hidden" || +s.opacity < 0.05 || s.position === "fixed") continue;
      const b = n.getBoundingClientRect(),
        x = Math.max(b.left, clip[0]),
        w = Math.min(b.right, clip[1]) - x;
      if (s.display !== "contents" && b.height > 0 && (b.top > limit || w < 1)) continue;
      const rad = /%/.test(s.borderTopLeftRadius)
        ? (parseFloat(s.borderTopLeftRadius) / 100) * b.width
        : parseFloat(s.borderTopLeftRadius) || 0;
      if (MEDIA.test(n.tagName)) {
        // A chart: only the part that is drawn on.
        const g = b.width > 60 && n.getBBox && n.getBBox(),
          t = g && n.getScreenCTM();
        if (g && g.height && t) {
          const y = Math.max(b.top, t.f + g.y * t.d),
            end = Math.min(b.bottom, t.f + (g.y + g.height) * t.d);
          add(BLOCK, x, y, w, end - y, w >= innerWidth - 2 ? 0 : 10);
        } else add(BLOCK, x, b.top, w, b.height, b.width <= 32 ? 5 : 10);
        continue;
      }
      if (n.tagName === "INPUT" && n.type === "range") {
        add(BLOCK, x, b.top + b.height / 2 - 4, w, 8, 4);
        continue;
      }
      if (n.type === "radio" || n.type === "checkbox") {
        add(BLOCK, x, b.top, w, b.height, b.height / 2);
        continue;
      }
      if (n.tagName === "INPUT" || FIELD.test(n.tagName)) {
        if (seen(s.borderTopColor) && parseFloat(s.borderTopWidth) > 0) add(CARD, x, b.top, w, b.height, rad);
        const words = n.selectedOptions ? n.selectedOptions[0]?.text : n.value || n.placeholder;
        if (words) add(TEXT, x + 14, b.top + Math.min(b.height / 2, 22) - 5, Math.min(w - 40, words.length * 7), 10, 5);
        continue;
      }
      if (Math.abs(b.width - b.height) <= 2 && b.width >= 10 && rad >= b.width / 2 - 1) {
        add(BLOCK, x, b.top, w, b.height, rad);
        continue;
      }
      const side = (k) =>
        parseFloat(s["border" + k + "Width"]) > 0 &&
        s["border" + k + "Style"] !== "none" &&
        seen(s["border" + k + "Color"]);
      const top = side("Top"),
        bottom = side("Bottom"),
        filled =
          (seen(s.backgroundColor) && Math.abs(light(s.backgroundColor) - light(page)) >= 1) ||
          s.backgroundImage !== "none";
      if (filled || (top && bottom && side("Left"))) {
        if (n.childElementCount || n.textContent.trim())
          add(
            seen(s.backgroundColor) && Math.abs(light(s.backgroundColor) - light(page)) > 70 ? FILL : CARD,
            x,
            b.top,
            w,
            b.height,
            rad,
          );
        else add(b.height <= 2 ? LINE : BLOCK, x, b.top, w, b.height, rad);
      } else {
        if (top) add(LINE, x, b.top, w, 1);
        if (bottom && b.bottom < limit) add(LINE, x, b.bottom - 1, w, 1);
      }
      walk(n, s.overflowX === "visible" ? clip : [Math.max(clip[0], b.left), Math.min(clip[1], b.right)]);
    }
  };
  walk(main, [0, document.documentElement.clientWidth]);
  const hero = main.querySelector(".hero"),
    foot = main.querySelector(".composer");
  const at = (y) => Math.round(y - Y);
  return {
    w: Math.round(m.width - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)),
    h: innerHeight,
    c: hero ? at(hero.getBoundingClientRect().bottom) : 0,
    f: foot ? at(foot.getBoundingClientRect().top) : 0,
    r,
  };
}
