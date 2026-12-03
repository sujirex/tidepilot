/** Live observed water level (IOC gauges via /api/gauge) against the prediction: observed, predicted, surge. */
import type { Predictor, Rec } from '../lib/tide';
import { tideChart } from '../lib/draw/tidechart';
import { time, dateS, zoneOf, h as fh, dur, dayStart } from './fmtt';
import { esc } from '../lib/fmt';

export interface Live { obs: { t: number; h: number }[]; pred: { t: number; h: number }[]; resid: { t: number; h: number }[]; offset: number; last: number; rms: number; sensor: string }
export async function loadLive(rec: Rec, p: Predictor): Promise<Live | null> {
  if (!rec.gauge) return null;
  const r = await fetch(`/api/gauge?code=${encodeURIComponent(rec.gauge)}`);
  if (!r.ok) throw new Error('The live gauge feed is not answering right now.');
  const j = await r.json() as { points: [number, number][]; sensor?: string; error?: string };
  if (j.error || !j.points?.length) throw new Error(j.error ? `Live gauge: ${j.error}` : 'No recent data from this gauge.');
  const pts = j.points.map(([t, h]) => ({ t: t * 1000, h }));
  const start = new Date(pts[0].t), end = new Date(Math.max(pts[pts.length - 1].t, Date.now()) + 6 * 3600e3);
  const ser = p.series(start, end, 6), at = (t: number) => { const i = Math.round((t - ser[0].t) / 360e3); return ser[Math.max(0, Math.min(ser.length - 1, i))].h; };
  // the gauge's zero is not chart datum: align on the median difference over the window
  const d = pts.map((q) => q.h - at(q.t)).sort((a, b) => a - b), offset = d[d.length >> 1];
  const obs = pts.map((q) => ({ t: q.t, h: q.h - offset })), resid = obs.map((q) => ({ t: q.t, h: q.h - at(q.t) }));
  const good = resid.filter((q) => Math.abs(q.h) < 1.5), rms = Math.sqrt(good.reduce((s, q) => s + q.h * q.h, 0) / Math.max(1, good.length));
  return { obs, pred: ser, resid, offset, last: pts[pts.length - 1].t, rms, sensor: j.sensor ?? '' };
}
export function livePanel(rec: Rec, L: Live) {
  const tz = zoneOf(rec.tz), last = L.obs[L.obs.length - 1], lastRes = L.resid[L.resid.length - 1], age = Date.now() - L.last;
  const t0 = L.obs[0].t, t1 = L.pred[L.pred.length - 1].t, dayTicks: number[] = [], hourTicks: number[] = [];
  for (let d = 0; d <= 4; d++) { const x = dayStart(tz, t0, d).getTime(); if (x <= t1) dayTicks.push(x); }
  for (const d of dayTicks) for (let k = 6; k < 24; k += 6) { const x = d + k * 3600e3; if (x > t0 && x < t1) hourTicks.push(x); }
  const W = 980, chart = tideChart([{ pts: L.pred, cls: 's-h dashed', label: 'Predicted' }, { pts: L.obs, cls: 's-a', label: 'Observed' }], [], {
    W, H: 280, label: `Observed and predicted water level at ${rec.n}, last two days`, tz, units: 'm', fmtTime: (t) => time(t, tz), fmtDay: (t) => dateS(t, tz), fmtH: (x) => x.toFixed(2), now: Date.now(), hourTicks, dayTicks,
  });
  const res = tideChart([{ pts: L.resid, cls: 's-b', label: 'Observed − predicted' }], [], { W, H: 170, label: 'Difference between observed and predicted (surge and error)', tz, units: 'm', fmtTime: (t) => time(t, tz), fmtDay: (t) => dateS(t, tz), fmtH: (x) => x.toFixed(2), current: true, compact: true, hourTicks, dayTicks });
  return `<div class="card live"><h2><span class="pulse" aria-hidden="true"></span>Live gauge <small>${esc(rec.gauge ?? '')} · ${esc(L.sensor)} · last reading ${esc(time(L.last, tz))} (${dur(age)} ago)</small></h2>
    <div class="grid g3"><div class="kpi"><span>Observed now</span><strong>${esc(fh(last.h))}</strong><small>aligned to the predicted mean</small></div>
      <div class="kpi ${Math.abs(lastRes.h) > 0.3 ? 'warn' : ''}"><span>Observed − predicted</span><strong>${lastRes.h >= 0 ? '+' : '−'}${esc(fh(Math.abs(lastRes.h)))}</strong><small>${Math.abs(lastRes.h) < 0.1 ? 'as predicted' : lastRes.h > 0 ? 'water higher than predicted' : 'water lower than predicted'}</small></div>
      <div class="kpi"><span>Agreement, 2 days</span><strong>${(L.rms * 100).toFixed(0)} cm</strong><small>RMS difference</small></div></div>
    <div class="legend"><span class="lg"><i class="sw s-a"></i>observed</span><span class="lg"><i class="sw s-h dash"></i>predicted</span></div>
    <div class="scroll-x" data-label="Observed and predicted"><div class="chartw">${chart}</div></div>
    <div class="scroll-x" data-label="Difference"><div class="chartw">${res}</div></div>
    <p class="fine">Raw readings from the IOC Sea Level Station Monitoring Facility (VLIZ/IOC, doi:10.14284/482), relayed every 5 minutes, not quality-controlled. The gauge's zero is not chart datum, so the observed curve is shifted by ${L.offset.toFixed(2)} m to match the predicted mean. The difference is weather (wind, pressure, surge), river flow, seiches — and prediction error.</p></div>`;
}
