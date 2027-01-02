// A browser canvas's orders, carried out by Skia: what the website's drawing of the share card and of the year's story
// (drawn.js) asks for, and no more. Skia is passed in, so the tests can use the one for browsers.
import type {
  Skia as SkiaIs,
  SkCanvas,
  SkFont,
  SkImage,
  SkPaint,
  SkParagraph,
  SkPath,
  SkPathBuilder,
  SkShader,
} from "@shopify/react-native-skia";

type SkiaApi = typeof SkiaIs;

// Skia's own numbers for these (its names can't be used without loading the native part).
const FILL = 0,
  STROKE = 1,
  CLAMP = 0,
  INTERSECT = 1,
  LINEAR = 1;
const CAPS = { butt: 0, round: 1, square: 2 },
  JOINS = { miter: 0, round: 1, bevel: 2 };
/** Wider than any line, for words that go through Skia's paragraphs. */
const WIDE = 5000;

/** #rgb, #rrggbb, rgba(r,g,b,a) or transparent → red, green, blue, alpha from 0 to 1. */
export function rgba(s: string): Float32Array {
  const n = s.startsWith("#")
    ? s.length === 4
      ? [...s.slice(1)].map((c) => parseInt(c + c, 16))
      : [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16))
    : (s.match(/[\d.]+/g) || [0, 0, 0, 0]).map(Number);
  return Float32Array.of(n[0] / 255, n[1] / 255, n[2] / 255, n[3] ?? 1);
}
type Gradient = {
  stops: [number, string][];
  shader: (g: Gradient) => SkShader;
  made?: SkShader;
  addColorStop: (at: number, color: string) => void;
};
type Ink = string | Gradient;
interface State {
  fillStyle: Ink;
  strokeStyle: Ink;
  lineWidth: number;
  lineCap: keyof typeof CAPS;
  lineJoin: keyof typeof JOINS;
  globalAlpha: number;
  font: string;
  textAlign: "left" | "right" | "center";
  letterSpacing: string;
  shadowColor: string;
  shadowBlur: number;
  shadowOffsetY: number;
}
const FRESH: State = {
  fillStyle: "#000",
  strokeStyle: "#000",
  lineWidth: 1,
  lineCap: "butt",
  lineJoin: "miter",
  globalAlpha: 1,
  font: "400 10px sans-serif",
  textAlign: "left",
  letterSpacing: "0px",
  shadowColor: "transparent",
  shadowBlur: 0,
  shadowOffsetY: 0,
};

/** The phone's own font in a weight and size; kept, because asking for it takes time. */
export type Type = (weight: number, size: number) => SkFont;
export function typeOf(Skia: SkiaApi, family: string): Type {
  const kept = new Map<string, SkFont>(),
    fonts = Skia.FontMgr.System();
  return (weight, size) => {
    const key = weight + " " + size;
    const was = kept.get(key);
    if (was) return was;
    const f = Skia.Font(fonts.matchFamilyStyle(family, { weight }), size);
    f.setSubpixel(true);
    f.setLinearMetrics(true);
    kept.set(key, f);
    return f;
  };
}

/** An SVG path, as the website's Path2D. */
export const path2D = (Skia: SkiaApi) =>
  function (this: { path: SkPath | null }, d: string) {
    this.path = Skia.Path.MakeFromSVGString(d);
  } as unknown as new (d: string) => { path: SkPath | null };

/** Something the website's code takes for a canvas of this size. What is drawn goes to `canvas`, which may be scaled. */
export function pen(Skia: SkiaApi, canvas: SkCanvas, type: Type, width: number, height: number) {
  const before: State[] = [],
    deg = 180 / Math.PI;
  let path: SkPathBuilder = Skia.PathBuilder.Make();
  const paint = (ink: Ink, style: number): SkPaint => {
    const p = Skia.Paint();
    p.setAntiAlias(true);
    p.setStyle(style);
    if (typeof ink === "string") {
      const c = rgba(ink);
      c[3] *= ctx.globalAlpha;
      p.setColor(c);
    } else {
      p.setShader((ink.made ||= ink.shader(ink)));
      p.setAlphaf(ctx.globalAlpha);
    }
    if (style === STROKE) {
      p.setStrokeWidth(ctx.lineWidth);
      p.setStrokeCap(CAPS[ctx.lineCap]);
      p.setStrokeJoin(JOINS[ctx.lineJoin]);
    }
    if ((ctx.shadowBlur || ctx.shadowOffsetY) && ctx.shadowColor !== "transparent")
      p.setImageFilter(
        Skia.ImageFilter.MakeDropShadow(
          0,
          ctx.shadowOffsetY,
          ctx.shadowBlur / 2,
          ctx.shadowBlur / 2,
          rgba(ctx.shadowColor),
        ),
      );
    return p;
  };
  const gradient = (shader: Gradient["shader"]): Gradient => ({
    stops: [],
    shader,
    addColorStop(at, color) {
      this.stops.push([at, color]);
      this.made = undefined;
    },
  });
  const colors = (g: Gradient) => [g.stops.map((s) => rgba(s[1])), g.stops.map((s) => s[0])] as const;

  // Words: letter by letter when they stand apart. What the font doesn't have (an emoji in a title) goes through a
  // paragraph, which looks for a font that does.
  const face = () => {
    const [, weight, size] = ctx.font.match(/^(\d+) ([\d.]+)px/) || ["", "400", "10"];
    return { weight: Number(weight), size: Number(size), font: type(Number(weight), Number(size)) };
  };
  const paragraph = (text: string, p?: SkPaint): SkParagraph | null => {
    const { weight, size, font } = face();
    if (font.getGlyphIDs(text).every((g) => g)) return null;
    const b = Skia.ParagraphBuilder.Make({}),
      style = { fontSize: size, fontStyle: { weight }, color: Float32Array.of(0, 0, 0, 1) };
    const made = (p ? b.pushStyle(style, p) : b.pushStyle(style)).addText(text).build();
    made.layout(WIDE);
    return made;
  };
  const measure = (text: string) => {
    const wide = paragraph(text)?.getLongestLine() ?? face().font.getTextWidth(text);
    return wide + [...text].length * parseFloat(ctx.letterSpacing);
  };

  const oval = (x: number, y: number, r: number) => Skia.XYWHRect(x - r, y - r, 2 * r, 2 * r);
  const ctx = {
    ...FRESH,
    textBaseline: "alphabetic",
    save() {
      const now = {} as any;
      for (const k in FRESH) now[k] = (ctx as any)[k];
      before.push(now);
      canvas.save();
    },
    restore() {
      const was = before.pop();
      if (!was) return;
      Object.assign(ctx, was);
      canvas.restore();
    },
    translate: (x: number, y: number) => void canvas.translate(x, y),
    scale: (x: number, y: number) => void canvas.scale(x, y),
    /** The website's code only sets the size of the picture with it, and that's the scale `canvas` has. */
    setTransform() {},
    beginPath() {
      path = Skia.PathBuilder.Make();
    },
    moveTo: (x: number, y: number) => void path.moveTo(x, y),
    lineTo: (x: number, y: number) => void path.lineTo(x, y),
    arcTo: (x1: number, y1: number, x2: number, y2: number, r: number) => void path.arcToTangent(x1, y1, x2, y2, r),
    bezierCurveTo: (a: number, b: number, c: number, d: number, x: number, y: number) =>
      void path.cubicTo(a, b, c, d, x, y),
    arc(x: number, y: number, r: number, from: number, to: number, back = false) {
      const full = 2 * Math.PI,
        turn = to - from;
      if (Math.abs(turn) >= full) return void path.addOval(oval(x, y, r));
      path.arcToOval(
        oval(x, y, r),
        from * deg,
        (back ? (turn > 0 ? turn - full : turn) : turn < 0 ? turn + full : turn) * deg,
        false,
      );
    },
    rect: (x: number, y: number, w: number, h: number) => void path.addRect(Skia.XYWHRect(x, y, w, h)),
    closePath: () => void path.close(),
    clip: () => canvas.clipPath(path.build(), INTERSECT, true),
    fill: () => canvas.drawPath(path.build(), paint(ctx.fillStyle, FILL)),
    stroke(shape?: { path: SkPath | null }) {
      const p = shape ? shape.path : path.build();
      if (p) canvas.drawPath(p, paint(ctx.strokeStyle, STROKE));
    },
    fillRect: (x: number, y: number, w: number, h: number) =>
      canvas.drawRect(Skia.XYWHRect(x, y, w, h), paint(ctx.fillStyle, FILL)),
    drawImage(image: SkImage, x: number, y: number, w: number, h: number) {
      canvas.drawImageRectOptions(
        image,
        Skia.XYWHRect(0, 0, image.width(), image.height()),
        Skia.XYWHRect(x, y, w, h),
        LINEAR,
        LINEAR,
        paint("#000", FILL),
      );
    },
    createLinearGradient: (x0: number, y0: number, x1: number, y1: number) =>
      gradient((g) => Skia.Shader.MakeLinearGradient({ x: x0, y: y0 }, { x: x1, y: y1 }, ...both(colors(g)), CLAMP)),
    /** From the middle outwards. */
    createRadialGradient: (x: number, y: number, _r0: number, _x1: number, _y1: number, r: number) =>
      gradient((g) => Skia.Shader.MakeRadialGradient({ x, y }, r, ...both(colors(g)), CLAMP)),
    measureText: (text: unknown) => ({ width: measure(String(text)) }),
    fillText(what: unknown, x: number, y: number) {
      const text = String(what); // a canvas takes numbers too
      const p = paint(ctx.fillStyle, FILL),
        apart = parseFloat(ctx.letterSpacing);
      if (ctx.textAlign !== "left") x -= measure(text) / (ctx.textAlign === "center" ? 2 : 1);
      const other = paragraph(text, p);
      if (other) return other.paint(canvas, x, y - (other.getLineMetrics()[0]?.baseline || 0));
      const { font } = face();
      if (!apart) return canvas.drawText(text, x, y, p, font);
      for (const letter of text) {
        canvas.drawText(letter, x, y, p, font);
        x += font.getTextWidth(letter) + apart;
      }
    },
  };
  return { width, height, getContext: (_: string) => ctx };
}
const both = (c: readonly [Float32Array[], number[]]) => [c[0], c[1]] as [Float32Array[], number[]];
