/** Sun and Moon for a place and day (SunCalc), moon phase events, and the night intervals for shading charts. */
import SunCalc from 'suncalc';

export interface SunDay { rise: Date | null; set: Date | null; dawn: Date | null; dusk: Date | null; noon: Date }
export function sunDay(day: Date, la: number, lo: number): SunDay {
  const t = SunCalc.getTimes(new Date(day.getTime() + 12 * 3600e3), la, lo);
  const ok = (d: Date) => (d && isFinite(d.getTime()) ? d : null);
  return { rise: ok(t.sunrise), set: ok(t.sunset), dawn: ok(t.dawn), dusk: ok(t.dusk), noon: t.solarNoon };
}
/** dark intervals (sun below the horizon) between a and b, sampled every 10 min */
export function nights(a: number, b: number, la: number, lo: number): [number, number][] {
  const out: [number, number][] = []; let start: number | null = null;
  for (let t = a; t <= b; t += 600e3) {
    const alt = SunCalc.getPosition(new Date(t), la, lo).altitude;
    if (alt < -0.833 * Math.PI / 180) { if (start == null) start = t; }
    else if (start != null) { out.push([start, t]); start = null; }
  }
  if (start != null) out.push([start, b]);
  return out;
}
export function moon(at: Date, la: number, lo: number) {
  const il = SunCalc.getMoonIllumination(at), times = SunCalc.getMoonTimes(at, la, lo);
  const phase = il.phase; // 0 new, 0.25 first quarter, 0.5 full, 0.75 last quarter
  const name = phase < 0.03 || phase > 0.97 ? 'New moon' : phase < 0.22 ? 'Waxing crescent' : phase < 0.28 ? 'First quarter' : phase < 0.47 ? 'Waxing gibbous' : phase < 0.53 ? 'Full moon' : phase < 0.72 ? 'Waning gibbous' : phase < 0.78 ? 'Last quarter' : 'Waning crescent';
  return { phase, fraction: il.fraction, name, rise: times.rise ?? null, set: times.set ?? null, distance: SunCalc.getMoonPosition(at, la, lo).distance };
}
/** next principal phases after `from` (bisection on the phase angle) */
export function phaseEvents(from: Date, days = 45) {
  const out: { time: Date; kind: 'new' | 'first' | 'full' | 'last' }[] = [];
  const ph = (t: number) => SunCalc.getMoonIllumination(new Date(t)).phase;
  const targets: [number, 'new' | 'first' | 'full' | 'last'][] = [[0, 'new'], [0.25, 'first'], [0.5, 'full'], [0.75, 'last']];
  const rel = (p: number, x: number) => ((p - x + 1.5) % 1) - 0.5; // signed distance in (−0.5, 0.5]
  const step = 3 * 3600e3, end = from.getTime() + days * 86400e3;
  for (let t = from.getTime(); t < end; t += step) {
    const a = ph(t), b = ph(t + step);
    for (const [x, kind] of targets) {
      const ra = rel(a, x), rb = rel(b, x);
      if (ra < 0 && rb >= 0 && rb - ra < 0.5) {
        let lo = t, hi = t + step;
        for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2; if (rel(ph(m), x) < 0) lo = m; else hi = m; }
        out.push({ time: new Date((lo + hi) / 2), kind });
      }
    }
  }
  return out;
}
/** perigee proximity: Moon distance in km at noon UTC of each day; minima are perigees (bigger tides) */
export function moonDistance(at: Date) { return SunCalc.getMoonPosition(at, 0, 0).distance; }
