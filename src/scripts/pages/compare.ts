/** Compare up to four tide stations on one time axis. */
import { loadRec, settings, countryName } from '../data';
import { picker } from '../picker';
import { tidePredictor, regimeOf, type Rec, type Predictor } from '../../lib/tide';
import { tideChart } from '../../lib/draw/tidechart';
import { time, dateS, dayStart, h as fh, dur } from '../fmtt';
import { esc } from '../../lib/fmt';
import { $, $$ } from '../ui';

const CLS = ['s-a', 's-b', 's-c', 's-d'];
const slots: ({ rec: Rec; p: Predictor } | null)[] = [null, null, null, null];
let days = 2, rel = false, zone: 'device' | 'utc' = 'device';
function render() {
  const act = slots.filter(Boolean) as { rec: Rec; p: Predictor }[];
  if (!act.length) { $('#app').innerHTML = '<p class="muted">Pick at least one station.</p>'; return; }
  const tz = zone === 'utc' ? 'UTC' : Intl.DateTimeFormat().resolvedOptions().timeZone, a = dayStart(tz), b = new Date(a.getTime() + days * 86400e3);
  const series = act.map((s, i) => { const msl = rel ? (s.rec.d.MSL ?? 0) - ((s.rec.cd && s.rec.d[s.rec.cd]) || 0) : 0; return { pts: s.p.series(a, b, 10).map((q) => ({ t: q.t, h: q.h - msl })), cls: CLS[i], label: s.rec.n }; });
  const chart = tideChart(series, [], { W: 980, H: 340, label: `Tide at ${act.map((s) => s.rec.n).join(', ')}`, tz, units: 'm', fmtTime: (t) => time(t, tz), fmtDay: (t) => dateS(t, tz), fmtH: (x) => x.toFixed(1), now: Date.now(), dayTicks: Array.from({ length: days + 1 }, (_, d) => dayStart(tz, a, d).getTime()), hourTicks: Array.from({ length: days * 4 }, (_, i) => a.getTime() + i * 6 * 3600e3) });
  const firstHW = act.map((s) => s.p.extremes(a, b).find((e) => e.high));
  const rows = act.map((s, i) => {
    const ex = s.p.extremes(a, new Date(a.getTime() + 86400e3)), hi = ex.filter((e) => e.high), lo = ex.filter((e) => !e.high);
    const rng = hi.length && lo.length ? Math.max(...hi.map((e) => e.level)) - Math.min(...lo.map((e) => e.level)) : NaN;
    const lag = i > 0 && firstHW[0] && firstHW[i] ? firstHW[i]!.time.getTime() - firstHW[0]!.time.getTime() : null;
    return `<tr><td><i class="sw ${CLS[i]}"></i> <a href="/station/${s.rec.s}/">${esc(s.rec.n)}</a> <span class="muted">${esc(countryName(s.rec.cc ?? ''))}</span></td><td>${esc(regimeOf(s.rec.F).label)}</td><td class="n">${isFinite(rng) ? esc(fh(rng)) : '—'}</td><td class="n">${hi.map((e) => esc(time(e.time, tz))).join(', ')}</td><td class="n">${lag == null ? '—' : `${lag >= 0 ? '+' : '−'}${dur(lag)}`}</td></tr>`;
  });
  $('#app').innerHTML = `<div class="card"><div class="legend">${act.map((s, i) => `<span class="lg"><i class="sw ${CLS[i]}"></i>${esc(s.rec.n)}</span>`).join('')}</div><div class="scroll-x" data-label="Comparison chart"><div class="chartw">${chart}</div></div></div>
    <div class="card"><h2>Today side by side</h2><div class="tw"><table class="t"><thead><tr><th>Station</th><th>Type</th><th class="n">Range today</th><th class="n">High waters</th><th class="n">First HW vs first station</th></tr></thead><tbody>${rows.join('')}</tbody></table></div>
    <p class="fine">Heights are above each station’s own chart datum${rel ? ', shifted so each station’s mean sea level is zero' : ''}; datums differ between countries, so compare shapes and timing rather than absolute levels.</p></div>`;
}
export async function init() {
  const q = new URLSearchParams(location.search).get('s')?.split(',') ?? [];
  const init0 = [q[0] ?? settings.station, q[1] ?? settings.favourites[0] ?? settings.recent.find((x) => x !== settings.station) ?? 'cochin-in', q[2], q[3]];
  const host = $('[data-picks]'); host.innerHTML = [0, 1, 2, 3].map((i) => `<div data-slot="${i}"></div>`).join('');
  await Promise.all(init0.map(async (s, i) => {
    await picker($(`[data-slot="${i}"]`), { label: `Station ${i + 1}`, value: s, kind: 't', onPick: async (r) => { const { rec, ref } = await loadRec(r[0], r[10]); slots[i] = { rec, p: tidePredictor(rec, ref) }; render(); } });
    if (s) { try { const { rec, ref } = await loadRec(s); if (rec.k === 't') slots[i] = { rec, p: tidePredictor(rec, ref) }; } catch { /* unknown slug */ } }
  }));
  render();
  document.addEventListener('click', (e) => { const b = (e.target as HTMLElement).closest<HTMLElement>('[data-days]'); if (b) { days = +b.dataset.days!; $$('[data-days]').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); render(); } });
  $('[data-form]').addEventListener('change', (e) => { const t = e.target as HTMLInputElement; if (t.name === 'rel') rel = t.checked; if (t.name === 'zone') zone = t.value as 'device'; render(); });
}
