/** Tide tables: month or year, classic layout, print-ready. */
import { loadRec, settings } from '../data';
import { picker } from '../picker';
import { predictor, type Rec, type Predictor } from '../../lib/tide';
import { sunDay, phaseEvents } from '../../lib/astro';
import { time, zoneOf, offLabel, dayStart, fromYmd, hz, hu, kn } from '../fmtt';
import { esc } from '../../lib/fmt';
import { $, $$, download, slug as slugify } from '../ui';

const MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const st: { rec?: Rec; p?: Predictor; y: number; m: number; mode: 'month' | 'year' } = { y: new Date().getFullYear(), m: new Date().getMonth(), mode: 'month' };
const PH: Record<string, string> = { new: '●', first: '◐', full: '○', last: '◑' };

function month(y: number, m: number, compact = false) {
  const rec = st.rec!, p = st.p!, tz = zoneOf(rec.tz), a = fromYmd(tz, `${y}-${String(m + 1).padStart(2, '0')}-01`);
  const days = new Date(Date.UTC(y, m + 1, 0)).getUTCDate(), ev = phaseEvents(new Date(a.getTime() - 86400e3), 33);
  const f = (v: number) => (rec.k === 'c' ? Math.abs(v).toFixed(1) : hz(v, 2));
  const rows: string[] = [];
  for (let d = 0; d < days; d++) {
    const s = dayStart(tz, a, d), e = dayStart(tz, a, d + 1), ex = p.extremes(s, e);
    const ph = ev.find((x) => x.time >= s && x.time < e);
    const wd = new Intl.DateTimeFormat('en-GB', { timeZone: tz, weekday: 'short' }).format(s);
    const cells = ex.map((x) => `<span class="tc ${x.high ? 'hw' : 'lw'}"><b>${esc(time(x.time, tz))}</b> ${esc(f(x.level))}</span>`).join('');
    const sun = compact ? '' : (() => { const q = sunDay(s, rec.la, rec.lo); return `<td class="n muted">${q.rise ? esc(time(q.rise, tz)) : '—'}–${q.set ? esc(time(q.set, tz)) : '—'}</td>`; })();
    rows.push(`<tr class="${/Sat|Sun/.test(wd) ? 'we' : ''}"><th scope="row">${d + 1}</th><td class="wd">${wd}</td><td class="mp">${ph ? PH[ph.kind] : ''}</td><td class="tcs">${cells}</td>${sun}</tr>`);
  }
  return `<table class="tt${compact ? ' cp' : ''}"><caption>${MON[m]} ${y}</caption><thead><tr><th>Day</th><th><span class="sr-only">Weekday</span></th><th><span class="sr-only">Moon</span></th><th>${rec.k === 'c' ? 'Max flood / ebb, time and knots' : `Time and height (${hu()})`}</th>${compact ? '' : '<th class="n">Sun</th>'}</tr></thead><tbody>${rows.join('')}</tbody></table>`;
}
function render() {
  const rec = st.rec, app = $('#app'); if (!rec) return;
  const tz = zoneOf(rec.tz), cd = (rec.ty === 's' ? '' : rec.cd) ?? '';
  const head = `<div class="tthead"><h2>${esc(rec.n)} ${rec.k === 'c' ? 'tidal current' : 'tide'} tables ${st.mode === 'year' ? st.y : `— ${MON[st.m]} ${st.y}`}</h2>
    <p>${esc([rec.rg, rec.co].filter(Boolean).join(', '))} · ${rec.la.toFixed(3)}°, ${rec.lo.toFixed(3)}° · times ${esc(offLabel(tz, new Date(Date.UTC(st.y, st.m, 15))))}${tz !== 'UTC' ? ` (${esc(tz)})` : ''} · ${rec.k === 'c' ? 'speeds in knots; + flood, − ebb' : `heights in ${hu()} above ${esc(cd || 'chart datum')}`} · ● new ◐ first quarter ○ full ◑ last quarter</p>
    ${rec.unv ? '<p class="banner warn">Estimated constants — unverified. Do not rely on these tables.</p>' : ''}</div>`;
  app.innerHTML = `<div class="card ttw">${head}${st.mode === 'month' ? month(st.y, st.m) : `<div class="yr">${MON.map((_, m) => month(st.y, m, true)).join('')}</div>`}
    <p class="fine">TidePilot, tidepilot.sujikumar.com. Astronomical predictions from published harmonic constants (${esc(rec.src.n ?? '')}); weather and river flow are not included. Not for navigation. ${esc(rec.at)}</p></div>`;
}
async function setStation(slug: string, shard?: string) {
  const { rec, ref } = await loadRec(slug, shard); st.rec = rec; st.p = predictor(rec, ref); settings.pushRecent(slug); render();
  history.replaceState(null, '', `?s=${slug}`);
}
export async function init() {
  const ys = $<HTMLSelectElement>('[data-y]'), ms = $<HTMLSelectElement>('[data-m]'), now = new Date().getFullYear();
  ys.innerHTML = Array.from({ length: 9 }, (_, i) => now - 2 + i).map((y) => `<option${y === st.y ? ' selected' : ''}>${y}</option>`).join('');
  ms.innerHTML = MON.map((n, i) => `<option value="${i}"${i === st.m ? ' selected' : ''}>${n}</option>`).join('');
  const s = new URLSearchParams(location.search).get('s') || settings.station;
  await picker($('[data-pick]'), { label: 'Station', value: s, onPick: (r) => setStation(r[0], r[10]) });
  await setStation(s);
  ys.addEventListener('change', () => { st.y = +ys.value; render(); }); ms.addEventListener('change', () => { st.m = +ms.value; render(); });
  document.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('button'); if (!b) return;
    if (b.dataset.mode) { st.mode = b.dataset.mode as 'month' | 'year'; $$('[data-mode]').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); ms.disabled = st.mode === 'year'; render(); }
    if (b.matches('[data-print]')) print();
    if (b.matches('[data-csv]') && st.rec) {
      const tz = zoneOf(st.rec.tz), a = fromYmd(tz, st.mode === 'year' ? `${st.y}-01-01` : `${st.y}-${String(st.m + 1).padStart(2, '0')}-01`), b2 = st.mode === 'year' ? fromYmd(tz, `${st.y + 1}-01-01`) : dayStart(tz, a, new Date(Date.UTC(st.y, st.m + 1, 0)).getUTCDate());
      const ex = st.p!.extremes(a, b2);
      download(`tide-table-${slugify(st.rec.n)}-${st.y}${st.mode === 'month' ? '-' + String(st.m + 1).padStart(2, '0') : ''}.csv`, ['utc,local_time,type,value', ...ex.map((x) => `${x.time.toISOString()},${new Intl.DateTimeFormat('sv-SE', { timeZone: tz, dateStyle: 'short', timeStyle: 'short' }).format(x.time)},${st.rec!.k === 'c' ? (x.high ? 'max flood' : 'max ebb') : x.high ? 'HW' : 'LW'},${st.rec!.k === 'c' ? kn(x.level) : x.level.toFixed(3)}`)].join('\n'), 'text/csv');
    }
  });
}
