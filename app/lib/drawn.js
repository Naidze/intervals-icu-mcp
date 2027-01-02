// Made by app/tools/drawn.mjs from the website's code. Don't change it here.
/* eslint-disable */
/** The share card D in st.look, with the numbers in order. Draws at (x, y), W wide; answers with its height (draw=false only measures). */
export function shareCard(D, st, order) {

var FONT = 'system-ui,-apple-system,"Segoe UI",Roboto,sans-serif';
var ZL = ["#d9473f", "#9aa0a6", "#4a7fe0", "#3aa565", "#e2b52b", "#ec8432", "#d9473f", "#b56ad8"],
  ZD = ["#e9594f", "#8b9297", "#5b8ff0", "#4cb977", "#e9c03f", "#f39447", "#e9594f", "#b56ad8"],
  // On the green card (the app icon's gradient): the zone colours brighter, heart rate bars white.
  ZG = ["#fff", "#b9c4c0", "#7fb2ff", "#6fe0a0", "#ffd34d", "#ff9d4d", "#ff6b5e", "#dda6ff"];
var LOOK = {
  dark: {
    bg: "rgba(24,27,27,.94)",
    inset: "rgba(255,255,255,.06)",
    ink: "#f2f4f3",
    mute: "rgba(242,244,243,.62)",
    z: ZD,
  },
  light: { bg: "rgba(255,255,255,.95)", inset: "rgba(23,25,26,.05)", ink: "#17191a", mute: "#676d70", z: ZL },
  clear: { bg: null, inset: null, ink: "#fff", mute: "rgba(255,255,255,.85)", z: ZD, shadow: 1 },
  green: {
    bg: ["#1f8260", "#125640"],
    inset: "rgba(0,0,0,.16)",
    ink: "#fff",
    mute: "rgba(255,255,255,.84)",
    z: ZG,
    brand: 1,
  },
};
function rr(c, x, y, w, h, r) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

function logo(c, x, y, s, bare) {
  var k = (s * 0.97) / 512,
    o = s * 0.015,
    g = c.createLinearGradient(0, y, 0, y + s);
  g.addColorStop(0, "#258f6a");
  g.addColorStop(1, "#17654a");
  if (bare) {
    k = (s * 0.9) / 280;
    x -= 92 * k;
    y += s * 0.05 - 116 * k;
    o = 0;
  } else {
    c.fillStyle = g;
    rr(c, x, y, s, s, s * 0.27);
    c.fill();
  }
  c.save();
  c.shadowColor = "transparent";
  [
    [92, 276],
    [178, 196],
    [264, 246],
    [350, 116],
  ].forEach(function (b, i) {
    c.fillStyle = i === 3 ? "#ffd34d" : "#fff";
    rr(c, x + o + b[0] * k, y + o + b[1] * k, 70 * k, (396 - b[1]) * k, 20 * k);
    c.fill();
  });
  c.restore();
}

function lines(c, t, max, n) {
  var w = String(t).split(/\s+/),
    out = [],
    cur = "";
  for (var i = 0; i < w.length; i++) {
    var s = cur ? cur + " " + w[i] : w[i];
    if (c.measureText(s).width > max && cur) {
      out.push(cur);
      cur = w[i];
    } else cur = s;
  }
  if (cur) out.push(cur);
  if (out.length > n) {
    out = out.slice(0, n);
    var l = out[n - 1];
    while (l && c.measureText(l + "…").width > max) l = l.slice(0, -1);
    out[n - 1] = l.replace(/\s+$/, "") + "…";
  }
  return out;
}
// The card at (x,y), W wide (layout in units of W/1000). Returns its height; draw=false only measures.
function card(c, x, y, W, draw) {
  var L = LOOK[st.look],
    k = W / 1000,
    p = 56 * k,
    iw = W - 2 * p,
    yy = p,
    hasBars = D.bars.length > 0;
  c.save();
  c.translate(x, y);
  c.font = "750 " + Math.round(54 * k) + "px " + FONT;
  var tl = lines(c, D.title, iw, 2);
  var S = order.map(function (i) {
      return D.stats[i];
    }),
    gh = hasBars ? 220 * k : 0,
    rows = Math.ceil(S.length / 2);
  var H =
    p +
    (hasBars ? gh + 44 * k : 0) +
    34 * k +
    18 * k +
    tl.length * 64 * k +
    30 * k +
    rows * 128 * k +
    16 * k +
    40 * k +
    p;
  if (!draw) {
    c.restore();
    return H;
  }
  if (L.bg) {
    var bg = L.bg;
    if (L.brand) {
      bg = c.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, L.bg[0]);
      bg.addColorStop(1, L.bg[1]);
    }
    c.fillStyle = bg;
    rr(c, 0, 0, W, H, 48 * k);
    c.fill();
  }
  if (L.shadow) {
    c.shadowColor = "rgba(0,0,0,.45)";
    c.shadowBlur = 18 * k;
    c.shadowOffsetY = 2 * k;
  }
  if (hasBars) {
    if (L.inset) {
      c.fillStyle = L.inset;
      rr(c, p, yy, iw, gh, 26 * k);
      c.fill();
    }
    var n = D.bars.length,
      ip = 22 * k,
      bw = (iw - 2 * ip) / n,
      gap = Math.min(bw * 0.34, 8 * k),
      bh = gh - 2 * ip;
    for (var i = 0; i < n; i++) {
      var h = D.bars[i] * bh;
      if (h <= 0) continue;
      c.fillStyle = L.z[D.zones[i]] || L.z[3];
      rr(c, p + ip + i * bw + gap / 2, yy + ip + bh - h, bw - gap, h, Math.min((bw - gap) / 2, 5 * k));
      c.fill();
    }
    yy += gh + 44 * k;
  }
  c.textBaseline = "alphabetic";
  c.fillStyle = L.mute;
  c.font = "650 " + Math.round(26 * k) + "px " + FONT;
  if ("letterSpacing" in c) c.letterSpacing = Math.round(2 * k) + "px";
  c.fillText(D.kicker.toUpperCase(), p, yy + 26 * k);
  if ("letterSpacing" in c) c.letterSpacing = "0px";
  yy += 34 * k + 18 * k;
  c.fillStyle = L.ink;
  c.font = "750 " + Math.round(54 * k) + "px " + FONT;
  for (var j = 0; j < tl.length; j++) {
    c.fillText(tl[j], p, yy + 50 * k);
    yy += 64 * k;
  }
  yy += 30 * k;
  for (var s = 0; s < S.length; s++) {
    var cx = p + (s % 2) * (iw / 2),
      cy = yy + Math.floor(s / 2) * 128 * k;
    c.fillStyle = L.mute;
    c.font = "600 " + Math.round(26 * k) + "px " + FONT;
    c.fillText(S[s][0], cx, cy + 28 * k);
    c.fillStyle = L.ink;
    c.font = "750 " + Math.round(56 * k) + "px " + FONT;
    c.fillText(S[s][1], cx, cy + 92 * k);
  }
  yy += rows * 128 * k + 16 * k;
  var m = 40 * k;
  logo(c, p, yy, m, L.brand);
  c.fillStyle = L.ink;
  c.font = "700 " + Math.round(30 * k) + "px " + FONT;
  c.fillText("Watts Next", p + m + 16 * k, yy + 30 * k);
  if (D.credit) {
    c.fillStyle = L.mute;
    c.font = "600 " + Math.round(26 * k) + "px " + FONT;
    c.textAlign = "right";
    c.fillText(lines(c, D.credit, iw / 2, 1)[0], W - p, yy + 30 * k);
    c.textAlign = "left";
  }
  c.restore();
  return H;
}

return card;
}
/** A year's cards: draw(canvas, card, t) with t from 0 to 1, and wait(canvas, ms) while they're being made. */
export function yearCards(year, still, Path2D) {
var c = null, cv = null;

var FONT = 'system-ui,-apple-system,"Segoe UI",Roboto,sans-serif',
  P = 90,
  W = 900,
  G = {"bag":"M4 8.5h16V19H4zM9 8.5V5h6v3.5M4 13h16","peak":"M2 20L9 6l4.5 8L16 10l6 10z","road":"M8 21L10.5 3M16 21L13.5 3M12 5.5v2M12 11v2.500M12 17v3","home":"M3 11.500L12 4l9 7.500M6 9.500V20h12V9.5","target":"M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8M12 11.900v.2","gauge":"M4 17a9 9 0 1 1 16 0M12 14l4.5-5","bolt":"M13 2L5 13.500h6L10 22l9-12h-6.500z","pulse":"M2.5 12H7l2.5-6.5 5 13L17 12h4.5","rings":"M8.5 7a5 5 0 1 0 0 10a5 5 0 1 0 0-10M15.5 7a5 5 0 1 0 0 10a5 5 0 1 0 0-10","bell":"M8 12h8M7 6.500v11M17 6.500v11M3.5 9.300v5.400M20.5 9.300v5.4","star":"M12 3l2.7 5.8 6.3.8-4.6 4.4 1.2 6.200L12 17.1 6.4 20.200l1.2-6.200L3 9.600l6.3-.8z","metro":"M9 3h6l4 18H5zM12 16l3.2-8M6.5 16h11","sprout":"M12 21v-9M12 12c0-4.5-3-7-8-7 0 4.5 3 7 8 7M12 14.500c0-3.5 3-6 8-6 0 3.5-3 6-8 6","wheel":"M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M12 3v18M3 12h18M5.6 5.600l12.8 12.800M18.4 5.600L5.6 18.4","run":"M15.5 2.900a1.3 1.3 0 1 0 0 2.600a1.3 1.3 0 1 0 0-2.600M13 8l-2 5.2 3.6 3-.8 5M12.7 7.800L8.8 8.4 7 11.400M13.5 8.300l2.3 3 3.2.4M10.7 13.900L9 17.500l-4.6.3"};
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

function logo(c, x, y, s, bare) {
  var k = (s * 0.97) / 512,
    o = s * 0.015,
    g = c.createLinearGradient(0, y, 0, y + s);
  g.addColorStop(0, "#258f6a");
  g.addColorStop(1, "#17654a");
  if (bare) {
    k = (s * 0.9) / 280;
    x -= 92 * k;
    y += s * 0.05 - 116 * k;
    o = 0;
  } else {
    c.fillStyle = g;
    rr(c, x, y, s, s, s * 0.27);
    c.fill();
  }
  c.save();
  c.shadowColor = "transparent";
  [
    [92, 276],
    [178, 196],
    [264, 246],
    [350, 116],
  ].forEach(function (b, i) {
    c.fillStyle = i === 3 ? "#ffd34d" : "#fff";
    rr(c, x + o + b[0] * k, y + o + b[1] * k, 70 * k, (396 - b[1]) * k, 20 * k);
    c.fill();
  });
  c.restore();
}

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

return { draw: draw, wait: function (on, ms) { cv = on; c = on.getContext("2d"); wait(ms); } };
}
/** The map of what the coach knows: draw(c, W, H, ry, rx, sel) turned that far, at(x, y) the node drawn there, say(node) two lines about it. */
export 
function kgMap(D, col) {
  var N = [],
    L = [],
    W = 0,
    H = 0,
    ry = 0,
    rx = 0;
  function h(s) {
    var x = 2166136261;
    for (var i = 0; i < s.length; i++) {
      x ^= s.charCodeAt(i);
      x = Math.imul(x, 16777619);
    }
    x ^= x >>> 16;
    x = Math.imul(x, 2246822507);
    x ^= x >>> 13;
    x = Math.imul(x, 3266489909);
    x ^= x >>> 16;
    return (x >>> 0) / 4294967296;
  }
  var you = { x: 0, y: 0, z: 0, r: 22, label: "You", kind: "you", c: col("--accent") };
  N.push(you);
  var dirs = [
    [-0.75, 0.55, 0.35],
    [-0.85, -0.1, -0.5],
    [-0.45, -0.7, 0.55],
    [0.75, 0.55, -0.35],
    [0.85, -0.1, 0.5],
    [0.45, -0.7, -0.55],
  ];
  D.branches.forEach(function (b, i) {
    var d = dirs[i % 6],
      l = Math.hypot(d[0], d[1], d[2]),
      R = 1.05,
      n = {
        x: (d[0] / l) * R,
        y: (d[1] / l) * R,
        z: (d[2] / l) * R,
        r: 11,
        label: b.name,
        kind: "branch",
        c: col(b.color),
        b: b,
      };
    N.push(n);
    L.push([you, n, n.c, 2]);
    b.facts.forEach(function (f, j) {
      var a = h(f.text + j) * Math.PI * 2,
        e = (h(f.text + "e") - 0.5) * 1.4,
        ox = Math.cos(a) * Math.cos(e),
        oy = Math.sin(e),
        oz = Math.sin(a) * Math.cos(e),
        k = 0.45 + h(f.text + "k") * 0.3;
      var fx = n.x + (n.x * 0.3 + ox * 0.7) * k,
        fy = n.y + (n.y * 0.3 + oy * 0.7) * k,
        fz = n.z + (n.z * 0.3 + oz * 0.7) * k,
        m = {
          x: fx,
          y: fy,
          z: fz,
          r: f.plan ? 4.5 : 6,
          label: f.text,
          kind: "fact",
          plan: f.plan,
          by: f.by,
          c: n.c,
          branch: b.name,
        };
      N.push(m);
      L.push([n, m, n.c, 1]);
    });
  });
  var P = [];
  for (var i = 0; i < 70; i++) {
    var a1 = h("a" + i) * 6.283,
      a2 = Math.acos(2 * h("b" + i) - 1),
      rr = 0.6 + h("c" + i) * 1.5;
    P.push({ x: rr * Math.sin(a2) * Math.cos(a1), y: rr * Math.cos(a2), z: rr * Math.sin(a2) * Math.sin(a1) });
  }
  var MR = Math.max.apply(
    null,
    N.map(function (n) {
      return Math.hypot(n.x, n.y, n.z);
    }).concat([1.2]),
  );
  function proj(n) {
    var cy = Math.cos(ry),
      sy = Math.sin(ry),
      cx = Math.cos(rx),
      sx = Math.sin(rx);
    var x = n.x * cy + n.z * sy,
      z = -n.x * sy + n.z * cy,
      y = n.y * cx - z * sx;
    z = n.y * sx + z * cx;
    var s = (Math.min(W, H) * 0.42) / MR,
      f = 4 / (4 + z * 0.6);
    n.px = W / 2 + x * s * f;
    n.py = H / 2 - y * s * f;
    n.pz = z;
    n.pf = f;
  }
  function draw(ctx, w, ht, a, b, sel, hover) {
    W = w;
    H = ht;
    ry = a;
    rx = b;
    N.forEach(proj);
    P.forEach(proj);
    var ink = col("--ink"),
      muted = col("--muted"),
      card = col("--card");
    ctx.fillStyle = muted;
    P.forEach(function (p) {
      ctx.globalAlpha = Math.max(0.05, 0.35 - p.pz * 0.2);
      ctx.beginPath();
      ctx.arc(p.px, p.py, 1.3 * p.pf, 0, 7);
      ctx.fill();
    });
    L.slice()
      .sort(function (a, b) {
        return b[0].pz + b[1].pz - (a[0].pz + a[1].pz);
      })
      .forEach(function (l) {
        var d = (l[0].pz + l[1].pz) / 2;
        ctx.globalAlpha = Math.max(0.12, 0.55 - d * 0.25);
        ctx.strokeStyle = l[2];
        ctx.lineWidth = l[3] * ((l[0].pf + l[1].pf) / 2);
        ctx.beginPath();
        ctx.moveTo(l[0].px, l[0].py);
        ctx.lineTo(l[1].px, l[1].py);
        ctx.stroke();
      });
    N.slice()
      .sort(function (a, b) {
        return b.pz - a.pz;
      })
      .forEach(function (n) {
        var a = Math.max(0.35, Math.min(1, 1 - n.pz * 0.35)),
          r = n.r * n.pf;
        ctx.globalAlpha = a;
        if (n.kind !== "fact") {
          var g = ctx.createRadialGradient(n.px, n.py, r * 0.5, n.px, n.py, r * 2.6);
          g.addColorStop(0, n.c);
          g.addColorStop(1, "transparent");
          ctx.globalAlpha = a * 0.35;
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(n.px, n.py, r * 2.6, 0, 7);
          ctx.fill();
          ctx.globalAlpha = a;
        }
        ctx.fillStyle = n.plan ? card : n.c;
        ctx.strokeStyle = n.c;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(n.px, n.py, r, 0, 7);
        ctx.fill();
        if (n.plan) ctx.stroke();
        if (n === sel || n === hover) {
          ctx.strokeStyle = ink;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(n.px, n.py, r + 4, 0, 7);
          ctx.stroke();
        }
        var show = n.kind !== "fact" || n === sel || n === hover || false;
        if (show) {
          var t = n.kind === "fact" && n.label.length > 34 ? n.label.slice(0, 32) + "…" : n.label;
          ctx.font =
            (n.kind === "you" ? "700 15px" : n.kind === "branch" ? "650 13px" : "400 12px") +
            " system-ui,-apple-system,sans-serif";
          ctx.textAlign = "center";
          ctx.fillStyle = n.kind === "you" ? col("--accent-ink") : n.kind === "branch" ? ink : muted;
          ctx.fillText(t, n.px, n.kind === "you" ? n.py + 5 : n.py - r - 7);
        }
      });
    ctx.globalAlpha = 1;
  }
  function at(x, y) {
    var best = null,
      bd = 1e9;
    N.forEach(function (n) {
      var d = Math.hypot(n.px - x, n.py - y);
      if (d < Math.max(14, n.r * n.pf + 6) && n.pz < bd) {
        bd = n.pz;
        best = n;
      }
    });
    return best;
  }
  function say(n) {
    return [
      n.label,
      n.kind === "fact"
        ? n.branch +
          (n.plan
            ? " · from your plan"
            : n.by === "coach"
              ? " · the coach remembered this from chat"
              : " · you added this")
        : n.kind === "branch"
          ? n.b.facts.length
            ? n.b.facts.length + (n.b.facts.length === 1 ? " thing" : " things") + " your coach knows"
            : n.b.hint
          : D.count + " things your coach knows about you",
    ];
  }
  return { draw: draw, at: at, say: say };
}

