// The story player of "Your 2026" (year.tsx), as the page's script: asks for the cards, draws the one you're on and
// goes on at a tap, a swipe or an arrow key. Everything is drawn on one canvas in units of 1080×1920, so the picture
// that is saved or shared is the card on screen, at the end of its animation.

import { LOGO_JS } from "../ui/logo.js";

// Signs for the rider types, as paths of a 24×24 icon drawn with a line.
const GLYPHS: Record<string, string> = {
  bag: "M4 8.5h16V19H4zM9 8.5V5h6v3.5M4 13h16",
  peak: "M2 20L9 6l4.5 8L16 10l6 10z",
  road: "M8 21L10.5 3M16 21L13.5 3M12 5.5v2M12 11v2.500M12 17v3",
  home: "M3 11.500L12 4l9 7.500M6 9.500V20h12V9.5",
  target: "M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8M12 11.900v.2",
  gauge: "M4 17a9 9 0 1 1 16 0M12 14l4.5-5",
  bolt: "M13 2L5 13.500h6L10 22l9-12h-6.500z",
  pulse: "M2.5 12H7l2.5-6.5 5 13L17 12h4.5",
  rings: "M8.5 7a5 5 0 1 0 0 10a5 5 0 1 0 0-10M15.5 7a5 5 0 1 0 0 10a5 5 0 1 0 0-10",
  bell: "M8 12h8M7 6.500v11M17 6.500v11M3.5 9.300v5.400M20.5 9.300v5.4",
  star: "M12 3l2.7 5.8 6.3.8-4.6 4.4 1.2 6.200L12 17.1 6.4 20.200l1.2-6.200L3 9.600l6.3-.8z",
  metro: "M9 3h6l4 18H5zM12 16l3.2-8M6.5 16h11",
  sprout: "M12 21v-9M12 12c0-4.5-3-7-8-7 0 4.5 3 7 8 7M12 14.500c0-3.5 3-6 8-6 0 3.5-3 6-8 6",
  wheel: "M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M12 3v18M3 12h18M5.6 5.600l12.8 12.800M18.4 5.600L5.6 18.4",
  run: "M15.5 2.900a1.3 1.3 0 1 0 0 2.600a1.3 1.3 0 1 0 0-2.600M13 8l-2 5.2 3.6 3-.8 5M12.7 7.800L8.8 8.4 7 11.400M13.5 8.300l2.3 3 3.2.4M10.7 13.900L9 17.500l-4.6.3",
};

/** Drawing a card, for the page's script and for the app (app/tools/drawn.mjs). It reads c (what is drawn on), cv (the
 *  page's canvas, for wait), year and still (no moving pictures). */
export const YEAR_DRAW_JS = `
var FONT = 'system-ui,-apple-system,"Segoe UI",Roboto,sans-serif',
  P = 90,
  W = 900,
  G = ${JSON.stringify(GLYPHS)};
var Z = ["#fff", "#9aa3a6", "#5b8ff0", "#4cb977", "#e9c03f", "#f39447", "#e9594f", "#b56ad8"];
// bg: top and bottom of the card. ink: words. mute: quieter words. dim: the parts of a picture that aren't lit.
var LOOK = {
  night: {
    bg: ["#2a3336", "#101415"],
    ink: "#f4f6f5",
    mute: "#a9b2b0",
    dim: "rgba(255,255,255,.13)",
    a: "#5b8ff0",
    b: "#4cb977",
    c: "#e9c03f",
  },
  blue: { bg: ["#4080ea", "#1a3f92"], ink: "#fff", mute: "#dbe6fd", dim: "rgba(255,255,255,.25)", a: "#fff" },
  yellow: { bg: ["#ffdc63", "#eab02d"], ink: "#1c1a10", mute: "#54470f", dim: "rgba(60,45,0,.17)", a: "#1c1a10" },
  violet: { bg: ["#6d49b8", "#251642"], ink: "#fff", mute: "#ddd0f6", dim: "rgba(255,255,255,.16)", a: "#ffd34d" },
  teal: { bg: ["#168390", "#07373f"], ink: "#fff", mute: "#c4e6ea", dim: "rgba(255,255,255,.2)", a: "#7df0d2" },
  orange: { bg: ["#d9581f", "#872c0d"], ink: "#fff", mute: "#ffe0d1", dim: "rgba(255,255,255,.22)", a: "#fff" },
  plum: { bg: ["#a83a68", "#481432"], ink: "#fff", mute: "#f9d5e3", dim: "rgba(255,255,255,.4)", a: "#fff" },
  green: { bg: ["#1f8260", "#0c3b2b"], ink: "#fff", mute: "#cfe9dd", dim: "rgba(255,255,255,.2)", a: "#ffd34d" },
};
function f(w, s) {
  c.font = w + " " + s + "px " + FONT;
}
function cl(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}
// How far a part that moves between a and b (of the card's own time, 0-1) is, slowing down at its end.
function part(t, a, b) {
  return 1 - Math.pow(1 - cl((t - a) / (b - a)), 3);
}
function nf(v, dec) {
  return v.toLocaleString("en-GB", { minimumFractionDigits: dec || 0, maximumFractionDigits: dec || 0 });
}
function wrap(t, max) {
  var w = t.split(" "),
    o = [],
    l = "";
  w.forEach(function (x) {
    var s = l ? l + " " + x : x;
    if (l && c.measureText(s).width > max) {
      o.push(l);
      l = x;
    } else l = s;
  });
  o.push(l);
  return o;
}
function rr(c, x, y, w, h, r) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}
function maxOf(a) {
  return Math.max.apply(null, a) || 1;
}
// Words that come up into their place. k: 0-1. Returns the next line's y.
function words(t, x, y, k, col, w, s, lh, max) {
  f(w, s);
  c.save();
  c.globalAlpha = k;
  c.fillStyle = col;
  var l = wrap(t, max || W);
  l.forEach(function (q, i) {
    c.fillText(q, x, y + i * lh + (1 - k) * 36);
  });
  c.restore();
  return y + l.length * lh;
}
${LOGO_JS}
function glyph(name, cx, cy, s, col) {
  c.save();
  c.translate(cx - s / 2, cy - s / 2);
  c.scale(s / 24, s / 24);
  c.strokeStyle = col;
  c.lineWidth = 1.9;
  c.lineCap = c.lineJoin = "round";
  c.stroke(new Path2D(G[name] || G.star));
  c.restore();
}
// The year as a ring: a ray for each week, January at the top, as long as its hours. Its colours go from easy to hard.
function ring(d, cx, cy, r, len, t, L, one) {
  var n = d.length,
    m = maxOf(d),
    w = ((2 * Math.PI * r) / n) * 0.62;
  c.save();
  c.lineCap = "round";
  c.lineWidth = w;
  d.forEach(function (v, i) {
    var k = part(t, (i / n) * 0.6, (i / n) * 0.6 + 0.4),
      a = ((i + 0.5) / n) * 2 * Math.PI - Math.PI / 2,
      h = v ? (0.12 + (0.88 * v) / m) * len * k : 0,
      q = v / m;
    c.strokeStyle = !v ? L.dim : one || Z[q < 0.2 ? 2 : q < 0.45 ? 3 : q < 0.65 ? 4 : q < 0.85 ? 5 : 6];
    c.beginPath();
    c.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    c.lineTo(cx + Math.cos(a) * (r + h + 0.1), cy + Math.sin(a) * (r + h + 0.1));
    c.stroke();
  });
  c.restore();
}
// The pictures. Each fills the box x, y, w, h; t is the card's time.
var ART = {
  weeks: function (D, L, x, y, w, h, t) {
    var d = D.weeks,
      n = d.length,
      m = maxOf(
        d.map(function (v) {
          return v[0] + v[1] + v[2];
        }),
      ),
      b = w / n;
    h -= 70;
    d.forEach(function (v, i) {
      var k = part(t, 0.15 + (i / n) * 0.45, 0.5 + (i / n) * 0.45),
        yy = y + h,
        any = v[0] + v[1] + v[2];
      if (!any) {
        c.fillStyle = L.dim;
        c.fillRect(x + i * b + b * 0.14, yy - 5, b * 0.72, 5);
        return;
      }
      c.save();
      rr(c, x + i * b + b * 0.14, yy - (any / m) * h * k, b * 0.72, (any / m) * h * k, 5);
      c.clip();
      [L.a, L.b, L.c].forEach(function (col, j) {
        var q = (v[j] / m) * h * k;
        c.fillStyle = col;
        c.fillRect(x + i * b, yy - q, b, q + 1);
        yy -= q;
      });
      c.restore();
    });
    if (D.legend.length > 1) {
      var lx = x,
        cols = { Rides: L.a, Runs: L.b, "Everything else": L.c };
      f(500, 36);
      D.legend.forEach(function (n) {
        c.fillStyle = cols[n];
        rr(c, lx, y + h + 38, 28, 28, 8);
        c.fill();
        c.fillStyle = L.mute;
        c.fillText(n, lx + 42, y + h + 65);
        lx += 42 + c.measureText(n).width + 44;
      });
    }
  },
  distance: function (d, L, x, y, w, h, t) {
    var n = d.length,
      s = d.map(function (_, i) {
        var a = d.slice(Math.max(0, i - 1), i + 2);
        return (
          a.reduce(function (p, q) {
            return p + q;
          }, 0) / a.length
        );
      }),
      m = maxOf(s),
      k = part(t, 0.1, 1);
    [
      [0.62, -90, 0.12],
      [1, 0, 0.2],
    ].forEach(function (o) {
      function X(i) {
        return (i / (n - 1)) * 1080;
      }
      function Y(i) {
        return y + h + o[1] * 0.5 - (s[o[1] ? n - 1 - i : i] / m) * h * o[0] * (o[1] ? 1.25 : 1);
      }
      c.save();
      c.beginPath();
      c.rect(0, 0, o[1] ? 1080 : 1080 * k, 1920);
      c.clip();
      c.beginPath();
      c.moveTo(0, 1920);
      c.lineTo(0, Y(0));
      for (var i = 1; i < n; i++) {
        var mx = (X(i) + X(i - 1)) / 2;
        c.bezierCurveTo(mx, Y(i - 1), mx, Y(i), X(i), Y(i));
      }
      c.lineTo(1080, 1920);
      c.closePath();
      c.globalAlpha = o[1] ? k * 0.8 : 1;
      c.fillStyle = o[1] ? "rgba(8,28,78,.35)" : "#143374";
      c.fill();
      if (!o[1]) {
        c.beginPath();
        c.moveTo(0, Y(0));
        for (i = 1; i < n; i++) {
          mx = (X(i) + X(i - 1)) / 2;
          c.bezierCurveTo(mx, Y(i - 1), mx, Y(i), X(i), Y(i));
        }
        c.strokeStyle = L.a;
        c.lineWidth = 9;
        c.stroke();
      }
      c.restore();
    });
  },
  days: function (d, L, x, y, w, h, t) {
    var n = d.length,
      R = Math.min(w, h) / 2 - 14,
      cx = x + w / 2,
      cy = y + h / 2,
      g = Math.PI * (3 - Math.sqrt(5)),
      step = R / Math.sqrt(n);
    d.forEach(function (v, i) {
      var r = step * Math.sqrt(i + 0.5),
        a = i * g,
        k = part(t, 0.1 + (i / n) * 0.6, 0.3 + (i / n) * 0.6);
      c.fillStyle = v ? L.a : L.dim;
      c.beginPath();
      c.arc(
        cx + r * Math.cos(a),
        cy + r * Math.sin(a),
        step * (v ? (0.36 + 0.5 * Math.min(1, v / 2.5)) * k : 0.24),
        0,
        7,
      );
      c.fill();
    });
  },
  clock: function (d, L, x, y, w, h, t) {
    var m = maxOf(d),
      top = d.indexOf(Math.max.apply(null, d)),
      cx = x + w / 2,
      cy = y + h / 2,
      R = Math.min(w, h) / 2 - 62,
      r = R * 0.42;
    c.save();
    c.lineCap = "butt";
    d.forEach(function (v, i) {
      var a = (i / 24) * 2 * Math.PI - Math.PI / 2,
        k = part(t, 0.1 + (i / 24) * 0.5, 0.45 + (i / 24) * 0.5),
        q = ((2 * Math.PI) / 24) * 0.4;
      function wedge(r2, col) {
        c.beginPath();
        c.arc(cx, cy, r2, a - q, a + q);
        c.arc(cx, cy, r, a + q, a - q, true);
        c.closePath();
        c.fillStyle = col;
        c.fill();
      }
      wedge(R, "rgba(255,255,255,.07)");
      if (v) wedge(r + (R - r) * (0.06 + (0.94 * v) / m) * k, i === top ? L.a : "rgba(255,255,255,.72)");
    });
    c.fillStyle = L.mute;
    f(600, 38);
    c.textAlign = "center";
    ["0", "6", "12", "18"].forEach(function (s, i) {
      var a = (i / 4) * 2 * Math.PI - Math.PI / 2;
      c.fillText(s, cx + Math.cos(a) * (R + 38), cy + Math.sin(a) * (R + 38) + 14);
    });
    c.textAlign = "left";
    c.restore();
    c.save();
    c.translate(cx, cy);
    c.fillStyle = L.a;
    if (top >= 6 && top < 18) {
      c.beginPath();
      c.arc(0, 0, r * 0.34, 0, 7);
      c.fill();
      c.strokeStyle = L.a;
      c.lineWidth = 9;
      c.lineCap = "round";
      for (var i = 0; i < 8; i++) {
        var b = (i * Math.PI) / 4;
        c.beginPath();
        c.moveTo(Math.cos(b) * r * 0.5, Math.sin(b) * r * 0.5);
        c.lineTo(Math.cos(b) * r * 0.66, Math.sin(b) * r * 0.66);
        c.stroke();
      }
    } else {
      c.beginPath();
      c.arc(0, 0, r * 0.5, 0.35 * Math.PI, 1.65 * Math.PI);
      c.bezierCurveTo(-r * 0.05, -r * 0.25, -r * 0.05, r * 0.25, r * 0.227, r * 0.4455);
      c.fill();
    }
    c.restore();
  },
  steady: function (d, L, x, y, w, h, t) {
    var n = d.length,
      m = maxOf(
        d.map(function (v) {
          return v[0];
        }),
      ),
      b = w / n;
    d.forEach(function (v, i) {
      var k = part(t, 0.1 + (i / n) * 0.5, 0.4 + (i / n) * 0.5),
        q = Math.max(6, (v[0] / m) * h * k);
      c.fillStyle = v[1] ? L.a : L.dim;
      rr(c, x + i * b + b * 0.14, y + h - q, b * 0.72, q, 6);
      c.fill();
    });
  },
  best: function (D, L, x, y, w, h, t) {
    if (!D) return;
    var d = D.bars,
      n = d.length,
      b = w / n,
      on = cl((t - 0.12) / 0.8) * n;
    d.forEach(function (v, i) {
      if (i > on) return;
      var k = part(on - i, 0, 6),
        q = Math.max(6, v * h * k);
      c.fillStyle = D.zones.length ? Z[D.zones[i]] : "#ff7a70";
      rr(c, x + i * b + 0.7, y + h - q, b - 1.4, q, 4);
      c.fill();
    });
  },
  fitness: function (D, L, x, y, w, h, t) {
    var d = D.v,
      n = d.length,
      hi = maxOf(d),
      lo = Math.min.apply(null, d) * 0.8,
      k = part(t, 0.1, 0.95);
    h -= 60;
    function X(i) {
      return x + (i / (n - 1)) * w;
    }
    function Y(v) {
      return y + 20 + (h - 20) * (1 - (v - lo) / (hi - lo || 1));
    }
    c.save();
    c.beginPath();
    c.rect(0, 0, x + w * k + (k < 1 ? 0 : 60), 1920);
    c.clip();
    c.beginPath();
    d.forEach(function (v, i) {
      i ? c.lineTo(X(i), Y(v)) : c.moveTo(X(i), Y(v));
    });
    c.strokeStyle = L.a;
    c.lineWidth = 10;
    c.lineJoin = c.lineCap = "round";
    c.stroke();
    c.lineTo(X(n - 1), y + h);
    c.lineTo(X(0), y + h);
    c.closePath();
    var g = c.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, "rgba(255,255,255,.42)");
    g.addColorStop(1, "rgba(255,255,255,.03)");
    c.fillStyle = g;
    c.fill();
    c.restore();
    var e = k * (n - 1),
      i = Math.min(n - 1, Math.floor(e)),
      v = d[i] + ((d[i + 1] || d[i]) - d[i]) * (e - i);
    [
      [X(0), Y(d[0])],
      [X(e), Y(v)],
    ].forEach(function (p) {
      c.beginPath();
      c.arc(p[0], p[1], 17, 0, 7);
      c.fillStyle = "#ffd34d";
      c.fill();
    });
    c.fillStyle = L.mute;
    f(600, 36);
    c.fillText(D.from, x, y + h + 54);
    c.textAlign = "right";
    c.fillText(D.to, x + w, y + h + 54);
    c.textAlign = "left";
  },
  before: function (D, L, x, y, w, h, t) {
    var n = D.bars.length,
      s = Math.min(235, h / n);
    D.bars.forEach(function (r, i) {
      var yy = y + i * s,
        m = Math.max(r[1], r[2]) || 1,
        k = part(t, 0.15 + i * 0.12, 0.6 + i * 0.12);
      c.fillStyle = L.mute;
      f(600, 38);
      c.fillText(r[0], x, yy + 34);
      [
        [r[1], L.a, D.years[0]],
        [r[2], L.dim, D.years[1]],
      ].forEach(function (q, j) {
        var bw = Math.max(10, (q[0] / m) * 560 * k),
          by = yy + 54 + j * 62;
        c.fillStyle = q[1];
        rr(c, x, by, bw, 48, 12);
        c.fill();
        c.fillStyle = j ? L.mute : L.ink;
        f(j ? 600 : 750, 38);
        c.fillText(nf(q[0] * k) + (r[3] ? " " + r[3] : ""), x + bw + 20, by + 38);
        c.save();
        c.textAlign = "right";
        c.globalAlpha = 0.85;
        f(500, 32);
        c.fillStyle = L.mute;
        c.fillText(q[2], x + w, by + 36);
        c.restore();
      });
    });
  },
};
function back(L) {
  var g = c.createLinearGradient(0, 0, 500, 1920);
  g.addColorStop(0, L.bg[0]);
  g.addColorStop(1, L.bg[1]);
  c.fillStyle = g;
  c.fillRect(0, 0, 1080, 1920);
  g = c.createRadialGradient(980, 120, 0, 980, 120, 1000);
  g.addColorStop(0, "rgba(255,255,255,.16)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  c.fillStyle = g;
  c.fillRect(0, 0, 1080, 1920);
}
function foot(L, K) {
  logo(c, P, 1748, 56, K.look === "green");
  c.fillStyle = L.ink;
  f(700, 42);
  c.fillText("Watts Next", P + 76, 1791);
  c.textAlign = "right";
  c.fillStyle = L.mute;
  f(600, 38);
  c.fillText(K.id === "summary" ? "watts-next.cc" : year, P + W, 1790);
  c.textAlign = "left";
}
// The largest size a name fits in, on at most two lines.
function fit(t, from, min) {
  for (var s = from; s > min; s -= 4) {
    f(800, s);
    var l = wrap(t, W);
    if (
      l.length < 3 &&
      l.every(function (q) {
        return c.measureText(q).width <= W;
      })
    )
      return s;
  }
  return min;
}
function rows(K, L, y, h, t, at) {
  K.rows.forEach(function (r, i) {
    var k = part(t, at + i * 0.08, at + 0.3 + i * 0.08),
      q = y + i * h;
    c.save();
    c.globalAlpha = k;
    c.fillStyle = L.dim;
    c.fillRect(P, q, W, 3);
    c.fillStyle = L.mute;
    f(500, 42);
    c.fillText(r[0], P, q + 72);
    c.fillStyle = L.ink;
    f(750, 48);
    c.textAlign = "right";
    c.fillText(r[1], P + W, q + 72);
    c.restore();
  });
}
var OWN = {
  type: function (K, L, t) {
    words(K.kicker, P, 250, part(t, 0, 0.15), L.mute, 650, 46, 60);
    var k = part(t, 0.45, 0.7),
      cy = 570;
    ring(K.data.ring, 540, cy, 190, 112, t * 1.6, L);
    c.save();
    c.globalAlpha = part(t, 0.35, 0.6);
    var z = 0.7 + 0.3 * part(t, 0.35, 0.65);
    c.fillStyle = "rgba(255,255,255,.08)";
    c.beginPath();
    c.arc(540, cy, 152 * z, 0, 7);
    c.fill();
    glyph(K.data.glyph, 540, cy, 158 * z, "#ffd34d");
    c.restore();
    var s = fit(K.big, 136, 84),
      y = words(K.big, P, 1000, k, L.ink, 800, s, s * 1.04);
    y = words(K.head, P, y - s * 0.4 + 36, part(t, 0.55, 0.8), L.mute, 500, 46, 60);
    rows(K, L, 1700 - K.rows.length * 108, 108, t, 0.65);
  },
  summary: function (K, L, t) {
    words(K.kicker, P, 250, part(t, 0, 0.2), L.mute, 650, 46, 60);
    var s = fit(K.big, 136, 84);
    c.save();
    var y = words(K.big, P, 250 + s + 20, part(t, 0.05, 0.3), L.ink, 800, s, s * 1.04);
    c.restore();
    var top = y - s * 0.5,
      cells = K.rows,
      rh = cells.length > 4 ? 186 : 210,
      gy = 1690 - Math.ceil(cells.length / 2) * rh,
      cy = (top + gy) / 2 - 6,
      R = Math.min(330, (gy - top) / 2 - 24);
    ring(K.data.ring, 540, cy, R * 0.6, R * 0.4, t * 1.4, L, L.a);
    glyph(K.data.glyph, 540, cy, R * 0.52, "#fff");
    cells.forEach(function (r, i) {
      var x = P + (i % 2) * (W / 2 + 20),
        q = gy + Math.floor(i / 2) * rh;
      c.save();
      c.globalAlpha = part(t, 0.3 + i * 0.06, 0.6 + i * 0.06);
      c.fillStyle = L.dim;
      c.fillRect(x, q, W / 2 - 20, 3);
      c.fillStyle = L.mute;
      f(500, 38);
      c.fillText(r[0], x, q + 56);
      c.fillStyle = L.ink;
      f(800, 76);
      var z = 76;
      while (c.measureText(r[1]).width > W / 2 - 20 && z > 40) f(800, (z -= 4));
      c.fillText(r[1], x, q + 136);
      c.restore();
    });
  },
};
function draw(cv2, K, t) {
  var was = c;
  c = cv2.getContext("2d");
  var L = LOOK[K.look];
  c.setTransform(cv2.width / 1080, 0, 0, cv2.height / 1920, 0, 0);
  c.textBaseline = "alphabetic";
  c.textAlign = "left";
  back(L);
  if (OWN[K.id]) OWN[K.id](K, L, t);
  else {
    var road = K.id === "distance",
      nR = K.rows.length,
      ry = 1700 - nR * 108;
    if (road) ART.distance(K.data, L, P, 1240, W, 300, t);
    words(K.kicker, P, 250, part(t, 0, 0.15), L.ink, 700, 46, 60);
    var isN = typeof K.big === "number",
      full = (K.plus ? "+" : "") + (isN ? nf(K.big) : K.big),
      s = isN || K.id === "clock" ? 320 : 190;
    f(800, s);
    while (c.measureText(full).width > W && s > 110) f(800, (s -= 6));
    var k = part(t, 0, 0.7),
      txt = isN ? (K.plus ? "+" : "") + nf(K.big * k) : full,
      y = 290 + s * 0.84;
    c.save();
    if ("letterSpacing" in c) c.letterSpacing = -s * 0.03 + "px";
    if (!isN) c.globalAlpha = part(t, 0.05, 0.3);
    c.fillStyle = L.ink;
    c.fillText(txt, P - s * 0.035, y);
    c.restore();
    if (K.unit) {
      y += 116;
      words(K.unit, P, y, part(t, 0.05, 0.25), L.ink, 800, 80, 80);
    } else y += s * 0.1;
    y = words(K.head, P, y + 80, part(t, 0.12, 0.35), L.mute, 500, 46, 60);
    if (road) rows(K, L, ry, 108, t, 0.5);
    else {
      rows(K, L, ry, 108, t, 0.6);
      var end = nR ? ry - 50 : 1690;
      if (K.note) {
        f(500, 36);
        var nl = wrap(K.note, W).length;
        words(K.note, P, end - nl * 48 + 34, part(t, 0.4, 0.7), L.mute, 500, 36, 48);
        end -= nl * 48 + 44;
      }
      var ay = y + 6,
        ah = Math.min(end - ay, 760);
      ART[K.id](K.data, L, P, ay + (end - ay - ah), W, ah, t);
    }
  }
  foot(L, K);
  c = was;
}
// While the year is being added up: a row of bars that keeps moving.
function wait(ms) {
  var L = LOOK.night;
  c.setTransform(cv.width / 1080, 0, 0, cv.height / 1920, 0, 0);
  c.textAlign = "left";
  back(L);
  words("Your " + year, P, 250, 1, L.ink, 700, 46, 60);
  words("Adding up your year", P, 440, 1, L.ink, 800, 120, 126);
  for (var i = 0; i < 26; i++) {
    var v = still ? 0.4 : 0.35 + 0.3 * Math.sin(ms / 420 - i * 0.42),
      h = 560 * v;
    c.fillStyle = Z[2 + (i % 5)];
    c.globalAlpha = 0.85;
    rr(c, P + (i * W) / 26 + 4, 1560 - h, W / 26 - 8, h, 8);
    c.fill();
  }
  c.globalAlpha = 1;
  foot(L, { look: "night" });
}
`;

export const YEAR_JS = `
(function () {
  var dlg = document.getElementById("yr"),
    cv = document.getElementById("yrcv"),
    c = cv.getContext("2d"),
    say = document.getElementById("yrsay"),
    msg = document.getElementById("yrmsg");
  var $ = function (id) {
      return document.getElementById(id);
    },
    year = dlg.dataset.year,
    cards = null,
    cur = 0,
    raf = 0;
  var still = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  ${YEAR_DRAW_JS}
  function size() {
    var r = cv.getBoundingClientRect(),
      w = Math.min(1080, Math.round(r.width * (window.devicePixelRatio || 1))) || 540;
    if (cv.width !== w) {
      cv.width = w;
      cv.height = Math.round((w * 16) / 9);
      return 1;
    }
  }
  function run(step) {
    cancelAnimationFrame(raf);
    var t0 = null;
    (function go() {
      raf = requestAnimationFrame(function (t) {
        if (t0 == null) t0 = t;
        if (step(t - t0) !== false) go();
      });
    })();
  }
  var segs = $("yrsegs"),
    prev = $("yrprev"),
    next = $("yrnext"),
    share = $("yrshare"),
    save = $("yrsave"),
    again = $("yragain");
  function show(i) {
    cur = i;
    var K = cards[i],
      ms = K.id === "type" ? 3000 : 1900;
    msg.textContent = "";
    say.textContent = "Card " + (i + 1) + " of " + cards.length + ". " + K.say;
    [].forEach.call(segs.children, function (s, j) {
      s.className = j <= i ? "on" : "";
    });
    prev.disabled = !i;
    next.disabled = i === cards.length - 1;
    again.hidden = i !== cards.length - 1;
    if (still) {
      cancelAnimationFrame(raf);
      draw(cv, K, 1);
      return;
    }
    cv.classList.remove("in");
    void cv.offsetWidth;
    cv.classList.add("in");
    draw(cv, K, 0);
    run(function (t) {
      var k = Math.min(1, t / ms);
      draw(cv, K, k);
      return k < 1;
    });
  }
  function go(d) {
    if (!cards) return;
    var i = cur + d;
    if (i >= 0 && i < cards.length) show(i);
  }
  function leave() {
    var to = $("yrx").href;
    try {
      var r = new URL(document.referrer);
      if (r.origin === location.origin && r.pathname.indexOf("/year/") < 0 && r.pathname.indexOf("/login") < 0)
        to = r.href;
    } catch (e) {}
    location.replace(to);
  }
  function fail(why) {
    cancelAnimationFrame(raf);
    $("yrfail").hidden = false;
    $("yrfail").querySelector("p").textContent = why;
    save.hidden = share.hidden = $("yrretry").hidden = /not enough training/.test(why);
    cv.style.visibility = "hidden";
  }
  function load() {
    $("yrfail").hidden = true;
    cv.style.visibility = "";
    size();
    say.textContent = "Adding up your year";
    if (still) wait(0);
    else run(wait);
    var from = Date.now();
    fetch(dlg.dataset.src, { credentials: "same-origin", headers: { accept: "application/json" } })
      .then(function (r) {
        return r.json();
      })
      .then(function (d) {
        if (!d.cards) return fail(d.error || "Your year couldn't be read. Try again in a minute.");
        document.dispatchEvent(new Event("wn-saved"));
        setTimeout(
          function () {
            cards = d.cards;
            segs.innerHTML = cards
              .map(function () {
                return "<i></i>";
              })
              .join("");
            save.disabled = share.disabled = false;
            show(0);
          },
          still ? 0 : Math.max(0, 900 - (Date.now() - from)),
        );
      })
      .catch(function () {
        fail("Your year couldn't be read. Try again in a minute.");
      });
  }
  document.documentElement.classList.add("yr-on");
  if (dlg.showModal) dlg.showModal();
  else dlg.setAttribute("open", "");
  $("yrcard").focus();
  dlg.addEventListener("cancel", function (e) {
    e.preventDefault();
    leave();
  });
  $("yrx").addEventListener("click", function (e) {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    e.stopPropagation();
    leave();
  });
  prev.addEventListener("click", function () {
    go(-1);
  });
  next.addEventListener("click", function () {
    go(1);
  });
  again.addEventListener("click", function () {
    show(0);
  });
  $("yrretry").addEventListener("click", load);
  dlg.addEventListener("keydown", function (e) {
    if (e.key === "ArrowRight") go(1);
    else if (e.key === "ArrowLeft") go(-1);
    else return;
    e.preventDefault();
  });
  // Taps: the left third goes back, the rest goes on. A sideways swipe does the same, a swipe down closes.
  var at = null,
    box = $("yrcard");
  box.addEventListener("pointerdown", function (e) {
    at = { x: e.clientX, y: e.clientY };
  });
  box.addEventListener("pointercancel", function () {
    at = null;
  });
  box.addEventListener("pointerup", function (e) {
    if (!at || e.target.closest("a,button")) return;
    var dx = e.clientX - at.x,
      dy = e.clientY - at.y;
    at = null;
    if (dy > 110 && dy > Math.abs(dx) * 1.5) return leave();
    if (Math.abs(dx) > 45) return go(dx < 0 ? 1 : -1);
    if (Math.abs(dy) > 30) return;
    var r = box.getBoundingClientRect();
    go(e.clientX - r.left < r.width / 3 ? -1 : 1);
  });
  addEventListener("resize", function () {
    if (size() && cards) {
      cancelAnimationFrame(raf);
      draw(cv, cards[cur], 1);
    }
  });
  function file() {
    return new Promise(function (ok, no) {
      var o = document.createElement("canvas");
      o.width = 1080;
      o.height = 1920;
      draw(o, cards[cur], 1);
      o.toBlob(function (b) {
        b ? ok(b) : no(new Error("no picture"));
      }, "image/png");
    });
  }
  function name() {
    return "watts-next-" + year + "-" + cards[cur].id + ".png";
  }
  share.hidden = !(
    navigator.canShare && navigator.canShare({ files: [new File([""], "x.png", { type: "image/png" })] })
  );
  if (!share.hidden) save.classList.add("ghost");
  share.addEventListener("click", function () {
    file()
      .then(function (b) {
        return navigator.share({ files: [new File([b], name(), { type: "image/png" })] });
      })
      .catch(function (e) {
        if (e && e.name !== "AbortError")
          msg.textContent = "Sharing didn't work here. Save the card and post it from your photos.";
      });
  });
  save.addEventListener("click", function () {
    file()
      .then(function (b) {
        var a = document.createElement("a");
        a.href = URL.createObjectURL(b);
        a.download = name();
        document.body.appendChild(a);
        a.click();
        msg.textContent = "Saved as a picture.";
        setTimeout(function () {
          URL.revokeObjectURL(a.href);
          a.remove();
        }, 1000);
      })
      .catch(function () {
        msg.textContent = "The picture couldn't be made. Take a screenshot instead.";
      });
  });
  load();
})();
`;
