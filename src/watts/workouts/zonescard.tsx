// "Time in zones" on a finished workout or session: a row that opens to a bar per zone, for power and for heart rate.

import { inOwnZones, type Zones } from "./zones.js";

export const zoneTime = (s: number) => {
  if (s < 60) return `${s} s`;
  const m = Math.round(s / 60);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}`;
};
const range = (tops: number[] | undefined, i: number, unit: string) =>
  !tops?.length
    ? ""
    : i === 0
      ? `up to ${tops[0]} ${unit}`
      : i >= tops.length
        ? `over ${tops[tops.length - 1]} ${unit}`
        : `${tops[i - 1] + 1}–${tops[i]} ${unit}`;
const share = (v: number, total: number) => {
  const pct = (v / total) * 100;
  return v > 0 && pct < 1 ? "<1%" : `${Math.round(pct)}%`;
};

/** A row per zone: what it covers, the time in it, its share of all the time and of the longest bar, its colour (1-7). */
export function zoneRows(list: number[], tops: number[] | undefined, unit: string) {
  const total = list.reduce((t, v) => t + v, 0),
    top = Math.max(...list);
  // Three zones (easy, moderate, hard) take the colours of easy, threshold and VO2max riding.
  const colour = (i: number) => (list.length === 3 ? [2, 4, 5][i] : Math.min(i + 1, 7));
  // The first five always, higher ones up to the last that was reached.
  const n = Math.max(Math.min(5, list.length), ...list.map((v, i) => (v > 0 ? i + 1 : 0)));
  return list.slice(0, n).map((v, i) => ({
    name: `Z${i + 1}`,
    range: range(tops, i, unit),
    time: v ? zoneTime(v) : "–",
    share: v ? share(v, total) : "",
    bar: v ? v / top : 0,
    zone: colour(i),
  }));
}
function Bars({ title, rows }: { title: string; rows: ReturnType<typeof zoneRows> }) {
  return (
    <div>
      <h3>{title}</h3>
      <ol>
        {rows.map((x) => (
          <li class={x.bar ? undefined : "none"}>
            <b>{x.name}</b>
            <span>{x.range}</span>
            <strong>{x.time}</strong>
            <em>{x.share}</em>
            <i aria-hidden="true">
              {x.bar ? <u style={`width:${(x.bar * 100).toFixed(1)}%;background:var(--z${x.zone})`}></u> : null}
            </i>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** tops: the rider's own heart rate zones, if they picked some; trace: the heart rate to count them from. */
export function zonesData(icu?: Zones | null, tops?: number[] | null, trace?: any) {
  const z = inOwnZones(icu, tops, trace),
    main = z?.p || z?.h;
  if (!z || !main) return null;
  return {
    hint: `${z.p ? "Power mostly" : "Mostly"} Z${main.indexOf(Math.max(...main)) + 1}`,
    parts: [
      ...(z.p ? [{ title: "Power", rows: zoneRows(z.p, z.pTop, "W") }] : []),
      ...(z.h ? [{ title: "Heart rate", rows: zoneRows(z.h, z.hTop, "bpm") }] : []),
    ],
  };
}
export function ZonesFold({ z, tops, trace }: { z?: Zones | null; tops?: number[] | null; trace?: any }) {
  const d = zonesData(z, tops, trace);
  return d ? (
    <details class="stepsx">
      <summary>
        <span>Time in zones</span>
        <em>{d.hint}</em>
      </summary>
      <div class="tiz">
        {d.parts.map((x) => (
          <Bars {...x} />
        ))}
      </div>
    </details>
  ) : null;
}
