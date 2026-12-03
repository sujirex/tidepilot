/** Tidal currents: pick a current station, then the same live view as tide stations (speed in knots, + flood). */
import { renderStation } from './station';
import { picker } from '../picker';
import { loadIndex, loadRec, nearest, settings, countryName } from '../data';
import { slacks, predictor } from '../../lib/tide';
import { time, zoneOf, dayStart } from '../fmtt';
import { esc } from '../../lib/fmt';
import { $ } from '../ui';

async function show(slug: string, shard?: string) {
  const root = $('#app'); root.innerHTML = '<p class="muted">Calculating…</p>';
  const { rec, ref } = await renderStation(root, slug, shard);
  $('[data-title]').textContent = `${rec.n} — tidal current`;
  const tz = zoneOf(rec.tz), a = dayStart(tz), sl = slacks(predictor(rec, ref), a, new Date(a.getTime() + 86400e3));
  $('[data-sub]').innerHTML = `${esc([rec.rg, countryName(rec.cc ?? '')].filter(Boolean).join(', '))} · flood toward ${rec.cur?.fd ?? (ref.cur?.fd ?? '—')}°, ebb toward ${rec.cur?.ed ?? (ref.cur?.ed ?? '—')}°${rec.ty === 's' ? ` · from <a href="/currents/?s=${ref.s}">${esc(ref.n)}</a> with speed ratios and time offsets` : ''} · slack today ${sl.map((s) => esc(time(s.time, tz))).join(', ') || '—'}`;
  history.replaceState(null, '', `?s=${slug}`); settings.pushRecent(slug);
}
export async function init() {
  const s = new URLSearchParams(location.search).get('s');
  await picker($('[data-pickc]'), { label: 'Current station', value: s ?? undefined, kind: 'c', onPick: (r) => show(r[0], r[10]) });
  if (s) return show(s);
  // no station chosen: suggest the ones nearest to the user's tide station
  const rows = await loadIndex(), mine = rows.find((r) => r[0] === settings.station);
  const near = mine ? nearest(rows, mine[2], mine[3], 12, 'c') : [];
  $('#app').innerHTML = `<div class="card"><h2>${mine ? `Current stations nearest to ${esc(mine[1])}` : 'Current stations'}</h2><ul class="near">${near.map(([d, r]) => `<li><a href="/currents/?s=${r[0]}">${esc(r[1])}</a><span class="muted">${Math.round(d)} km · ${esc(r[5])} · ${esc(countryName(r[4]))} · ~${r[9].toFixed(1)} kn</span></li>`).join('')}</ul>
    <p class="fine">Most published current constants are for the United States (NOAA). Speeds are along the main flood–ebb axis; + is flood. Where a subordinate station is shown, it is predicted from its reference with NOAA's speed ratios and time offsets.</p></div>`;
  void loadRec;
}
