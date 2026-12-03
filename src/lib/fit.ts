/**
 * Harmonic analysis: fit tidal constituents to observed water levels by least squares, using the same
 * astronomical arguments and nodal corrections as the predictor, so fitted constants plug straight in.
 * Model: h(t) = Z0 + Σ f·(a·cos(V+u) + b·sin(V+u)),  H = √(a²+b²), g = atan2(b, a).
 * For records shorter than ~6 months, K2 and P1 cannot be separated from S2 and K1; they are inferred
 * with the equilibrium ratios (K2 = 0.272·S2, P1 = 0.331·K1, same phase), as is standard practice.
 */
import { constituents as C, astro } from '@neaps/tide-predictor';
import type { HC } from './tide';

const D2R = Math.PI / 180;
/** constituents that a record of `days` length can resolve (Rayleigh criterion, with inference for K2/P1) */
export function choose(days: number): string[] {
  const base = ['M2', 'S2', 'N2', 'K1', 'O1', 'M4', 'MS4'];
  if (days >= 14) base.push('MN4', 'M6', 'Q1', 'MK3', '2N2');
  if (days >= 60) base.push('J1', 'MU2', 'L2', 'NU2', '2MS6', 'SN4', 'MSF');
  if (days >= 180) base.push('K2', 'P1', 'T2', 'SSA');
  return base.filter((n) => C[n]);
}
/** remove saturated values and spikes: points far from a running median of the surrounding ~2 hours */
export function despike(obs: [number, number][], win = 6): [number, number][] {
  const pts = obs.filter((p) => isFinite(p[1])).sort((a, b) => a[0] - b[0]);
  const max = Math.max(...pts.map((p) => p[1])), atMax = pts.filter((p) => p[1] === max).length;
  const base = atMax >= 3 ? pts.filter((p) => p[1] < max) : pts;
  const med = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };
  const dev = base.map((p, i) => Math.abs(p[1] - med(base.slice(Math.max(0, i - win), i + win + 1).map((q) => q[1]))));
  const mad = med(dev) || 0.01;
  return base.filter((_, i) => dev[i] < Math.max(8 * mad, 0.08));
}
const INFER: Record<string, [string, number]> = { S2: ['K2', 0.272], K1: ['P1', 0.331] };

/** solve the normal equations (Cholesky with tiny ridge) */
function solve(A: number[][], b: number[]) {
  const n = b.length, L = A.map((r) => r.slice());
  for (let i = 0; i < n; i++) L[i][i] += 1e-9 * (L[i][i] || 1);
  for (let j = 0; j < n; j++) {
    for (let k = 0; k < j; k++) L[j][j] -= L[j][k] ** 2;
    L[j][j] = Math.sqrt(Math.max(L[j][j], 1e-12));
    for (let i = j + 1; i < n; i++) { for (let k = 0; k < j; k++) L[i][j] -= L[i][k] * L[j][k]; L[i][j] /= L[j][j]; }
  }
  const y = new Array(n).fill(0), x = new Array(n).fill(0);
  for (let i = 0; i < n; i++) { let s = b[i]; for (let k = 0; k < i; k++) s -= L[i][k] * y[k]; y[i] = s / L[i][i]; }
  for (let i = n - 1; i >= 0; i--) { let s = y[i]; for (let k = i + 1; k < n; k++) s -= L[k][i] * x[k]; x[i] = s / L[i][i]; }
  return x;
}

export interface FitResult { z0: number; hc: HC[]; rms: number; n: number; days: number; start: number; end: number; rejected: number; names: string[] }
/** obs: [unix seconds, metres]. Call despike() first; the fit then rejects points beyond 3.5σ, three passes. */
export function fitHarmonics(obs: [number, number][], names?: string[], fundamentals?: unknown): FitResult {
  const pts = obs.filter((p) => isFinite(p[1])).sort((a, b) => a[0] - b[0]);
  const days = (pts[pts.length - 1][0] - pts[0][0]) / 86400;
  const use = (names ?? choose(days)).filter((n) => C[n]);
  const cols = (t: number) => {
    const a = astro(new Date(t * 1000)), row: number[] = [1];
    for (const n of use) {
      let c = 0, s = 0;
      const add = (name: string, k: number) => { const con = C[name]; const corr = con.correction(a, fundamentals as never); const arg = (con.value(a) + corr.u) * D2R; c += k * corr.f * Math.cos(arg); s += k * corr.f * Math.sin(arg); };
      add(n, 1);
      if (INFER[n] && !use.includes(INFER[n][0]) && C[INFER[n][0]]) add(INFER[n][0], INFER[n][1]);
      row.push(c, s);
    }
    return row;
  };
  const rows = pts.map((p) => cols(p[0]));
  const run = (mask: boolean[]) => {
    const m = rows[0].length, A = Array.from({ length: m }, () => new Array(m).fill(0)), b = new Array(m).fill(0);
    rows.forEach((r, i) => { if (!mask[i]) return; const y = pts[i][1]; for (let j = 0; j < m; j++) { b[j] += r[j] * y; for (let k = j; k < m; k++) A[j][k] += r[j] * r[k]; } });
    for (let j = 0; j < m; j++) for (let k = 0; k < j; k++) A[j][k] = A[k][j];
    const x = solve(A, b);
    const res = rows.map((r, i) => pts[i][1] - r.reduce((s, v, j) => s + v * x[j], 0));
    return { x, res };
  };
  let mask = pts.map(() => true), { x, res } = run(mask);
  for (let pass = 0; pass < 3; pass++) { // iterative 3.5σ rejection of what the tide cannot explain
    const r = res.filter((_, i) => mask[i]), sd = Math.sqrt(r.reduce((s, v) => s + v * v, 0) / r.length);
    mask = res.map((v) => Math.abs(v) < 3.5 * sd);
    ({ x, res } = run(mask));
  }
  const kept = res.filter((_, i) => mask[i]);
  const hc: HC[] = [];
  use.forEach((n, i) => {
    const a = x[1 + 2 * i], b = x[2 + 2 * i], H = Math.hypot(a, b), g = ((Math.atan2(b, a) / D2R) + 360) % 360;
    hc.push([n, +H.toFixed(4), +g.toFixed(2)]);
    if (INFER[n] && !use.includes(INFER[n][0])) hc.push([INFER[n][0], +(H * INFER[n][1]).toFixed(4), +g.toFixed(2)]);
  });
  return { z0: x[0], hc, rms: Math.sqrt(kept.reduce((s, v) => s + v * v, 0) / kept.length), n: kept.length, days, start: pts[0][0], end: pts[pts.length - 1][0], rejected: pts.length - kept.length, names: use };
}

/**
 * Fit from a tide table's high and low waters only. Each event gives two equations: the level equals the
 * tabulated height, and the slope is zero (it is a turning point). A year of tables (≈1,400 events) fixes
 * the main and shallow-water constituents well enough to reproduce the table to a few minutes.
 */
export function fitExtremes(events: [number, number][], names: string[], fundamentals?: unknown, slopeWeight = 1): FitResult {
  const pts = [...events].sort((a, b) => a[0] - b[0]);
  const use = names.filter((n) => C[n]);
  const rows: number[][] = [], ys: number[] = [];
  for (const [t, h] of pts) {
    const a = astro(new Date(t * 1000)), r: number[] = [1], d: number[] = [0];
    for (const n of use) {
      const con = C[n], corr = con.correction(a, fundamentals as never), arg = (con.value(a) + corr.u) * D2R, w = con.speed * D2R; // rad per hour
      r.push(corr.f * Math.cos(arg), corr.f * Math.sin(arg));
      d.push(-corr.f * w * Math.sin(arg) * slopeWeight, corr.f * w * Math.cos(arg) * slopeWeight);
    }
    rows.push(r, d); ys.push(h, 0);
  }
  const m = rows[0].length, A = Array.from({ length: m }, () => new Array(m).fill(0)), b = new Array(m).fill(0);
  rows.forEach((r, i) => { for (let j = 0; j < m; j++) { b[j] += r[j] * ys[i]; for (let k = j; k < m; k++) A[j][k] += r[j] * r[k]; } });
  for (let j = 0; j < m; j++) for (let k = 0; k < j; k++) A[j][k] = A[k][j];
  const x = solve(A, b);
  const res = rows.filter((_, i) => i % 2 === 0).map((r, i) => ys[2 * i] - r.reduce((s, v, j) => s + v * x[j], 0));
  const hc: HC[] = use.map((n, i) => [n, +Math.hypot(x[1 + 2 * i], x[2 + 2 * i]).toFixed(4), +((((Math.atan2(x[2 + 2 * i], x[1 + 2 * i]) / D2R) + 360) % 360).toFixed(2))]);
  return { z0: x[0], hc, rms: Math.sqrt(res.reduce((s, v) => s + v * v, 0) / res.length), n: pts.length, days: (pts[pts.length - 1][0] - pts[0][0]) / 86400, start: pts[0][0], end: pts[pts.length - 1][0], rejected: 0, names: use };
}
