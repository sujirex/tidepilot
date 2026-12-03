/**
 * Tidal windows. Under-keel clearance: required tide = draft + squat + UKC − charted depth.
 * Squat (Barrass): δ = Cb·V²/100 in open water, Cb·V²/50 in a confined channel (V in knots, δ in metres).
 * Air draft: allowed tide = bridge clearance above its datum + (that datum above chart datum) − air draft − margin.
 */
import { loadRec, settings } from '../data';
import { picker } from '../picker';
import { tidePredictor, type Rec, type Predictor } from '../../lib/tide';
import { nights } from '../../lib/astro';
import { tideChart } from '../../lib/draw/tidechart';
import { datumName } from '../../lib/draw/diagrams';
import { time, dateS, zoneOf, dayStart, fromYmd, ymd, h as fh, dur, offLabel } from '../fmtt';
import { esc } from '../../lib/fmt';
import { $, $$, formVals, download, slug as slugify } from '../ui';

type Kind = 'ukc' | 'air' | 'custom';
const S: { rec?: Rec; p?: Predictor; kind: Kind; v: Record<string, string> } = { kind: 'ukc', v: { days: '7', minDur: '60', depth: '10.0', draft: '9.5', ukcPct: '10', ukcMin: '0.5', cb: '0.80', speed: '6', chan: 'open', clear: '32', clearRef: 'HAT', air: '30', margin: '1.0', level: '3.0', dir: 'above' } };
const num = (k: string) => Number(S.v[k]);

function fields(rec: Rec) {
  const f = (n: string, l: string, u: string, step = '0.1') => `<label><span>${l}</span><input name="${n}" type="number" step="${step}" value="${esc(S.v[n])}" /><small>${u}</small></label>`;
  const datums = Object.keys(rec.d).filter((k) => !['STND', 'NAVD88', 'HWI', 'LWI', 'GT', 'MN', 'DHQ', 'DLQ'].includes(k));
  if (S.kind === 'ukc') return f('depth', 'Charted depth', 'm below chart datum') + f('draft', 'Ship draft', 'm (deepest point)') + f('ukcPct', 'UKC required', '% of draft', '1') + f('ukcMin', 'UKC at least', 'm') + f('cb', 'Block coefficient Cb', '0.5–0.85', '0.01') + f('speed', 'Speed through water', 'knots', '0.5') + `<label><span>Water</span><select name="chan"><option value="open"${S.v.chan === 'open' ? ' selected' : ''}>Open water</option><option value="conf"${S.v.chan === 'conf' ? ' selected' : ''}>Confined channel</option></select></label>`;
  if (S.kind === 'air') return f('clear', 'Bridge clearance', 'm above the datum below') + `<label><span>Clearance measured from</span><select name="clearRef">${datums.map((k) => `<option value="${k}"${S.v.clearRef === k ? ' selected' : ''}>${k} — ${esc(datumName(k))}</option>`).join('')}<option value="CD"${S.v.clearRef === 'CD' ? ' selected' : ''}>Chart datum</option></select></label>` + f('air', 'Air draft', 'm, keel-up to highest point minus draft') + f('margin', 'Safety margin', 'm');
  return f('level', 'Tide level', 'm above chart datum') + `<label><span>Window when the tide is</span><select name="dir"><option value="above"${S.v.dir === 'above' ? ' selected' : ''}>above it</option><option value="below"${S.v.dir === 'below' ? ' selected' : ''}>below it</option></select></label>`;
}
function limit(rec: Rec): { y: number; above: boolean; text: string } {
  if (S.kind === 'ukc') {
    const draft = num('draft'), squat = (num('cb') * num('speed') ** 2) / (S.v.chan === 'conf' ? 50 : 100), ukc = Math.max((num('ukcPct') / 100) * draft, num('ukcMin'));
    const y = draft + squat + ukc - num('depth');
    return { y, above: true, text: `Required tide = draft ${draft.toFixed(2)} + squat ${squat.toFixed(2)} + UKC ${ukc.toFixed(2)} − depth ${num('depth').toFixed(2)} = <b>${y.toFixed(2)} m</b> above chart datum.<br><span class="muted">Squat (Barrass): Cb·V²/${S.v.chan === 'conf' ? 50 : 100} = ${num('cb')}·${num('speed')}²/${S.v.chan === 'conf' ? 50 : 100}. UKC = greater of ${num('ukcPct')} % of draft and ${num('ukcMin')} m.</span>` };
  }
  if (S.kind === 'air') {
    const cd = rec.cd && rec.d[rec.cd] != null ? rec.d[rec.cd] : 0, ref = S.v.clearRef === 'CD' ? 0 : (rec.d[S.v.clearRef] ?? NaN) - cd;
    const y = num('clear') + ref - num('air') - num('margin');
    return { y, above: false, text: `Highest allowed tide = clearance ${num('clear').toFixed(2)} + ${esc(S.v.clearRef)} ${isFinite(ref) ? ref.toFixed(2) : '?'} − air draft ${num('air').toFixed(2)} − margin ${num('margin').toFixed(2)} = <b>${y.toFixed(2)} m</b> above chart datum.` };
  }
  return { y: num('level'), above: S.v.dir === 'above', text: `Window while the tide is ${S.v.dir} <b>${num('level').toFixed(2)} m</b>.` };
}
function render() {
  const rec = S.rec, p = S.p; if (!rec || !p) return;
  const tz = zoneOf(rec.tz), from = S.v.from ? fromYmd(tz, S.v.from) : dayStart(tz), days = Math.min(31, Math.max(1, num('days') || 7)), to = new Date(from.getTime() + days * 86400e3);
  const L = limit(rec); $('[data-explain]').innerHTML = `<p class="calc1">${L.text}</p>`;
  const pts = p.series(from, to, 5), night = nights(from.getTime(), to.getTime(), rec.la, rec.lo);
  const isNight = (t: number) => night.some(([a, b]) => t >= a && t < b);
  const ok = (q: { t: number; h: number }) => (L.above ? q.h >= L.y : q.h <= L.y) && (!S.v.daylight || !isNight(q.t));
  const wins: [number, number][] = []; let st: number | null = null;
  for (const q of pts) { if (ok(q)) { if (st == null) st = q.t; } else if (st != null) { wins.push([st, q.t]); st = null; } }
  if (st != null) wins.push([st, to.getTime()]);
  const good = wins.filter(([a, b]) => b - a >= num('minDur') * 60e3);
  const total = good.reduce((s, [a, b]) => s + b - a, 0);
  const chart = tideChart([{ pts }], p.extremes(from, to), { W: 980, H: 300, label: `Tide with usable windows shaded, ${days} days`, tz, units: 'm', fmtTime: (t) => time(t, tz), fmtDay: (t) => dateS(t, tz), fmtH: (x) => x.toFixed(1), nights: night, windows: good, now: Date.now(), lines: [{ y: L.y, label: `${L.above ? 'need ≥' : 'max'} ${L.y.toFixed(2)} m`, cls: 'lim' }], dayTicks: Array.from({ length: days + 1 }, (_, d) => dayStart(tz, from, d).getTime()), hourTicks: [], compact: days > 10 });
  $('[data-out]').innerHTML = `<div class="grid g3"><div class="kpi ${good.length ? 'good' : 'bad'}"><span>Windows</span><strong>${good.length}</strong><small>of at least ${num('minDur')} min in ${days} day${days > 1 ? 's' : ''}</small></div>
    <div class="kpi"><span>Usable time</span><strong>${Math.round((total / (days * 86400e3)) * 100)} %</strong><small>${dur(total)} in total</small></div>
    <div class="kpi"><span>Limit</span><strong>${L.y.toFixed(2)} m</strong><small>${L.above ? 'tide must be at least' : 'tide must not exceed'} this</small></div></div>
    ${L.above && rec.b && L.y > rec.b[1] ? '<p class="banner warn">The required tide is above the highest astronomical tide here: no window is possible without a lighter draft or more depth.</p>' : ''}
    <div class="card"><h2>${esc(rec.n)} <small>times ${esc(offLabel(tz, from))}</small></h2><div class="scroll-x" data-label="Windows chart"><div class="chartw">${chart}</div></div><p class="legend-row"><span><i class="lg-win"></i>usable window</span><span><i class="lg-night"></i>night</span></p></div>
    <div class="card"><h2>Windows</h2>${good.length ? `<div class="tw"><table class="t"><thead><tr><th>Opens</th><th>Closes</th><th class="n">Length</th><th class="n">Peak tide</th></tr></thead><tbody>${good.map(([a, b]) => { const pk = pts.filter((q) => q.t >= a && q.t <= b).reduce((m, q) => (L.above ? Math.max(m, q.h) : Math.min(m, q.h)), L.above ? -99 : 99); return `<tr><td>${esc(dateS(a, tz))} ${esc(time(a, tz))}</td><td>${esc(dateS(b, tz))} ${esc(time(b, tz))}</td><td class="n">${dur(b - a)}</td><td class="n">${esc(fh(pk))}</td></tr>`; }).join('')}</tbody></table></div><div class="toggles" style="margin-top:8px"><button type="button" class="btn sm" data-csv>CSV</button></div>` : '<p>No window meets these limits in this period.</p>'}
      <p class="fine">Astronomical tide only. Low pressure, onshore wind and river flow usually raise the water; high pressure and offshore wind lower it, often by several decimetres. Squat is an estimate (Barrass); use the ship's own data and local port rules. Not for navigation.</p></div>`;
  ($('[data-out]') as HTMLElement & { _w?: [number, number][] })._w = good;
}
async function setStation(slug: string, shard?: string) {
  const { rec, ref } = await loadRec(slug, shard);
  if (rec.k !== 't') { $('[data-out]').innerHTML = '<p class="banner warn">Pick a tide station; tidal windows use water level.</p>'; return; }
  S.rec = rec; S.p = tidePredictor(rec, ref); settings.pushRecent(slug);
  if (!S.v.from) S.v.from = ymd(zoneOf(rec.tz), new Date());
  if (S.kind === 'air' && rec.d[S.v.clearRef] == null) S.v.clearRef = rec.d.HAT != null ? 'HAT' : 'CD';
  $('[data-fields]').innerHTML = fields(rec); ($('[name=from]') as HTMLInputElement).value = S.v.from; render();
  history.replaceState(null, '', `?s=${slug}`);
}
export async function init() {
  const s = new URLSearchParams(location.search).get('s') || settings.station;
  await picker($('[data-pick]'), { label: 'Station', value: s, kind: 't', onPick: (r) => setStation(r[0], r[10]) });
  await setStation(s);
  const form = $<HTMLFormElement>('[data-form]');
  const read = () => { S.v = { ...S.v, ...formVals(form) }; S.v.daylight = (form.elements.namedItem('daylight') as HTMLInputElement).checked ? '1' : ''; };
  form.addEventListener('input', () => { read(); render(); });
  form.addEventListener('change', () => { read(); render(); });
  document.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('button'); if (!b) return;
    if (b.dataset.kind) { read(); S.kind = b.dataset.kind as Kind; $$('[data-kind]').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); if (S.rec) { if (S.kind === 'air' && S.rec.d[S.v.clearRef] == null) S.v.clearRef = S.rec.d.HAT != null ? 'HAT' : 'CD'; $('[data-fields]').innerHTML = fields(S.rec); } render(); }
    if (b.matches('[data-csv]') && S.rec) { const w = ($('[data-out]') as HTMLElement & { _w?: [number, number][] })._w ?? []; download(`tidal-windows-${slugify(S.rec.n)}.csv`, ['opens_utc,closes_utc,minutes', ...w.map(([a, c]) => `${new Date(a).toISOString()},${new Date(c).toISOString()},${Math.round((c - a) / 60e3)}`)].join('\n'), 'text/csv'); }
  });
}
