/** Station view: live water level, today's tides, multi-day chart, weekly table, 30-day range, sun and moon, exports. */
import type { Predictor, Rec, Ext } from '../../lib/tide';
import { predictor, regimeOf } from '../../lib/tide';
import { tideChart } from '../../lib/draw/tidechart';
import { gauge, moonIcon, datumLadder, sunEarthMoon, spectrum, phasors } from '../../lib/draw/diagrams';
import { nights, sunDay, moon, phaseEvents } from '../../lib/astro';
import { loadRec, settings, countryName } from '../data';
import { h as fh, hz, hu, kn, time, dateS, dateL, wk, dayNum, zoneOf, offLabel, dayStart, ymd, fromYmd, dur, FT } from '../fmtt';
import { esc } from '../../lib/fmt';
import { $, download, slug as slugify, toast } from '../ui';
import { loadLive, livePanel } from '../live';

export interface View { rec: Rec; ref: Rec; p: Predictor; days: number; start: Date | null }
const PHASE_SYM: Record<string, string> = { new: '● New', first: '◐ First quarter', full: '○ Full', last: '◑ Last quarter' };

function controls(v: View, tz: string) {
  const o = (val: string, l: string, cur: string) => `<option value="${val}"${val === cur ? ' selected' : ''}>${l}</option>`;
  return `<div class="tbar" role="group" aria-label="Display options">
    <label><span class="sr-only">Day</span><input type="date" data-date value="${ymd(tz, v.start ?? new Date())}" aria-label="Start date" /></label>
    <button type="button" class="btn sm" data-today>Today</button>
    <div class="seg-btns" role="group" aria-label="Days shown">${[1, 3, 7].map((d) => `<button type="button" class="btn sm" data-days="${d}" aria-pressed="${v.days === d}">${d} day${d > 1 ? 's' : ''}</button>`).join('')}</div>
    <span class="grow"></span>
    <label class="sel"><span class="sr-only">Times in</span><select data-zone aria-label="Times in">${o('station', `Station time (${offLabel(v.rec.tz)})`, settings.zone)}${o('device', 'My time', settings.zone)}${o('utc', 'UTC', settings.zone)}</select></label>
    <div class="seg-btns" role="group" aria-label="Clock">${['24h', '12h'].map((c) => `<button type="button" class="btn sm" data-clock="${c}" aria-pressed="${settings.clock === c}">${c}</button>`).join('')}</div>
    ${v.rec.k === 't' ? `<div class="seg-btns" role="group" aria-label="Units">${['m', 'ft'].map((u) => `<button type="button" class="btn sm" data-units="${u}" aria-pressed="${settings.units === u}">${u}</button>`).join('')}</div>` : ''}
  </div>`;
}

function nowPanel(v: View, tz: string) {
  const { rec, p } = v, now = new Date(), t0 = dayStart(tz, now), t1 = new Date(t0.getTime() + 86400e3);
  const lv = p.level(now), lv2 = p.level(new Date(now.getTime() + 600e3)), rising = lv2 > lv, rate = (lv2 - lv) * 6;
  const today = p.extremes(t0, t1), next = p.extremes(now, new Date(now.getTime() + 30 * 3600e3)).slice(0, 2);
  const dayEx = p.extremes(new Date(t0.getTime() - 6 * 3600e3), new Date(t1.getTime() + 6 * 3600e3));
  const lo = Math.min(...dayEx.map((e) => e.level), lv), hi = Math.max(...dayEx.map((e) => e.level), lv);
  const s = sunDay(t0, rec.la, rec.lo), m = moon(now, rec.la, rec.lo), ev = phaseEvents(new Date(now.getTime() - 86400e3), 32).slice(0, 4);
  const dsp = Math.min(m.phase, Math.abs(m.phase - 0.5), 1 - m.phase);
  const sn = dsp < 0.07 ? 'Spring tides' : dsp > 0.18 ? 'Neap tides' : m.phase < 0.25 || (m.phase > 0.5 && m.phase < 0.75) ? 'Springs → neaps' : 'Neaps → springs';
  const f = (x: number) => (rec.k === 'c' ? kn(x) : fh(x));
  const lab = (e: Ext) => (rec.k === 'c' ? (e.high ? 'Max flood' : 'Max ebb') : e.high ? 'High' : 'Low');
  return `<div class="nowg">
    <div class="card nowc">${rec.k === 't' ? gauge(lv, lo, hi, rising, (x) => fh(x)) : curArrow(lv, rec)}
      <div><p class="kick">Now · ${esc(time(now, tz))}</p><p class="big">${esc(f(lv))}</p>
      <p class="muted">${rec.k === 'c' ? (lv >= 0 ? 'Flooding' : 'Ebbing') + (rec.cur?.fd != null ? ` toward ${lv >= 0 ? rec.cur.fd : rec.cur.ed}°` : '') : `${rising ? 'Rising' : 'Falling'} ${esc(hz(Math.abs(rate)))} ${hu()}/h`}</p>
      ${next.map((e) => `<p class="nx"><b>${lab(e)}</b> ${esc(time(e.time, tz))} <span class="mono">${esc(f(e.level))}</span> <span class="muted">in ${dur(e.time.getTime() - now.getTime())}</span></p>`).join('')}</div></div>
    <div class="card"><h2>Today <small>${esc(dateS(now, tz))}</small></h2><ul class="exl">${today.map((e) => `<li class="${e.high ? 'hw' : 'lw'}${e.time < now ? ' past' : ''}"><span>${lab(e)}</span><b>${esc(time(e.time, tz))}</b><span class="mono">${esc(f(e.level))}</span></li>`).join('') || '<li>No turning points today</li>'}</ul>
      <p class="sunl">☀ ${s.rise ? esc(time(s.rise, tz)) : '—'} – ${s.set ? esc(time(s.set, tz)) : '—'}${s.rise && s.set ? ` · ${dur(s.set.getTime() - s.rise.getTime())} daylight` : ''}</p></div>
    <div class="card moonc">${moonIcon(m.phase, 54)}<div><p class="kick">${esc(m.name)} · ${(m.fraction * 100).toFixed(0)} %</p><p><b>${sn}</b></p>
      <p class="muted">${ev.map((e) => `${PHASE_SYM[e.kind]} ${esc(dateS(e.time, tz))}`).join(' · ')}</p>
      <p class="muted">Moonrise ${m.rise ? esc(time(m.rise, tz)) : '—'} · moonset ${m.set ? esc(time(m.set, tz)) : '—'}</p></div></div></div>`;
}
function curArrow(v: number, rec: Rec) {
  const dir = v >= 0 ? rec.cur?.fd ?? 0 : rec.cur?.ed ?? 180;
  return `<svg viewBox="0 0 120 120" class="gauge" role="img" aria-label="Current toward ${dir} degrees"><circle cx="60" cy="60" r="48" class="gtank" />${['N', 'E', 'S', 'W'].map((c, i) => `<text x="${60 + Math.sin((i * Math.PI) / 2) * 38}" y="${64 - Math.cos((i * Math.PI) / 2) * 38}" class="tick mid">${c}</text>`).join('')}<g transform="rotate(${dir} 60 60)"><path d="M60,22 L70,52 L63,50 L63,96 L57,96 L57,50 L50,52 Z" class="carr ${v >= 0 ? 'fl' : 'eb'}" /></g></svg>`;
}

export function chartFor(v: View, tz: string, start: Date, days: number, W = 980) {
  const { rec, p } = v, end = new Date(start.getTime() + days * 86400e3);
  const pts = p.series(start, end, days > 3 ? 12 : 6), ex = p.extremes(start, end);
  const conv = rec.k === 't' && settings.units === 'ft' ? FT : 1;
  const P = pts.map((x) => ({ t: x.t, h: x.h * conv })), E = ex.map((e) => ({ ...e, level: e.level * conv }));
  const dayTicks: number[] = [], hourTicks: number[] = [];
  for (let d = 0; d <= days; d++) dayTicks.push(dayStart(tz, start, d).getTime());
  const step = days === 1 ? 3 : days === 3 ? 6 : 12;
  for (let tt = start.getTime(); tt < end.getTime(); tt += step * 3600e3) hourTicks.push(tt);
  const D = rec.ty === 's' ? v.ref.d : rec.d, cd = (rec.ty === 's' ? v.ref.cd : rec.cd) ?? '', base = cd && D[cd] != null ? D[cd] : 0;
  const lines = rec.k === 't' ? [['MSL', 'MSL'], ['HAT', 'HAT'], ['LAT', 'LAT']].filter(([k]) => D[k] != null && k !== cd).map(([k, l]) => ({ y: (D[k] - base) * conv, label: l, cls: 'ref' })) : [];
  return tideChart([{ pts: P }], E, {
    W, H: days === 1 ? 300 : 320, label: `${rec.k === 'c' ? 'Current speed' : 'Tide height'} at ${rec.n}, ${days} day${days > 1 ? 's' : ''} from ${dateL(start, tz)}`, tz,
    units: rec.k === 'c' ? 'kn' : settings.units, fmtTime: (t) => time(t, tz), fmtDay: (t) => dateS(t, tz),
    fmtH: (x) => (rec.k === 'c' ? `${x.toFixed(1)}` : `${x.toFixed(settings.units === 'ft' ? 1 : 2)}`),
    nights: nights(start.getTime(), end.getTime(), rec.la, rec.lo), now: Date.now(), lines, dayTicks: days > 1 ? dayTicks : [], hourTicks, current: rec.k === 'c',
  });
}

function weekTable(v: View, tz: string, start: Date) {
  const { rec, p } = v, f = (x: number) => (rec.k === 'c' ? kn(x) : fh(x));
  const rows = Array.from({ length: 7 }, (_, d) => {
    const a = dayStart(tz, start, d), b = dayStart(tz, start, d + 1), ex = p.extremes(a, b), s = sunDay(a, rec.la, rec.lo);
    const hi = ex.filter((e) => e.high), lo = ex.filter((e) => !e.high);
    const range = hi.length && lo.length ? Math.max(...hi.map((e) => e.level)) - Math.min(...lo.map((e) => e.level)) : NaN;
    return `<tr><th scope="row">${esc(wk(a, tz))} ${esc(dayNum(a, tz))}</th><td>${ex.map((e) => `<span class="pill ${e.high ? 'hw' : 'lw'}">${rec.k === 'c' ? (e.high ? 'F' : 'E') : e.high ? 'H' : 'L'} ${esc(time(e.time, tz))} <b>${esc(f(e.level))}</b></span>`).join(' ')}</td><td class="n">${rec.k === 't' && isFinite(range) ? esc(fh(range)) : '—'}</td><td class="n">${s.rise ? esc(time(s.rise, tz)) : '—'} / ${s.set ? esc(time(s.set, tz)) : '—'}</td></tr>`;
  });
  return `<div class="tw"><table class="t wt"><thead><tr><th>Day</th><th>${rec.k === 'c' ? 'Max flood (F) and ebb (E)' : 'High (H) and low (L) water'}</th><th class="n">Range</th><th class="n">Sunrise / set</th></tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
}

/** daily range over 30 days: springs and neaps from the predictions themselves */
function rangeStrip(v: View, tz: string, start: Date) {
  const { p } = v, n = 30, W = 980, H = 170, L = 44, B = 34, out: string[] = [], vals: { t: number; r: number }[] = [];
  for (let d = 0; d < n; d++) {
    const a = dayStart(tz, start, d), ex = p.extremes(a, new Date(a.getTime() + 86400e3));
    const hi = ex.filter((e) => e.high).map((e) => e.level), lo = ex.filter((e) => !e.high).map((e) => e.level);
    vals.push({ t: a.getTime(), r: hi.length && lo.length ? Math.max(...hi) - Math.min(...lo) : 0 });
  }
  const max = Math.max(...vals.map((x) => x.r)) || 1, bw = (W - L - 10) / n;
  const ev = phaseEvents(start, 31);
  for (const f of [0.5, 1]) out.push(`<line x1="${L}" x2="${W - 10}" y1="${10 + (1 - f) * (H - 10 - B)}" y2="${10 + (1 - f) * (H - 10 - B)}" class="grid" /><text x="${L - 5}" y="${14 + (1 - f) * (H - 10 - B)}" class="tick end">${hz(max * f, 1)}</text>`);
  vals.forEach((x, i) => {
    const hh = (x.r / max) * (H - 10 - B), cls = x.r > max * 0.85 ? 'spr' : x.r < max * 0.55 ? 'nep' : '';
    out.push(`<rect x="${(L + i * bw + 1).toFixed(1)}" y="${(H - B - hh).toFixed(1)}" width="${(bw - 2).toFixed(1)}" height="${hh.toFixed(1)}" rx="2" class="rb ${cls}" data-tip="${esc(`${dateS(x.t, tz)}\nrange ${fh(x.r)}`)}" />`);
    if (i % 5 === 0) out.push(`<text x="${(L + i * bw + bw / 2).toFixed(1)}" y="${H - B + 14}" class="tick mid">${esc(dayNum(x.t, tz))} ${esc(new Intl.DateTimeFormat('en-GB', { timeZone: tz, month: 'short' }).format(x.t))}</text>`);
  });
  for (const e of ev) { const i = (e.time.getTime() - start.getTime()) / 86400e3; if (i >= 0 && i < n) out.push(`<text x="${(L + i * bw).toFixed(1)}" y="${H - 4}" class="tick mid">${e.kind === 'new' ? '●' : e.kind === 'full' ? '○' : e.kind === 'first' ? '◐' : '◑'}</text>`); }
  out.push(`<text x="12" y="${(H - B) / 2}" class="cap mid" transform="rotate(-90 12 ${(H - B) / 2})">${hu()}</text>`);
  return `<svg viewBox="0 0 ${W} ${H}" class="chart dia" role="img" aria-label="Daily tidal range for 30 days, showing springs and neaps">${out.join('')}</svg>`;
}

/** how good are this station's constants: shown for stations whose constants TidePilot fitted */
function fitPanel(rec: Rec) {
  if (rec.unv) return `<div class="card acc warn"><h2>Accuracy: unverified estimate</h2><p>These constants come from TidePilot v1 and their source is not documented. Where such estimates could be checked against real data they were off by up to 2½ hours. Treat the times as indicative only and use the official Indian Tide Tables for any decision.</p></div>`;
  const f = rec.fit; if (!f) return '';
  if (f.method === 'gauge-30d') return `<div class="card acc"><h2>Accuracy: fitted to the live gauge</h2><p>Constants fitted by TidePilot to ${f.n.toLocaleString('en-US')} readings (${esc(f.period)}) of the IOC gauge <b>${esc(f.code ?? '')}</b>. Fitted on the first half and tested on the second, the prediction matched the gauge to <b>${((f.validation.cvRms ?? 0) * 100).toFixed(0)} cm RMS</b>. A month of data does not capture seasonal sea level changes; expect larger errors in other seasons.</p></div>`;
  return `<div class="card acc good"><h2>Accuracy: calibrated to the port's tide table</h2><p>Constants fitted by TidePilot to the ${f.method === 'table-hourly' ? `${f.n.toLocaleString('en-US')} hourly heights` : `${f.n.toLocaleString('en-US')} high and low waters`} of the ${esc(f.period)} port tide table. Against that table's high and low waters, TidePilot is within <b>${f.validation.tRms} min RMS</b> (worst ${f.validation.tMax} min) and <b>${((f.validation.hRms ?? 0) * 100).toFixed(0)} cm RMS</b> (worst ${((f.validation.hMax ?? 0) * 100).toFixed(0)} cm)${f.validation.n ? ` over ${f.validation.n} tides` : ''}. Predictions for other years use the same constants with that year's astronomy.</p></div>`;
}

function ics(v: View, days = 30) {
  const { rec, p } = v, a = new Date(), b = new Date(a.getTime() + days * 86400e3), ex = p.extremes(a, b);
  const z = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//TidePilot//tides//EN', 'CALSCALE:GREGORIAN', `X-WR-CALNAME:Tides ${rec.n}`];
  for (const e of ex) {
    const what = rec.k === 'c' ? (e.high ? 'Max flood' : 'Max ebb') : e.high ? 'High water' : 'Low water';
    const val = rec.k === 'c' ? `${Math.abs(e.level).toFixed(1)} kn` : `${e.level.toFixed(2)} m`;
    lines.push('BEGIN:VEVENT', `UID:${rec.s}-${e.time.getTime()}@tidepilot.sujikumar.com`, `DTSTAMP:${z(new Date())}`, `DTSTART:${z(e.time)}`, `DTEND:${z(new Date(e.time.getTime() + 600e3))}`, `SUMMARY:${what} ${val} — ${rec.n}`, `DESCRIPTION:Predicted by TidePilot from published harmonic constants. Not for navigation.`, 'END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

export async function renderStation(root: HTMLElement, slugName: string, shardHint?: string, compact = false) {
  const { rec, ref } = await loadRec(slugName, shardHint);
  const v: View = { rec, ref, p: predictor(rec, ref), days: compact ? 1 : 3, start: null };
  const draw = () => {
    const tz = zoneOf(rec.tz), start = v.start ?? dayStart(tz);
    const W = Math.min(980, Math.max(560, root.clientWidth));
    root.innerHTML = `${controls(v, tz)}${nowPanel(v, tz)}${rec.gauge ? '<div data-live><div class="card live"><h2><span class="pulse" aria-hidden="true"></span>Live gauge</h2><p class="muted">Loading the last two days of readings…</p></div></div>' : ''}${fitPanel(rec)}
      <div class="card"><h2>${rec.k === 'c' ? 'Current' : 'Tide'} curve <small>${esc(dateL(start, tz))}${v.days > 1 ? ` + ${v.days - 1} days` : ''} · times ${esc(offLabel(tz, start))}${rec.k === 't' ? ` · heights above ${esc((rec.ty === 's' ? ref.cd : rec.cd) ?? 'datum')}` : ' · knots, + flood / − ebb'}</small></h2>
        <div class="scroll-x" data-label="Tide curve"><div class="chartw">${chartFor(v, tz, start, v.days, W)}</div></div>
        <p class="legend-row"><span><i class="lg-night"></i>night</span><span><i class="lg-now"></i>now</span><span>● high · ● low water${rec.k === 't' ? ' · dashed lines: datums' : ''}</span></p></div>
      ${compact ? '' : `<div class="card"><h2>Next 7 days</h2>${weekTable(v, tz, start)}</div>
      ${rec.k === 't' ? `<div class="card"><h2>Springs and neaps <small>daily range, next 30 days</small></h2>${rangeStrip(v, tz, start)}<p class="fine">Taller bars are spring tides, shorter ones neaps. Springs follow new (●) and full (○) moon, usually by one to two days at most places (the age of the tide).</p></div>
      <div class="card"><h2>Why springs and neaps</h2>${sunEarthMoon(moon(new Date(), rec.la, rec.lo).phase)}</div>` : ''}
      <div class="card exp"><h2>Take it with you</h2><div class="toggles"><button type="button" class="btn" data-csv>CSV — 30 days of ${rec.k === 'c' ? 'max/slack' : 'high and low waters'}</button><button type="button" class="btn" data-ics>Calendar (.ics) — 30 days</button><a class="btn" href="/tables/?s=${rec.s}">Printable tide tables</a><a class="btn" href="/planner/?s=${rec.s}">Plan a tidal window</a></div>
        <p class="fine">Regime: ${esc(regimeOf(rec.F).label.toLowerCase())}. Predictions are astronomical tides only — weather, surge and river flow can change the real level. Not for navigation.</p></div>`}`;
    const lad = document.querySelector('[data-ladder]');
    if (lad && rec.k === 't') lad.innerHTML = datumLadder(rec.ty === 's' ? ref.d : rec.d, rec.ty === 's' ? ref.cd : rec.cd, (x) => fh(x), v.p.level(new Date()));
    const sp = document.querySelector('[data-spectrum]'), ph = document.querySelector('[data-phasors]');
    if (sp && !sp.childElementCount) sp.innerHTML = spectrum(ref.hc ?? [], rec.k === 'c' ? 'kn' : 'm');
    if (ph && !ph.childElementCount) ph.innerHTML = phasors(ref.hc ?? []);
  };
  let live: Awaited<ReturnType<typeof loadLive>> | null = null, liveErr = '';
  const paintLive = () => { const el = root.querySelector('[data-live]'); if (el) el.innerHTML = live ? livePanel(rec, live) : liveErr ? `<div class="card live"><h2>Live gauge</h2><p class="muted">${esc(liveErr)}</p></div>` : el.innerHTML; };
  const fetchLive = async () => { if (!rec.gauge) return; try { live = await loadLive(rec, v.p); liveErr = ''; } catch (e) { liveErr = (e as Error).message; } paintLive(); };
  const draw0 = draw;
  const drawAll = () => { draw0(); paintLive(); };
  drawAll(); fetchLive();
  const liveTick = window.setInterval(() => { if (document.visibilityState === 'visible') fetchLive(); }, 5 * 60e3);
  addEventListener('beforeunload', () => clearInterval(liveTick));
  const tick = window.setInterval(() => { if (document.visibilityState === 'visible' && !root.querySelector(':focus')) drawAll(); }, 60e3);
  root.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('button'); if (!b) return;
    if (b.dataset.days) { v.days = +b.dataset.days; drawAll(); }
    if (b.dataset.units) { settings.units = b.dataset.units as 'm' | 'ft'; drawAll(); }
    if (b.dataset.clock) { settings.clock = b.dataset.clock as '24h' | '12h'; drawAll(); }
    if (b.matches('[data-today]')) { v.start = null; drawAll(); }
    if (b.matches('[data-ics]')) download(`tides-${slugify(rec.n)}.ics`, ics(v), 'text/calendar');
    if (b.matches('[data-csv]')) {
      const a = new Date(), ex = v.p.extremes(a, new Date(a.getTime() + 30 * 86400e3)), tz = zoneOf(rec.tz);
      download(`tides-${slugify(rec.n)}.csv`, ['utc,local,type,' + (rec.k === 'c' ? 'speed_kn' : 'height_m'), ...ex.map((x) => `${x.time.toISOString()},${dateS(x.time, tz)} ${time(x.time, tz)},${rec.k === 'c' ? (x.high ? 'max flood' : 'max ebb') : x.high ? 'HW' : 'LW'},${x.level.toFixed(3)}`)].join('\n'), 'text/csv');
    }
  });
  root.addEventListener('change', (e) => {
    const t = e.target as HTMLInputElement;
    if (t.matches('[data-zone]')) { settings.zone = t.value as 'station'; drawAll(); }
    if (t.matches('[data-date]') && t.value) { v.start = fromYmd(zoneOf(rec.tz), t.value); drawAll(); }
  });
  addEventListener('beforeunload', () => clearInterval(tick));
  return { rec, ref };
}

export async function init() {
  const root = $('#app'), slug = root.dataset.slug!, shard = root.dataset.shard;
  try {
    const { rec } = await renderStation(root, slug, shard);
    const fav = document.querySelector<HTMLButtonElement>('[data-fav]'), mine = document.querySelector<HTMLButtonElement>('[data-mine]');
    const setFav = () => { const on = settings.favourites.includes(rec.s); fav!.setAttribute('aria-pressed', String(on)); fav!.textContent = on ? '★ Favourite' : '☆ Favourite'; };
    setFav(); settings.pushRecent(rec.s);
    fav?.addEventListener('click', () => { const on = settings.toggleFav(rec.s); setFav(); toast(on ? 'Added to favourites' : 'Removed from favourites'); });
    mine?.addEventListener('click', () => { settings.station = rec.s; toast(`${rec.n} is now your station on the Today page`); });
    void countryName;
  } catch (e) { root.innerHTML = `<p class="banner warn">${esc((e as Error).message)}</p>`; }
}
