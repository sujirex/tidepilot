/** How tides work: interactive harmonic synthesis, nodal factors over 2010–2045, rule of twelfths at your station. */
import { createTidePredictor, constituents as C, astro } from '@neaps/tide-predictor';
import { loadRec, settings } from '../data';
import { picker } from '../picker';
import { tidePredictor, species, type Rec } from '../../lib/tide';
import { tideChart } from '../../lib/draw/tidechart';
import { xyChart } from '../../lib/draw/xy';
import { time, dateS, zoneOf, dayStart, h as fh } from '../fmtt';
import { esc } from '../../lib/fmt';
import { $ } from '../ui';

const CLS = ['s-b', 's-c', 's-d', 's-e', 's-f', 's-g', 's-h'];
let on = new Set<string>();
async function synth(rec: Rec, ref: Rec) {
  const hc = [...(ref.hc ?? [])].sort((a, b) => b[1] - a[1]).slice(0, 12);
  if (!on.size) on = new Set(hc.slice(0, 2).map((c) => c[0]));
  const tz = zoneOf(rec.tz), a = dayStart(tz), b = new Date(a.getTime() + 3 * 86400e3);
  const pred = (cs: typeof hc) => createTidePredictor(cs.map(([name, amplitude, phase]) => ({ name, amplitude, phase })) as never, { nodeCorrections: ref.nc } as never) as unknown as { getTimelinePrediction(o: { start: Date; end: Date; timeFidelity: number }): { time: Date; level: number }[] };
  const pts = (cs: typeof hc) => pred(cs).getTimelinePrediction({ start: a, end: b, timeFidelity: 1200 }).map((p) => ({ t: p.time.getTime(), h: p.level }));
  const sel = hc.filter((c) => on.has(c[0])), all = ref.hc ?? [];
  const full = pts(all), sum = sel.length ? pts(sel) : full.map((p) => ({ t: p.t, h: 0 }));
  const comps = sel.slice(0, 4).map((c, i) => ({ pts: pts([c]), cls: `${CLS[i]} thin`, label: c[0] }));
  const err = Math.sqrt(full.reduce((s, p, i) => s + (p.h - sum[i].h) ** 2, 0) / full.length);
  const chart = tideChart([{ pts: sum, cls: 's-a thick', label: 'Sum' }, { pts: full, cls: 's-h dashed', label: 'All' }, ...comps], [], { W: 980, H: 320, label: 'Tide synthesised from selected constituents', tz, units: 'm', fmtTime: (t) => time(t, tz), fmtDay: (t) => dateS(t, tz), fmtH: (x) => x.toFixed(2), dayTicks: [0, 1, 2, 3].map((d) => dayStart(tz, a, d).getTime()), hourTicks: [] });
  $('[data-synth-out]').innerHTML = `<div class="cons">${hc.map((c) => `<label class="cb${on.has(c[0]) ? ' on' : ''}"><input type="checkbox" value="${c[0]}" ${on.has(c[0]) ? 'checked' : ''} /> <b>${c[0]}</b> <span>${c[1].toFixed(3)} m</span><small>${['long period', 'diurnal', 'semidiurnal', '', 'shallow water', '', 'shallow water'][Math.min(6, species(c[0]))] || 'shallow water'}</small></label>`).join('')}</div>
    <div class="toggles"><button type="button" class="btn sm" data-all>All ${hc.length} shown</button><button type="button" class="btn sm" data-none>None</button><span class="muted">Difference from the full prediction: <b>${esc(fh(err))}</b> RMS with ${sel.length} of ${all.length} constituents.</span></div>
    <div class="legend"><span class="lg"><i class="sw s-a"></i>sum of selected</span><span class="lg"><i class="sw s-h dash"></i>full prediction</span>${comps.map((c, i) => `<span class="lg"><i class="sw ${CLS[i]}"></i>${esc(c.label)} alone</span>`).join('')}</div>
    <div class="scroll-x" data-label="Synthesis chart"><div class="chartw">${chart}</div></div>`;
}
function nodal() {
  const yrs = Array.from({ length: 36 * 4 + 1 }, (_, i) => 2010 + i / 4);
  const s = (n: string) => yrs.map((y) => [y, C[n].correction(astro(new Date(Date.UTC(Math.floor(y), Math.round((y % 1) * 12), 1)))).f] as [number, number]);
  $('[data-nodal]').innerHTML = xyChart([{ label: 'M2 (semidiurnal)', cls: 's-a', pts: s('M2') }, { label: 'K1 (diurnal)', cls: 's-b', pts: s('K1') }, { label: 'O1 (diurnal)', cls: 's-c', pts: s('O1') }], { label: 'Nodal amplitude factor f, 2010–2046', xLabel: 'year', yLabel: 'factor f', h: 250, fmtX: (v) => String(Math.round(v)), vlines: [{ x: new Date().getFullYear() + new Date().getMonth() / 12, label: 'now', cls: 'ref' }] });
}
function twelfths(rec: Rec, ref: Rec) {
  const p = tidePredictor(rec, ref), now = new Date(), ex = p.extremes(now, new Date(now.getTime() + 2 * 86400e3));
  const i = ex.findIndex((e, k) => !e.high && ex[k + 1]?.high);
  if (i < 0) { $('[data-twelfths]').innerHTML = '<p class="muted">No full rise in the next two days.</p>'; return; }
  const lw = ex[i], hw = ex[i + 1], span = hw.time.getTime() - lw.time.getTime(), R = hw.level - lw.level, rule = [1, 2, 3, 3, 2, 1];
  const rows = rule.map((r, k) => { const t0 = lw.time.getTime() + (span * k) / 6, t1 = lw.time.getTime() + (span * (k + 1)) / 6, real = p.level(new Date(t1)) - p.level(new Date(t0)); return { k, rule: (R * r) / 12, real }; });
  const max = Math.max(...rows.map((r) => Math.max(r.rule, r.real))), W = 520, H = 220, bw = (W - 60) / 6;
  const Y = (v: number) => 20 + (1 - v / max) * (H - 60);
  const bars = rows.map((r) => `<rect x="${50 + r.k * bw + 6}" y="${Y(r.rule)}" width="${bw / 2 - 6}" height="${Y(0) - Y(r.rule)}" class="rb nep" data-tip="Rule: ${r.rule.toFixed(2)} m" /><rect x="${50 + r.k * bw + bw / 2}" y="${Y(Math.max(0, r.real))}" width="${bw / 2 - 6}" height="${Y(0) - Y(Math.max(0, r.real))}" class="rb spr" data-tip="Real: ${r.real.toFixed(2)} m" /><text x="${50 + r.k * bw + bw / 2}" y="${H - 22}" class="tick mid">hour ${r.k + 1}</text>`).join('');
  const tz = zoneOf(rec.tz);
  $('[data-twelfths]').innerHTML = `<svg viewBox="0 0 ${W} ${H}" class="chart dia" role="img" aria-label="Rise in each sixth of the flood: rule of twelfths against the prediction">${bars}<line x1="50" x2="${W - 10}" y1="${Y(0)}" y2="${Y(0)}" class="axis" /></svg>
    <div class="legend"><span class="lg"><i class="sw ln-bt"></i>rule of twelfths</span><span class="lg"><i class="sw s-a"></i>predicted</span></div>
    <p class="fine">${esc(rec.n)}: low water ${esc(time(lw.time, tz))} ${esc(fh(lw.level))} → high water ${esc(time(hw.time, tz))} ${esc(fh(hw.level))}. The rule assumes a symmetric six-hour semidiurnal tide; shallow-water and mixed tides depart from it.</p>`;
}
export async function init() {
  const host = $('[data-synth]');
  host.innerHTML = '<div data-pk></div><div data-synth-out></div>';
  let cur: { rec: Rec; ref: Rec } | null = null;
  const set = async (s: string, sh?: string) => { cur = await loadRec(s, sh); if (cur.rec.k !== 't') return; on = new Set(); await synth(cur.rec, cur.ref); twelfths(cur.rec, cur.ref); };
  const s0 = settings.station;
  await picker($('[data-pk]'), { label: 'Station', value: s0, kind: 't', onPick: (r) => set(r[0], r[10]) });
  await set(s0); nodal();
  host.addEventListener('change', (e) => { const t = e.target as HTMLInputElement; if (t.type === 'checkbox' && cur) { if (t.checked) on.add(t.value); else on.delete(t.value); synth(cur.rec, cur.ref); } });
  host.addEventListener('click', (e) => { const b = (e.target as HTMLElement).closest('button'); if (!b || !cur) return; if (b.matches('[data-all]')) on = new Set((cur.ref.hc ?? []).map((c) => c[0])); if (b.matches('[data-none]')) on = new Set(['__none']); synth(cur.rec, cur.ref); });
}
