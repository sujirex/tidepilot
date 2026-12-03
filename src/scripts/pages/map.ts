/** World map page: colouring, filters, station card with today's tides. */
import { worldMap, REGIME_LABELS, RANGE_STEPS, type ColorBy } from '../worldmap';
import { loadIndex, loadRec, countryName } from '../data';
import { predictor, regimeOf } from '../../lib/tide';
import { time, dateS, zoneOf, dayStart, h as fh, kn } from '../fmtt';
import { esc } from '../../lib/fmt';
import { $, $$ } from '../ui';
import type { IndexRow } from '../../lib/tide';

export async function init() {
  const rows = await loadIndex(), host = $('[data-map]');
  const show = { t: true, c: false };
  const filter = (r: IndexRow) => show[r[6]];
  const legend = (c: ColorBy) => {
    const sw = (cls: string, l: string) => `<span class="lg"><i class="dot ${cls}"></i>${l}</span>`;
    $('[data-legend]').innerHTML = `<div class="legend col">${c === 'regime' ? REGIME_LABELS.map((l, i) => sw(`rg${i}`, l)).join('') : c === 'range' ? ['< 0.5 m', '0.5–1 m', '1–2 m', '2–4 m', '4–6 m', '> 6 m'].map((l, i) => sw(`q${i + 1}`, l)).join('') : sw('rg0', 'Tide station') + sw('cur', 'Current station')}<span class="lg"><i class="dot unv"></i>Estimated, unverified</span></div><p class="fine">${c === 'range' ? 'Typical daily range (mean higher high to mean lower low water). ' + RANGE_STEPS.length + ' steps.' : c === 'regime' ? 'Form factor F = (K1+O1)/(M2+S2).' : ''}</p>`;
  };
  const card = async (r: IndexRow) => {
    const info = $('[data-info]'); info.innerHTML = '<p class="muted">Loading…</p>';
    try {
      const { rec, ref } = await loadRec(r[0], r[10]), p = predictor(rec, ref), tz = zoneOf(rec.tz), a = dayStart(tz), ex = p.extremes(a, new Date(a.getTime() + 86400e3));
      const f = (x: number) => (rec.k === 'c' ? kn(x) : fh(x));
      info.innerHTML = `<h2>${esc(rec.n)}</h2><p class="muted">${esc([rec.rg, countryName(rec.cc ?? '')].filter(Boolean).join(', '))}</p>
        ${rec.unv ? '<p class="badge warn">estimated — unverified</p>' : ''}
        <p>${esc(regimeOf(rec.F).label)}${rec.k === 't' ? ` · range ≈ ${esc(fh(rec.rng))}` : ''}</p>
        <p class="kick">${esc(dateS(a, tz))}</p><ul class="exl">${ex.map((e) => `<li class="${e.high ? 'hw' : 'lw'}"><span>${rec.k === 'c' ? (e.high ? 'Flood' : 'Ebb') : e.high ? 'High' : 'Low'}</span><b>${esc(time(e.time, tz))}</b><span class="mono">${esc(f(e.level))}</span></li>`).join('')}</ul>
        <a class="btn primary" href="${rec.k === 't' ? `/station/${rec.s}/` : `/currents/?s=${rec.s}`}">Open ${esc(rec.n)}</a>`;
    } catch (e) { info.textContent = (e as Error).message; }
  };
  const m = await worldMap(host, rows, { interactive: true, filter, onPick: (r) => { card(r); } });
  legend('regime');
  document.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('button'); if (!b) return;
    if (b.dataset.color) { $$('[data-color]').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); m.setColor(b.dataset.color as ColorBy); legend(b.dataset.color as ColorBy); }
    if (b.dataset.zoom) m.zoom(+b.dataset.zoom);
    if (b.matches('[data-reset]')) m.reset();
  });
  document.addEventListener('change', (e) => { const t = e.target as HTMLInputElement; if (t.dataset.show) { show[t.dataset.show as 't' | 'c'] = t.checked; m.setFilter(filter); } });
  const q = new URLSearchParams(location.search).get('s');
  if (q) { const r = rows.find((x) => x[0] === q); if (r) { m.focus(r[2], r[3], 10, r[0]); card(r); } }
}
