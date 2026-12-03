/** Engineering diagrams for a station: datum ladder, constituent spectrum, phasor clock, regime scale, moon, Sun–Earth–Moon, live gauge. */
import type { HC } from '../tide';
import { species, regimeOf } from '../tide';
import { esc } from '../fmt';

const DATUM_INFO: Record<string, string> = {
  HAT: 'Highest astronomical tide', MHHW: 'Mean higher high water', MHWS: 'Mean high water springs', MHW: 'Mean high water', MHWN: 'Mean high water neaps',
  MTL: 'Mean tide level', MSL: 'Mean sea level', DTL: 'Diurnal tide level', MLWN: 'Mean low water neaps', MLW: 'Mean low water', MLWS: 'Mean low water springs',
  MLLW: 'Mean lower low water', LAT: 'Lowest astronomical tide', CD: 'Chart datum', STND: 'Station datum', NAVD88: 'NAVD 88 (land levelling datum)',
};
export const datumName = (k: string) => DATUM_INFO[k] ?? k;
const ORDER = ['HAT', 'MHHW', 'MHWS', 'MHW', 'MHWN', 'MTL', 'MSL', 'DTL', 'MLWN', 'MLW', 'MLWS', 'MLLW', 'LAT', 'CD'];

/** vertical ladder of tidal datums above chart datum, with the present water level */
export function datumLadder(d: Record<string, number>, chartDatum: string | null, fmtH: (v: number) => string, now?: number, W = 470) {
  const keys = ORDER.filter((k) => d[k] != null);
  if (!keys.length) return '<p class="muted">No datums published for this station.</p>';
  const cd = chartDatum && d[chartDatum] != null ? d[chartDatum] : 0;
  const vals = keys.map((k) => d[k] - cd);
  const hi = Math.max(...vals, now ?? -Infinity), lo = Math.min(...vals, 0, now ?? Infinity), H = Math.max(260, keys.length * 26 + 40);
  const Y = (v: number) => 20 + (1 - (v - lo) / (hi - lo || 1)) * (H - 40);
  const out: string[] = [];
  out.push(`<rect x="70" y="${Y(hi)}" width="60" height="${Y(lo) - Y(hi)}" rx="6" class="lad" />`);
  if (now != null) out.push(`<rect x="70" y="${Y(now)}" width="60" height="${Y(lo) - Y(now)}" rx="6" class="ladw" /><text x="64" y="${Y(now) + 4}" class="tick end lbl">now</text>`);
  // place labels without overlap
  let lastY = -99;
  keys.map((k, i) => ({ k, v: vals[i] })).sort((a, b) => b.v - a.v).forEach(({ k, v }) => {
    const y = Y(v), ly = Math.max(y, lastY + 14); lastY = ly;
    out.push(`<line x1="66" x2="134" y1="${y}" y2="${y}" class="${k === chartDatum ? 'dwl' : 'grid2'}" /><path d="M134,${y} L148,${ly}" class="lead" /><text x="152" y="${ly + 4}" class="tick">${k} <tspan class="mono">${esc(fmtH(v))}</tspan></text><text x="262" y="${ly + 4}" class="tick muted2">${esc(datumName(k))}</text>`);
  });
  out.push(`<text x="10" y="${Y(0) + 4}" class="tick">0 = ${esc(chartDatum ?? 'datum')}</text>`);
  return `<svg viewBox="0 0 ${W} ${H}" class="chart dia lad2" role="img" aria-label="Tidal datums above ${esc(chartDatum ?? 'chart datum')}">${out.join('')}</svg>`;
}

const SPEC_NAME = ['Long-period', 'Diurnal', 'Semidiurnal', 'Terdiurnal', 'Quarter-diurnal', '5th', 'Sixth-diurnal', '7th', 'Eighth-diurnal'];
/** amplitude spectrum grouped by species */
export function spectrum(hc: HC[], unit = 'm', W = 900, Hh = 260) {
  const groups = new Map<number, HC[]>();
  for (const c of hc) { const s = Math.min(8, species(c[0])); if (!groups.has(s)) groups.set(s, []); groups.get(s)!.push(c); }
  const sp = [...groups.keys()].sort((a, b) => a - b);
  const items = sp.flatMap((s) => groups.get(s)!.sort((a, b) => b[1] - a[1]).map((c) => ({ c, s })));
  const max = Math.max(...hc.map((c) => c[1])) || 1, L = 46, B = 56, bw = (W - L - 10) / items.length;
  const Y = (v: number) => 14 + (1 - v / max) * (Hh - 14 - B);
  const out: string[] = [];
  for (const f of [0.25, 0.5, 0.75, 1]) out.push(`<line x1="${L}" x2="${W - 10}" y1="${Y(max * f)}" y2="${Y(max * f)}" class="grid" /><text x="${L - 5}" y="${Y(max * f) + 4}" class="tick end">${(max * f).toFixed(max * f < 0.1 ? 3 : 2)}</text>`);
  let gx = L;
  sp.forEach((s, si) => {
    const n = groups.get(s)!.length, w = n * bw;
    out.push(`<rect x="${gx}" y="${Hh - B + 22}" width="${w - 2}" height="4" rx="2" class="spg sp${si % 6}" /><text x="${gx + w / 2}" y="${Hh - B + 40}" class="tick mid">${esc(n * bw > 110 ? SPEC_NAME[s] ?? `species ${s}` : n * bw > 22 ? String(s) : '')}</text>`);
    gx += w;
  });
  items.forEach(({ c, s }, i) => {
    const x = L + i * bw, top = Y(c[1]), si = sp.indexOf(s);
    out.push(`<rect x="${(x + bw * 0.15).toFixed(1)}" y="${top.toFixed(1)}" width="${(bw * 0.7).toFixed(1)}" height="${(Y(0) - top).toFixed(1)}" rx="2" class="spb sp${si % 6}" data-tip="${esc(`${c[0]} · ${SPEC_NAME[s] ?? 'species ' + s}\namplitude ${c[1].toFixed(4)} ${unit}\nphase g ${c[2].toFixed(1)}°`)}" />`);
    if (c[1] > max * 0.04 && bw > 9) out.push(`<text x="${(x + bw / 2).toFixed(1)}" y="${Hh - B + 14}" class="tick mid sm" transform="rotate(-50 ${(x + bw / 2).toFixed(1)} ${Hh - B + 14})">${esc(c[0])}</text>`);
  });
  out.push(`<text x="12" y="${(Hh - B) / 2}" class="cap mid" transform="rotate(-90 12 ${(Hh - B) / 2})">amplitude (${unit})</text>`);
  return `<svg viewBox="0 0 ${W} ${Hh}" class="chart dia" role="img" aria-label="Amplitude of each tidal constituent, grouped by species">${out.join('')}</svg>`;
}

/** the four main constituents as phasors: angle = Greenwich phase lag g, length = amplitude */
export function phasors(hc: HC[], S = 300) {
  const pick = ['M2', 'S2', 'N2', 'K1', 'O1', 'K2', 'P1'].map((n) => hc.find((c) => c[0] === n)).filter(Boolean) as HC[];
  if (!pick.length) return '';
  const max = Math.max(...pick.map((c) => c[1])), R = S / 2 - 34, cx = S / 2, cy = S / 2;
  const out: string[] = [`<circle cx="${cx}" cy="${cy}" r="${R}" class="ring" /><circle cx="${cx}" cy="${cy}" r="${R / 2}" class="ring soft" />`];
  for (let a = 0; a < 360; a += 30) { const r = (a * Math.PI) / 180; out.push(`<line x1="${cx + Math.sin(r) * R}" y1="${cy - Math.cos(r) * R}" x2="${cx + Math.sin(r) * (R + 6)}" y2="${cy - Math.cos(r) * (R + 6)}" class="axis" />${a % 90 === 0 ? `<text x="${cx + Math.sin(r) * (R + 18)}" y="${cy - Math.cos(r) * (R + 18) + 4}" class="tick mid">${a}°</text>` : ''}`); }
  pick.forEach((c, i) => {
    const r = (c[2] * Math.PI) / 180, len = (c[1] / max) * R, x = cx + Math.sin(r) * len, y = cy - Math.cos(r) * len;
    out.push(`<line x1="${cx}" y1="${cy}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" class="ph ph${i % 6}" /><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4" class="phd ph${i % 6}" data-tip="${esc(`${c[0]}: ${c[1].toFixed(3)} m, g ${c[2].toFixed(1)}°`)}" /><text x="${(x + 7).toFixed(1)}" y="${(y - 6).toFixed(1)}" class="tick lbl">${c[0]}</text>`);
  });
  return `<svg viewBox="0 0 ${S} ${S}" class="chart dia sq" role="img" aria-label="Phasor diagram of the main tidal constituents">${out.join('')}</svg>`;
}

/** form factor on its scale */
export function regimeScale(F: number, W = 560) {
  // four zones of equal width; the marker is placed proportionally inside its zone
  const edges = [0, 0.25, 1.5, 3, 6], labels = ['Semidiurnal', 'Mixed, mainly semidiurnal', 'Mixed, mainly diurnal', 'Diurnal'], zw = (W - 20) / 4;
  const zi = Math.min(3, edges.findIndex((e, i) => F < edges[i + 1]) < 0 ? 3 : edges.findIndex((e, i) => F < edges[i + 1]));
  const X = 10 + zi * zw + Math.min(1, (F - edges[zi]) / (edges[zi + 1] - edges[zi])) * zw;
  const out = labels.map((l, i) => `<rect x="${10 + i * zw}" y="18" width="${zw - 2}" height="16" rx="3" class="rz z${i}" /><text x="${10 + i * zw + zw / 2}" y="52" class="tick mid sm">${l}</text>`);
  out.push(`<path d="M${X},14 l-6,-10 h12 z" class="rmk" />`);
  edges.slice(1, 4).forEach((v, i) => out.push(`<text x="${10 + (i + 1) * zw}" y="68" class="tick mid">${v}</text>`));
  return `<svg viewBox="0 0 ${W} 74" class="chart dia" role="img" aria-label="Form factor ${F.toFixed(2)}: ${esc(regimeOf(F).label)}">${out.join('')}</svg>`;
}

/** moon disc with the lit fraction */
export function moonIcon(phase: number, size = 44) {
  const r = size / 2 - 2, c = size / 2, k = Math.cos(phase * 2 * Math.PI); // 1 new → −1 full
  const waxing = phase < 0.5, sweep = waxing ? 1 : 0;
  const rx = Math.abs(k) * r;
  const lit = `M${c},${c - r} A${r},${r} 0 0 ${sweep} ${c},${c + r} A${rx},${r} 0 0 ${k > 0 ? 1 - sweep : sweep} ${c},${c - r} Z`;
  return `<svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" class="moon" aria-hidden="true"><circle cx="${c}" cy="${c}" r="${r}" class="mdark" /><path d="${lit}" class="mlit" /></svg>`;
}

/** Sun–Earth–Moon schematic with the tidal bulge for the current moon phase */
export function sunEarthMoon(phase: number, W = 520) {
  const H = 220, ex = W / 2 + 40, ey = H / 2, a = phase * 2 * Math.PI; // Moon angle from the Sun direction (Sun to the left)
  const mx = ex - Math.cos(a) * 120, my = ey - Math.sin(a) * 120 * 0.55;
  const ang = (Math.atan2(my - ey, mx - ex) * 180) / Math.PI;
  const spring = Math.abs(Math.cos(a)) > 0.7;
  return `<svg viewBox="0 0 ${W} ${H}" class="chart dia sem" role="img" aria-label="Sun, Earth and Moon: ${spring ? 'aligned, spring tides' : 'at right angles, neap tides'}">
    <circle cx="26" cy="${ey}" r="40" class="sun" /><text x="26" y="${ey + 58}" class="tick mid">Sun</text>
    <ellipse cx="${ex}" cy="${ey}" rx="120" ry="66" class="orbit" />
    <ellipse cx="${ex}" cy="${ey}" rx="${spring ? 44 : 38}" ry="${spring ? 28 : 33}" transform="rotate(${ang} ${ex} ${ey})" class="bulge" />
    <circle cx="${ex}" cy="${ey}" r="24" class="earth" /><text x="${ex}" y="${ey + 4}" class="tick mid lbl">Earth</text>
    <circle cx="${mx.toFixed(1)}" cy="${my.toFixed(1)}" r="10" class="moonb" /><text x="${mx.toFixed(1)}" y="${(my - 16).toFixed(1)}" class="tick mid lbl">Moon</text>
    <text x="${W - 8}" y="20" class="tick end lbl">${spring ? 'Sun and Moon in line → spring tides' : 'At right angles → neap tides'}</text></svg>`;
}

/** live gauge: water in a tank between the predicted low and high of the day */
export function gauge(level: number, lo: number, hi: number, rising: boolean, fmtH: (v: number) => string) {
  const H = 200, f = Math.max(0, Math.min(1, (level - lo) / (hi - lo || 1))), y = 14 + (1 - f) * (H - 28);
  return `<svg viewBox="0 0 150 ${H}" class="gauge" role="img" aria-label="Water now ${esc(fmtH(level))}, ${rising ? 'rising' : 'falling'}">
    <defs><clipPath id="gclip"><rect x="20" y="14" width="56" height="${H - 28}" rx="10" /></clipPath></defs>
    <rect x="20" y="14" width="56" height="${H - 28}" rx="10" class="gtank" />
    <g clip-path="url(#gclip)"><path class="gwave" d="M0,${y} q14,-6 28,0 t28,0 t28,0 t28,0 t28,0 V${H} H0 Z" /></g>
    <text x="84" y="22" class="tick">${esc(fmtH(hi))}</text><text x="84" y="${H - 12}" class="tick">${esc(fmtH(lo))}</text>
    <text x="84" y="${y + 4}" class="tick lbl">${rising ? '▲' : '▼'} ${esc(fmtH(level))}</text></svg>`;
}
