/** India hub: Dahej now, live IOC gauges against the prediction, India map, spring range around the coast. */
import { loadIndex, loadRec } from '../data';
import { predictor } from '../../lib/tide';
import { moon } from '../../lib/astro';
import { worldMap } from '../worldmap';
import { loadLive } from '../live';
import { chartFor, type View } from './station';
import { time, dayStart, zoneOf, h as fh, dur } from '../fmtt';
import { esc } from '../../lib/fmt';
import { $ } from '../ui';

const GAUGES: [string, string][] = [['cochin-in', 'coch'], ['vishakhapatnam-in', 'vish'], ['chennai-in', 'chenn'], ['mormugao-in', 'marm'], ['port-blair-in', 'ptbl'], ['minicoy-in', 'mini']];

async function spot() {
  const host = $('[data-spot]');
  const { rec, ref } = await loadRec('dahej-in'), p = predictor(rec, ref), tz = zoneOf(rec.tz), now = new Date();
  const lv = p.level(now), up = p.level(new Date(now.getTime() + 600e3)) > lv, nx = p.extremes(now, new Date(now.getTime() + 30 * 3600e3));
  const d0 = dayStart(rec.tz), today = p.extremes(d0, new Date(d0.getTime() + 86400e3));
  const hi = today.filter((e) => e.high).map((e) => e.level), lo = today.filter((e) => !e.high).map((e) => e.level);
  const rng = hi.length && lo.length ? Math.max(...hi) - Math.min(...lo) : NaN, sr = rec.d.MHWS - rec.d.MLWS;
  const m = moon(now, rec.la, rec.lo), ph = Math.min(m.phase, Math.abs(m.phase - 0.5), 1 - m.phase);
  const nH = nx.find((e) => e.high), nL = nx.find((e) => !e.high);
  const v = { rec, ref, p, days: 3, start: null } as View;
  host.innerHTML = `<div class="grid g4">
      <div class="kpi"><span>Now · ${esc(time(now, tz))}</span><strong>${esc(fh(lv))}</strong><small>${up ? 'rising' : 'falling'}</small></div>
      <div class="kpi"><span>Next high water</span><strong>${nH ? esc(time(nH.time, tz)) : '—'}</strong><small>${nH ? `${esc(fh(nH.level))} · in ${dur(nH.time.getTime() - now.getTime())}` : ''}</small></div>
      <div class="kpi"><span>Next low water</span><strong>${nL ? esc(time(nL.time, tz)) : '—'}</strong><small>${nL ? `${esc(fh(nL.level))} · in ${dur(nL.time.getTime() - now.getTime())}` : ''}</small></div>
      <div class="kpi"><span>Today's range</span><strong>${isFinite(rng) ? esc(fh(rng)) : '—'}</strong><small>${isFinite(rng) ? `${Math.round((rng / sr) * 100)} % of mean spring range · ${ph < 0.07 ? 'springs' : ph > 0.18 ? 'neaps' : 'between springs and neaps'}` : ''}</small></div></div>
    <div class="scroll-x" data-label="Dahej three days" tabindex="0" role="region" aria-label="Dahej tide, three days"><div class="chartw">${chartFor(v, tz, d0, 3)}</div></div>
    <p class="fine">Calibrated to the Dahej Port 2026 tide table: ${rec.fit?.validation.tRms} min and ${Math.round((rec.fit?.validation.hRms ?? 0) * 100)} cm RMS against its high and low waters. <a href="/station/dahej-in/">Full Dahej page</a> · <a href="/tables/?s=dahej-in">monthly tables</a> · <a href="/planner/?s=dahej-in">window planner</a></p>`;
}

async function gauges() {
  const host = $('[data-gauges]');
  host.innerHTML = GAUGES.map(([s]) => `<div class="gi" data-g="${s}"><p class="muted">…</p></div>`).join('');
  await Promise.all(GAUGES.map(async ([s, code]) => {
    const el = host.querySelector<HTMLElement>(`[data-g="${s}"]`)!;
    try {
      const { rec, ref } = await loadRec(s), p = predictor(rec, ref), tz = zoneOf(rec.tz), L = await loadLive(rec, p);
      if (!L) throw new Error('no data');
      const r = L.resid[L.resid.length - 1].h, age = Date.now() - L.last, stale = age > 3 * 3600e3;
      el.innerHTML = `<p class="gn"><a href="/station/${s}/">${esc(rec.n)}</a> <span class="mono muted">${code}</span></p>
        <p class="gs"><span class="chip ${stale ? 'warn' : 'ok'}">${stale ? 'delayed' : 'live'}</span> ${esc(time(L.last, tz))}, ${dur(age)} ago</p>
        <p class="gv"><b>${esc(fh(L.obs[L.obs.length - 1].h))}</b> <span class="${Math.abs(r) > 0.3 ? 'warn-t' : 'muted'}">${r >= 0 ? '+' : '−'}${esc(fh(Math.abs(r)))} vs predicted</span> · 2-day agreement ${(L.rms * 100).toFixed(0)} cm</p>`;
    } catch (e) {
      el.innerHTML = `<p class="gn"><a href="/station/${s}/">${esc(s.replace(/-in$/, '').replace(/-/g, ' '))}</a> <span class="mono muted">${code}</span></p><p class="gs"><span class="chip bad">offline</span> ${esc((e as Error).message)}</p>`;
    }
  }));
}

async function ranges() {
  const rows = (await loadIndex()).filter((r) => r[4] === 'IN' && r[6] === 't').sort((a, b) => b[9] - a[9]);
  const max = Math.max(...rows.map((r) => r[9])), W = 980, rowH = 28, L = 150, R = 70, H = rows.length * rowH + 10;
  const bars = rows.map((r, i) => {
    const w = ((W - L - R) * r[9]) / max, y = 5 + i * rowH;
    return `<a href="/station/${r[0]}/"><text x="${L - 8}" y="${y + 16}" class="tick end">${esc(r[1])}${r[11] ? ' *' : ''}</text><rect x="${L}" y="${y + 4}" width="${w.toFixed(1)}" height="${rowH - 10}" rx="4" class="rb ${r[11] ? 'unv' : ''}" data-tip="${esc(`${r[1]}\nspring range ${r[9].toFixed(2)} m${r[11] ? '\nunverified estimate' : ''}`)}"/><text x="${(L + w + 6).toFixed(1)}" y="${y + 16}" class="tick">${r[9].toFixed(1)} m</text></a>`;
  }).join('');
  $('[data-ranges]').innerHTML = `<div class="scroll-x" data-label="Spring range" tabindex="0" role="region" aria-label="Spring range by station"><svg class="chart rbars" viewBox="0 0 ${W} ${H}" role="group" aria-label="Mean spring tidal range at Indian stations, largest first">${bars}</svg></div><p class="fine">* unverified estimate (TidePilot v1 constants).</p>`;
}

async function map() {
  const rows = await loadIndex(), host = $('[data-map]');
  const m = await worldMap(host, rows, { interactive: true, filter: (r) => r[4] === 'IN', onPick: (r) => { location.href = r[6] === 't' ? `/station/${r[0]}/` : `/currents/?s=${r[0]}`; }, highlight: 'dahej-in' });
  const fit = () => { const b = host.getBoundingClientRect(), w = b.width || 600, h = b.height || 360; m.focus(15.5, 81, Math.min(360 / 31, (360 * h) / (w * 22))); };
  fit();
}

export function init() {
  spot().catch((e) => { $('[data-spot]').innerHTML = `<p class="banner warn">${esc((e as Error).message)}</p>`; });
  gauges(); ranges(); map().catch(() => { /* map optional */ });
  const t = window.setInterval(() => { if (document.visibilityState === 'visible') { spot(); gauges(); } }, 5 * 60e3);
  addEventListener('beforeunload', () => clearInterval(t));
}
