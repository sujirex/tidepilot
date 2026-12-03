/**
 * Station records and tide/current predictions. Harmonic prediction is done by @neaps/tide-predictor
 * (full astronomical arguments and nodal corrections; Schureman for NOAA stations, IHO otherwise) from
 * each station's published constituents. Subordinate stations use their reference station's
 * constituents with the published time and height offsets.
 */
import { useStation, createTidePredictor } from '@neaps/tide-predictor';

export type HC = [string, number, number];
export interface Rec {
  s: string; n: string; la: number; lo: number; tz: string; k: 't' | 'c'; ty: 'r' | 's';
  loc: string | null; rg: string | null; co: string | null; cc: string | null; ct: string | null; ctx: string | null;
  cd: string | null; d: Record<string, number>; b: [number, number] | null;
  src: { n?: string; id?: string; u?: string | null }; at: string; lic: { t?: string; u?: string | null };
  ep: { start: string; end: string } | null; q: number | null; disc: string | null; nc: 'iho' | 'schureman';
  hc?: HC[]; ref?: string; off?: SubOffsets; F: number; rng: number; unv?: 1; z0?: number;
  cur?: { fd?: number; ed?: number; mf?: number; off?: CurOffsets };
  /** constants fitted by TidePilot (port tide table or live gauge) */
  fit?: { method: 'table-hourly' | 'table-extremes' | 'gauge-30d'; n: number; rms?: number; period: string; code?: string; validation: { tRms?: number; tMax?: number; hRms?: number; hMax?: number; n?: number; cvRms?: number } };
  /** IOC Sea Level Station Monitoring Facility code of a live gauge at this station */
  gauge?: string | null;
}
export interface SubOffsets { reference: string; time: { high: number; low: number }; height: { high: number; low: number; type: 'ratio' | 'fixed' } }
export interface CurOffsets { reference: string; flood_speed_ratio?: number; ebb_speed_ratio?: number; flood_time?: number; ebb_time?: number; slack_before_flood?: number; slack_before_ebb?: number }
export type IndexRow = [string, string, number, number, string, string, 't' | 'c', 'r' | 's', number, number, string, 1?];
export interface Ext { time: Date; level: number; high: boolean }
export interface Pt { t: number; h: number }

/** the station object the predictor expects */
function toStation(rec: Rec, ref: Rec) {
  return {
    id: rec.s, name: rec.n, continent: rec.ct ?? '', country: rec.co ?? '', region: rec.rg ?? undefined, timezone: rec.tz, disclaimers: '',
    latitude: rec.la, longitude: rec.lo, source: { name: rec.src.n ?? '', id: rec.src.id ?? '', url: rec.src.u ?? '' },
    datums: rec.ty === 's' ? ref.d : rec.d, chart_datum: (rec.ty === 's' ? ref.cd : rec.cd) ?? undefined,
    type: rec.ty === 'r' ? ('reference' as const) : ('subordinate' as const),
    harmonic_constituents: (ref.hc ?? []).map(([name, amplitude, phase]) => ({ name, amplitude, phase })),
    offsets: rec.ty === 's' && rec.off ? rec.off : undefined,
  };
}

export interface Predictor {
  rec: Rec; ref: Rec; datum: string | undefined; units: 'm' | 'kn';
  level(t: Date): number;
  series(start: Date, end: Date, stepMin?: number): Pt[];
  extremes(start: Date, end: Date): Ext[];
}

/** tide predictor; heights in metres above the station's chart datum */
export function tidePredictor(rec: Rec, ref: Rec = rec): Predictor {
  const st = useStation(toStation(rec, ref) as never);
  const opt = { nodeCorrections: ref.nc } as const;
  const sub = rec.ty === 's';
  const out: Predictor = {
    rec, ref, datum: st.defaultDatum ?? rec.cd ?? undefined, units: 'm',
    // the library's single-time call snaps to a 10-minute grid; interpolate a 1-minute timeline instead
    level: (t) => { const tl = st.getTimelinePrediction({ start: new Date(t.getTime() - 60e3), end: new Date(t.getTime() + 60e3), timeFidelity: 60, ...opt }).timeline; const i = tl.findIndex((q) => q.time.getTime() >= t.getTime()); if (i <= 0) return tl[0].level; const a = tl[i - 1], b = tl[i], f = (t.getTime() - a.time.getTime()) / (b.time.getTime() - a.time.getTime() || 1); return a.level + (b.level - a.level) * f; },
    series(start, end, stepMin = 6) {
      const tl = st.getTimelinePrediction({ start, end, timeFidelity: stepMin * 60, ...opt }).timeline;
      return tl.map((p) => ({ t: p.time.getTime(), h: p.level }));
    },
    extremes(start, end) {
      // pad so extremes near the window edges are found, then trim
      const pad = 8 * 3600e3;
      const ex = st.getExtremesPrediction({ start: new Date(start.getTime() - pad), end: new Date(end.getTime() + pad), ...opt }).extremes;
      return ex.filter((e) => e.time >= start && e.time < end).map((e) => ({ time: e.time, level: e.level, high: e.high }));
    },
  };
  if (sub) {
    // subordinate: the continuous curve is the reference curve shifted and scaled between the corrected extremes
    out.series = (start, end, stepMin = 6) => subordinateSeries(out, start, end, stepMin);
    out.level = (t) => { const s = subordinateSeries(out, new Date(t.getTime() - 1), new Date(t.getTime() + 1), 1); return s.length ? s[0].h : NaN; };
  }
  return out;
}
/** smooth curve through the subordinate extremes (half-cosine between successive HW and LW) */
function subordinateSeries(p: Predictor, start: Date, end: Date, stepMin: number): Pt[] {
  const pad = 16 * 3600e3, ex = p.extremes(new Date(start.getTime() - pad), new Date(end.getTime() + pad));
  const out: Pt[] = [];
  for (let t = start.getTime(); t <= end.getTime(); t += stepMin * 60e3) {
    let i = 0; while (i < ex.length - 1 && ex[i + 1].time.getTime() < t) i++;
    const a = ex[i], b = ex[i + 1];
    if (!a || !b) continue;
    const f = (t - a.time.getTime()) / (b.time.getTime() - a.time.getTime());
    out.push({ t, h: a.level + ((b.level - a.level) * (1 - Math.cos(Math.PI * Math.min(1, Math.max(0, f))))) / 2 });
  }
  return out;
}

/** current predictor: speed in knots along the flood direction (+ flood, − ebb) */
export function currentPredictor(rec: Rec, ref: Rec = rec): Predictor {
  const hc = (ref.hc ?? []).map(([name, amplitude, phase]) => ({ name, amplitude, phase }));
  const pr = createTidePredictor(hc as never, { offset: ref.cur?.mf ?? 0, nodeCorrections: ref.nc } as never) as unknown as {
    getTimelinePrediction(o: { start: Date; end: Date; timeFidelity?: number }): { time: Date; level: number }[];
  };
  const o = rec.ty === 's' ? rec.cur?.off : undefined;
  // timeline per UTC day at 2-minute spacing, interpolated (the single-time call snaps to 10 minutes)
  const dayCache = new Map<number, Float64Array>(), STEP = 120e3;
  const raw = (t: number) => {
    const key = Math.floor(t / 86400e3);
    if (!dayCache.has(key)) {
      const tl = pr.getTimelinePrediction({ start: new Date(key * 86400e3), end: new Date((key + 1) * 86400e3 + STEP), timeFidelity: STEP / 1000 });
      dayCache.set(key, Float64Array.from(tl.map((q) => q.level)));
    }
    const arr = dayCache.get(key)!, x = (t - key * 86400e3) / STEP, i = Math.min(arr.length - 2, Math.floor(x)), f = x - i;
    return arr[i] * (1 - f) + arr[i + 1] * f;
  };
  const rawSeries = (a: number, b: number, step: number) => { const out: Pt[] = []; for (let t = a; t <= b; t += step) out.push({ t, h: raw(t) }); return out; };
  /** turning points (max flood/ebb) and zero crossings of a sampled current */
  const events = (s: Pt[]) => {
    const ev: { t: number; v: number; kind: 'fl' | 'eb' | 'sf' | 'se' }[] = [];
    for (let i = 1; i < s.length - 1; i++) {
      const a = s[i - 1].h, b = s[i].h, c = s[i + 1].h;
      if (b > 0 && b >= a && b > c) ev.push({ t: s[i].t, v: b, kind: 'fl' });
      if (b < 0 && b <= a && b < c) ev.push({ t: s[i].t, v: b, kind: 'eb' });
      if (a < 0 && b >= 0) ev.push({ t: s[i - 1].t + (a / (a - b)) * (s[i].t - s[i - 1].t), v: 0, kind: 'sf' });
      if (a > 0 && b <= 0) ev.push({ t: s[i - 1].t + (a / (a - b)) * (s[i].t - s[i - 1].t), v: 0, kind: 'se' });
    }
    return ev;
  };
  let val: (t: number) => number = raw;
  if (o) {
    // subordinate current (NOAA method): shift and scale the reference's max flood, max ebb and slacks,
    // then join them with quarter-sine arcs
    const m = 60e3, cache = new Map<number, { t: number; v: number }[]>();
    const subEvents = (t: number) => {
      const key = Math.floor(t / 86400e3);
      if (!cache.has(key)) {
        const a = key * 86400e3 - 30 * 3600e3, b = (key + 1) * 86400e3 + 30 * 3600e3;
        const ev = events(rawSeries(a, b, 4 * m)).map((e) => e.kind === 'fl' ? { t: e.t + (o.flood_time ?? 0) * m, v: e.v * (o.flood_speed_ratio ?? 1) }
          : e.kind === 'eb' ? { t: e.t + (o.ebb_time ?? 0) * m, v: e.v * (o.ebb_speed_ratio ?? 1) }
          : e.kind === 'sf' ? { t: e.t + (o.slack_before_flood ?? 0) * m, v: 0 } : { t: e.t + (o.slack_before_ebb ?? 0) * m, v: 0 });
        cache.set(key, ev.sort((x, y) => x.t - y.t));
      }
      return cache.get(key)!;
    };
    val = (t: number) => {
      const ev = subEvents(t); let i = 0; while (i < ev.length - 2 && ev[i + 1].t <= t) i++;
      const a = ev[i], b = ev[i + 1]; if (!a || !b) return 0;
      const f = Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t)));
      if (a.v === 0) return b.v * Math.sin((f * Math.PI) / 2); // slack → max
      if (b.v === 0) return a.v * Math.cos((f * Math.PI) / 2); // max → slack
      return a.v + ((b.v - a.v) * (1 - Math.cos(Math.PI * f))) / 2;
    };
  }
  const series = (start: Date, end: Date, stepMin = 6) => {
    const out: Pt[] = [];
    for (let t = start.getTime(); t <= end.getTime(); t += stepMin * 60e3) out.push({ t, h: val(t) });
    return out;
  };
  return {
    rec, ref, datum: undefined, units: 'kn', level: (t) => val(t.getTime()), series,
    extremes(start, end) { // max flood (high) and max ebb (low); ignore ripples under 0.05 kn
      const s = series(new Date(start.getTime() - 3600e3), new Date(end.getTime() + 3600e3), 2), out: Ext[] = [];
      for (const e of events(s)) if ((e.kind === 'fl' || e.kind === 'eb') && Math.abs(e.v) >= 0.05) out.push({ time: new Date(e.t), level: e.v, high: e.kind === 'fl' });
      return out.filter((e) => e.time >= start && e.time < end);
    },
  };
}
/** slack water: zero crossings of the current */
export function slacks(p: Predictor, start: Date, end: Date) {
  const s = p.series(start, end, 2), out: { time: Date; toFlood: boolean }[] = [];
  for (let i = 1; i < s.length; i++) if (Math.sign(s[i - 1].h) !== Math.sign(s[i].h) && s[i - 1].h !== 0) {
    const f = s[i - 1].h / (s[i - 1].h - s[i].h);
    out.push({ time: new Date(s[i - 1].t + f * (s[i].t - s[i - 1].t)), toFlood: s[i].h > 0 });
  }
  return out;
}
export const predictor = (rec: Rec, ref?: Rec) => (rec.k === 'c' ? currentPredictor(rec, ref) : tidePredictor(rec, ref));

/** classification by form factor F = (K1 + O1) / (M2 + S2) */
export function regimeOf(F: number) {
  if (F < 0.25) return { key: 'sd', label: 'Semidiurnal', note: 'two nearly equal high and low waters a day' };
  if (F < 1.5) return { key: 'ms', label: 'Mixed, mainly semidiurnal', note: 'two tides a day with clear inequality' };
  if (F < 3) return { key: 'md', label: 'Mixed, mainly diurnal', note: 'one or two tides a day, often one dominant' };
  return { key: 'd', label: 'Diurnal', note: 'one high and one low water a day for much of the month' };
}
/** constituent species from the name: 0 long period, 1 diurnal, 2 semidiurnal, 3+ shallow water */
export function species(name: string): number {
  const n = name.toUpperCase();
  if (/^(SA|SSA|MM|MF|MSF|MSM|MTM|MSQM|MSQ|MSTM|SA_KV|MM_KV|MF_KV)$/.test(n)) return 0;
  const m = n.match(/(\d)$/); if (m) return +m[1];
  if (/^(RHO|SGM|CHI|PI|PSI|PHI|THETA|TAU|BET|UPS)$/.test(n)) return 1;
  return 2;
}
