// The Watts Next mark for the canvases that carry it (share.tsx, year.tsx): the app icon, scripts/icon/icon.svg.
// logo(c,x,y,s) draws it s wide at (x,y); the page's own rr() draws the rounded boxes.
// bare leaves out the green tile, for a card that is green itself.
export const LOGO_JS = `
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
`;
