// "Time in zones" on a finished workout or session: a row that opens to a bar per zone, for power and for heart rate.

import { inOwnZones, type Zones } from "./zones.js";

export const zoneTime = (s: number) => {
  if (s < 60) return `${s} s`;
  const m = Math.round(s / 60);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}`;
};
const range = (tops: number[] | undefined, i: number, unit: string) =>
  !tops?.length ? "" : i === 0 ? `up to ${tops[0]} ${unit}` : i >= tops.length ? `over ${tops[tops.length - 1]} ${unit}` : `${tops[i - 1] + 1}–${tops[i]} ${unit}`;
const share = (v: number, total: number) => {
  const pct = (v / total) * 100;
  return v > 0 && pct < 1 ? "<1%" : `${Math.round(pct)}%`;
};

function Bars({ title, list, tops, unit }: { title: string; list: number[]; tops?: number[]; unit: string }) {
  const total = list.reduce((t, v) => t + v, 0), top = Math.max(...list);
  // Three zones (easy, moderate, hard) take the colours of easy, threshold and VO2max riding.
  const colour = (i: number) => (list.length === 3 ? [2, 4, 5][i] : Math.min(i + 1, 6));
  // The first five always, higher ones up to the last that was reached.
  const n = Math.max(Math.min(5, list.length), ...list.map((v, i) => (v > 0 ? i + 1 : 0)));
  return (
    <div>
      <h3>{title}</h3>
      <ol>
        {list.slice(0, n).map((v, i) => (
          <li class={v ? undefined : "none"}>
            <b>Z{i + 1}</b>
            <span>{range(tops, i, unit)}</span>
            <strong>{v ? zoneTime(v) : "–"}</strong>
            <em>{v ? share(v, total) : ""}</em>
            <i aria-hidden="true">{v ? <u style={`width:${((v / top) * 100).toFixed(1)}%;background:var(--z${colour(i)})`}></u> : null}</i>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** tops: the rider's own heart rate zones, if they picked some; trace: the heart rate to count them from. */
export function ZonesFold({ z: icu, tops, trace }: { z?: Zones | null; tops?: number[] | null; trace?: any }) {
  const z = inOwnZones(icu, tops, trace);
  const main = z?.p || z?.h;
  if (!z || !main) return null;
  const most = main.indexOf(Math.max(...main));
  return (
    <details class="stepsx">
      <summary>
        <span>Time in zones</span>
        <em>{z.p ? "Power mostly" : "Mostly"} Z{most + 1}</em>
      </summary>
      <div class="tiz">
        {z.p ? <Bars title="Power" list={z.p} tops={z.pTop} unit="W" /> : null}
        {z.h ? <Bars title="Heart rate" list={z.h} tops={z.hTop} unit="bpm" /> : null}
      </div>
    </details>
  );
}
