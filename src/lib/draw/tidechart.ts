/** Tide and current curves as SVG strings: night shading, high/low labels, now marker, datum lines, hover tips. */
import type { Pt, Ext } from '../tide';
import { esc } from '../fmt';
import { nice } from './xy';

export interface ChartOpts {
  W?: number; H?: number; label: string; tz: string; units: 'm' | 'ft' | 'kn';
  fmtTime: (t: number) => string; fmtDay: (t: number) => string; fmtH: (v: number) => string;
  nights?: [number, number][]; now?: number; lines?: { y: number; label: string; cls?: string }[];
  dayTicks?: number[]; hourTicks?: number[]; current?: boolean; windows?: [number, number][]; compact?: boolean;
}
export function tideChart(series: { pts: Pt[]; cls?: string; label?: string }[], ext: Ext[], o: ChartOpts) {
  const W = o.W ?? 900, H = o.H ?? 300, L = 50, R = 14, T = 22, B = o.compact ? 24 : 40;
  const all = series.flatMap((s) => s.pts);
  if (!all.length) return '<p class="muted">No data</p>';
  const t0 = all[0].t, t1 = all[all.length - 1].t;
  let y0 = Math.min(...all.map((p) => p.h), ...(o.lines ?? []).map((l) => l.y)), y1 = Math.max(...all.map((p) => p.h), ...(o.lines ?? []).map((l) => l.y));
  if (o.current) { const m = Math.max(Math.abs(y0), Math.abs(y1)) * 1.1 || 1; y0 = -m; y1 = m; }
  else { const pad = (y1 - y0) * 0.12 || 0.2; y0 -= pad; y1 += pad; }
  const X = (t: number) => L + ((t - t0) / (t1 - t0)) * (W - L - R), Y = (v: number) => T + (1 - (v - y0) / (y1 - y0)) * (H - T - B);
  const g: string[] = [];
  for (const [a, b] of o.nights ?? []) if (b > t0 && a < t1) g.push(`<rect x="${X(Math.max(a, t0)).toFixed(1)}" y="${T}" width="${(X(Math.min(b, t1)) - X(Math.max(a, t0))).toFixed(1)}" height="${H - T - B}" class="night" />`);
  for (const [a, b] of o.windows ?? []) if (b > t0 && a < t1) g.push(`<rect x="${X(Math.max(a, t0)).toFixed(1)}" y="${T}" width="${(X(Math.min(b, t1)) - X(Math.max(a, t0))).toFixed(1)}" height="${H - T - B}" class="win" />`);
  const ys = nice(y1 - y0, o.compact ? 3 : 5);
  for (let v = Math.ceil(y0 / ys) * ys; v <= y1 + 1e-9; v += ys) g.push(`<line x1="${L}" x2="${W - R}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}" class="grid" /><text x="${L - 6}" y="${(Y(v) + 4).toFixed(1)}" class="tick end">${esc(o.fmtH(v))}</text>`);
  for (const t of o.hourTicks ?? []) if (t >= t0 && t <= t1) g.push(`<line x1="${X(t).toFixed(1)}" x2="${X(t).toFixed(1)}" y1="${T}" y2="${H - B}" class="grid soft" />${o.compact ? '' : `<text x="${X(t).toFixed(1)}" y="${H - B + 14}" class="tick mid">${esc(o.fmtTime(t))}</text>`}`);
  for (const t of o.dayTicks ?? []) if (t >= t0 && t <= t1) g.push(`<line x1="${X(t).toFixed(1)}" x2="${X(t).toFixed(1)}" y1="${T - 8}" y2="${H - B}" class="axis" /><text x="${(X(t) + 4).toFixed(1)}" y="${T - 10}" class="tick lbl">${esc(o.fmtDay(t))}</text>`);
  for (const l of o.lines ?? []) if (l.y >= y0 && l.y <= y1) g.push(`<line x1="${L}" x2="${W - R}" y1="${Y(l.y).toFixed(1)}" y2="${Y(l.y).toFixed(1)}" class="${l.cls ?? 'ref'}" /><text x="${W - R - 4}" y="${(Y(l.y) - 4).toFixed(1)}" class="tick end lbl">${esc(l.label)}</text>`);
  if (o.current) g.push(`<line x1="${L}" x2="${W - R}" y1="${Y(0)}" y2="${Y(0)}" class="axis" />${o.units === 'kn' ? `<text x="${L + 4}" y="${Y(y1 * 0.82)}" class="tick lbl">flood</text><text x="${L + 4}" y="${Y(y0 * 0.82) + 4}" class="tick lbl">ebb</text>` : ''}`);
  series.forEach((s, i) => {
    const d = s.pts.map((p, k) => `${k ? 'L' : 'M'}${X(p.t).toFixed(1)},${Y(p.h).toFixed(1)}`).join('');
    if (i === 0 && series.length === 1 && !o.current) g.push(`<path d="${d}L${X(s.pts[s.pts.length - 1].t).toFixed(1)},${H - B}L${X(s.pts[0].t).toFixed(1)},${H - B}Z" class="water" />`);
    g.push(`<path d="${d}" class="tl ${s.cls ?? 's-a'}" />`);
  });
  if (o.now != null && o.now >= t0 && o.now <= t1) {
    const near = all.reduce((a, b) => (Math.abs(b.t - o.now!) < Math.abs(a.t - o.now!) ? b : a));
    g.push(`<line x1="${X(o.now).toFixed(1)}" x2="${X(o.now).toFixed(1)}" y1="${T}" y2="${H - B}" class="nowl" /><circle cx="${X(o.now).toFixed(1)}" cy="${Y(near.h).toFixed(1)}" r="5.5" class="nowd" />`);
  }
  if (!o.compact || ext.length < 40) for (const e of ext) {
    const x = X(e.time.getTime()), y = Y(e.level), up = e.high;
    g.push(`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3.5" class="ex ${up ? 'hw' : 'lw'}" />`);
    if (!o.compact) g.push(`<text x="${x.toFixed(1)}" y="${(up ? y - 9 : y + 17).toFixed(1)}" class="tick mid exl">${esc(o.fmtTime(e.time.getTime()))} · ${esc(o.fmtH(e.level))}</text>`);
  }
  // hover columns
  const n = Math.min(160, Math.round((W - L - R) / 6)), base = series[0].pts;
  for (let i = 0; i < n; i++) {
    const tt = t0 + ((t1 - t0) * (i + 0.5)) / n, p = base.reduce((a, b) => (Math.abs(b.t - tt) < Math.abs(a.t - tt) ? b : a));
    const extra = series.slice(1).map((s) => { const q = s.pts.reduce((a, b) => (Math.abs(b.t - tt) < Math.abs(a.t - tt) ? b : a)); return `\n${s.label ?? ''} ${o.fmtH(q.h)}`; }).join('');
    g.push(`<rect x="${(L + ((W - L - R) * i) / n).toFixed(1)}" y="${T}" width="${((W - L - R) / n).toFixed(1)}" height="${H - T - B}" class="hit" data-tip="${esc(`${o.fmtDay(p.t)} ${o.fmtTime(p.t)}\n${series.length > 1 ? (series[0].label ?? '') + ' ' : ''}${o.fmtH(p.h)}${extra}`)}" />`);
  }
  return `<svg viewBox="0 0 ${W} ${H}" class="chart tide" role="img" aria-label="${esc(o.label)}">${g.join('')}</svg>`;
}
