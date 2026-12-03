/** Today: your station live, quick switching (favourites, recent, near me), and the world at a glance. */
import { renderStation } from './station';
import { loadIndex, settings, nearest, countryName, DEFAULT_STATION } from '../data';
import { esc } from '../../lib/fmt';
import { $, toast } from '../ui';

async function chips() {
  const rows = await loadIndex(), by = new Map(rows.map((r) => [r[0], r]));
  const chip = (s: string, cls = '') => { const r = by.get(s); return r ? `<a class="chip2 ${cls}" href="${r[6] === 't' ? `/station/${s}/` : `/currents/?s=${s}`}" data-pick="${s}">${esc(r[1])}<span>${esc(countryName(r[4]))}</span></a>` : ''; };
  const fav = settings.favourites, rec = settings.recent.filter((s) => !fav.includes(s));
  $('[data-chips]').innerHTML = `${fav.length ? `<div class="chips"><span class="kick">★ Favourites</span>${fav.map((s) => chip(s, 'fav')).join('')}</div>` : ''}${rec.length ? `<div class="chips"><span class="kick">Recent</span>${rec.slice(0, 6).map((s) => chip(s)).join('')}</div>` : ''}`;
}
async function show(slug: string) {
  const root = $('#app'); root.innerHTML = '<p class="muted">Calculating tides…</p>';
  try {
    const { rec } = await renderStation(root, slug);
    $('[data-title]').innerHTML = `<a href="/station/${rec.s}/">${esc(rec.n)}</a> <span class="muted">${esc([rec.rg, countryName(rec.cc ?? '')].filter(Boolean).join(', '))}</span>${rec.unv ? ' <span class="badge warn">estimated — unverified</span>' : ''}`;
  } catch (e) { root.innerHTML = `<p class="banner warn">${esc((e as Error).message)}</p>`; if (slug !== DEFAULT_STATION) { settings.station = DEFAULT_STATION; show(DEFAULT_STATION); } }
}
export function init() {
  show(settings.station); chips();
  document.addEventListener('click', (e) => {
    const a = (e.target as HTMLElement).closest<HTMLAnchorElement>('[data-pick]');
    if (a && !e.metaKey && !e.ctrlKey) { e.preventDefault(); settings.station = a.dataset.pick!; show(a.dataset.pick!); chips(); scrollTo({ top: 0, behavior: 'smooth' }); }
    if ((e.target as HTMLElement).closest('[data-near]')) {
      if (!('geolocation' in navigator)) return toast('Location is not available in this browser');
      navigator.geolocation.getCurrentPosition(async (pos) => {
        const rows = await loadIndex(), n = nearest(rows, pos.coords.latitude, pos.coords.longitude, 6, 't');
        $('[data-nearlist]').innerHTML = `<div class="chips"><span class="kick">Nearest to you</span>${n.map(([d, r]) => `<a class="chip2" href="/station/${r[0]}/" data-pick="${r[0]}">${esc(r[1])}<span>${d < 10 ? d.toFixed(1) : Math.round(d)} km</span></a>`).join('')}</div>`;
      }, () => toast('Location permission was not given'), { enableHighAccuracy: false, timeout: 10000, maximumAge: 600000 });
    }
  });
}
