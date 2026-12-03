/** Time, date and height formatting in the chosen zone (station, device or UTC) and units. */
import { settings } from './data';

export const FT = 3.28084;
export const hz = (m: number, d = 2) => (settings.units === 'ft' ? (m * FT).toFixed(d === 2 ? 1 : d) : m.toFixed(d));
export const hu = () => (settings.units === 'ft' ? 'ft' : 'm');
export const h = (m: number, d = 2) => `${hz(m, d)} ${hu()}`;
export const kn = (v: number) => `${Math.abs(v).toFixed(1)} kn`;

export function zoneOf(stationTz: string) { const z = settings.zone; return z === 'utc' ? 'UTC' : z === 'device' ? Intl.DateTimeFormat().resolvedOptions().timeZone : stationTz; }
const cache = new Map<string, Intl.DateTimeFormat>();
const fmt = (tz: string, o: Intl.DateTimeFormatOptions) => {
  const k = tz + JSON.stringify(o);
  if (!cache.has(k)) cache.set(k, new Intl.DateTimeFormat('en-GB', { timeZone: tz, ...o }));
  return cache.get(k)!;
};
export const time = (d: Date | number, tz: string) => fmt(tz, { hour: '2-digit', minute: '2-digit', hour12: settings.clock === '12h' }).format(d);
export const dateS = (d: Date | number, tz: string) => fmt(tz, { weekday: 'short', day: 'numeric', month: 'short' }).format(d);
export const dateL = (d: Date | number, tz: string) => fmt(tz, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(d);
export const dayNum = (d: Date | number, tz: string) => fmt(tz, { day: 'numeric' }).format(d);
export const wk = (d: Date | number, tz: string) => fmt(tz, { weekday: 'short' }).format(d);

/** offset of a zone at an instant, in minutes */
export function tzOffset(tz: string, at: Date | number = Date.now()) {
  const p = fmt(tz, { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).formatToParts(at);
  const g = (t: string) => +(p.find((x) => x.type === t)?.value ?? 0);
  const asUTC = Date.UTC(g('year'), g('month') - 1, g('day'), g('hour') % 24, g('minute'), g('second'));
  return Math.round((asUTC - Math.floor(+at / 1000) * 1000) / 60000);
}
export const offLabel = (tz: string, at?: Date | number) => { if (tz === 'UTC') return 'UTC'; const o = tzOffset(tz, at), s = o < 0 ? '−' : '+', a = Math.abs(o); return `UTC${s}${String(Math.floor(a / 60)).padStart(2, '0')}:${String(a % 60).padStart(2, '0')}`; };
/** midnight (as an instant) of the local day containing `at`, plus `days` */
export function dayStart(tz: string, at: Date | number = Date.now(), days = 0) {
  const p = fmt(tz, { year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(at);
  const g = (t: string) => +(p.find((x) => x.type === t)?.value ?? 0);
  const guess = Date.UTC(g('year'), g('month') - 1, g('day') + days);
  let t = guess - tzOffset(tz, guess) * 60000;
  t = guess - tzOffset(tz, t) * 60000; // second pass across DST changes
  return new Date(t);
}
/** local Y-M-D of an instant */
export function ymd(tz: string, at: Date | number) {
  const p = fmt(tz, { year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(at);
  const g = (t: string) => p.find((x) => x.type === t)?.value ?? '';
  return `${g('year')}-${g('month')}-${g('day')}`;
}
/** instant for a local Y-M-D 00:00 */
export function fromYmd(tz: string, s: string) {
  const [y, m, d] = s.split('-').map(Number), guess = Date.UTC(y, m - 1, d);
  let t = guess - tzOffset(tz, guess) * 60000; t = guess - tzOffset(tz, t) * 60000;
  return new Date(t);
}
export const dur = (ms: number) => { const m = Math.round(Math.abs(ms) / 60000), hh = Math.floor(m / 60); return hh ? `${hh} h ${String(m % 60).padStart(2, '0')} min` : `${m} min`; };
