/**
 * Search palette and Neer, the tide question box. Neer runs entirely in the browser: it reads a station
 * name, a day and what you want to know from plain words, then answers from the same predictions as the
 * rest of TidePilot. No text leaves the device.
 */
import { loadIndex, loadRec, search, countryName, settings } from './data';
import { predictor, slacks, regimeOf } from '../lib/tide';
import { moon, sunDay } from '../lib/astro';
import { time, dateL, dayStart, h as fh, kn, zoneOf, offLabel, dur } from './fmtt';
import { esc } from '../lib/fmt';

const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const INTENT: [RegExp, string][] = [
  [/\b(high|hw|high water|high tide|max(imum)? tide)\b/, 'high'], [/\b(low|lw|low water|low tide)\b/, 'low'],
  [/\b(now|right now|current level|at the moment|currently)\b/, 'now'], [/\b(range)\b/, 'range'],
  [/\b(spring|neap)\b/, 'phase'], [/\b(sunrise|sunset|daylight|dark)\b/, 'sun'], [/\b(moon)\b/, 'moon'],
  [/\b(slack|flood|ebb|current|stream)\b/, 'current'], [/\b(tides?|times?|table|schedule)\b/, 'all'],
];
const STOP = /\b(what|whats|when|is|are|the|at|in|for|of|on|a|an|time|times|tide|tides|water|high|low|hw|lw|today|tomorrow|tonight|now|next|this|week|range|spring|neap|sunrise|sunset|moon|slack|flood|ebb|current|currents|stream|please|show|me|tell|will|be|it|day|morning|evening|afternoon|night|port|station|how|much|right|level|at the moment|max|maximum|minimum|min|table|schedule|currently|and|daylight|dark|\d{1,2}(st|nd|rd|th)?|jan\w*|feb\w*|mar\w*|apr\w*|may|jun\w*|jul\w*|aug\w*|sep\w*|oct\w*|nov\w*|dec\w*|monday|tuesday|wednesday|thursday|friday|saturday|sunday|\d{4}-\d{2}-\d{2})\b/g;

function parseDay(q: string, tz: string): Date {
  const now = new Date();
  if (/\btomorrow\b/.test(q)) return dayStart(tz, now, 1);
  const iso = q.match(/\b(\d{4})-(\d{2})-(\d{2})\b/); if (iso) return dayStart(tz, Date.UTC(+iso[1], +iso[2] - 1, +iso[3], 12));
  const dm = q.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\w*/) ?? q.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\w*\s+(\d{1,2})(?:st|nd|rd|th)?\b/);
  if (dm) {
    const [d, m] = /\d/.test(dm[1]) ? [+dm[1], MONTHS.indexOf(dm[2])] : [+dm[2], MONTHS.indexOf(dm[1])];
    let y = now.getUTCFullYear(); if (Date.UTC(y, m, d) < Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) - 86400e3 * 30) y++;
    return dayStart(tz, Date.UTC(y, m, d, 12));
  }
  const wd = DAYS.findIndex((d) => q.includes(d));
  if (wd >= 0) { const today = new Date(dayStart(tz).getTime() + 12 * 3600e3).getUTCDay(); return dayStart(tz, now, (wd - today + 7) % 7 || (/\bnext\b/.test(q) ? 7 : 0)); }
  return dayStart(tz, now);
}

async function answer(q0: string): Promise<string | null> {
  const q = q0.toLowerCase();
  const intent = INTENT.find(([re]) => re.test(q))?.[1];
  if (!intent) return null;
  const rows = await loadIndex();
  const place = q.replace(/[?,.!]/g, ' ').replace(STOP, ' ').replace(/\s+/g, ' ').trim();
  let row = place ? search(rows, place, 1, intent === 'current' ? 'c' : undefined)[0] ?? search(rows, place, 1)[0] : undefined;
  if (!row) row = rows.find((r) => r[0] === settings.station);
  if (!row) return `<p>Which station? Try “high tide Mumbai tomorrow”.</p>`;
  const { rec, ref } = await loadRec(row[0], row[10]);
  const tz = zoneOf(rec.tz), day = parseDay(q, rec.tz), end = new Date(day.getTime() + 86400e3), p = predictor(rec, ref);
  const link = `<a href="${rec.k === 't' ? `/station/${rec.s}/` : `/currents/?s=${rec.s}`}">${esc(rec.n)}</a>`;
  const where = `${link}${rec.rg ? `, ${esc(rec.rg)}` : ''} · ${esc(countryName(rec.cc ?? ''))}`;
  const head = `<p class="nh">${where}<br><span class="muted">${esc(dateL(day, tz))} · times ${esc(offLabel(tz, day))}</span>${rec.unv ? '<br><span class="badge warn">estimated constants — unverified</span>' : ''}</p>`;
  const ex = p.extremes(day, end), f = (v: number) => (rec.k === 'c' ? kn(v) : fh(v));
  const list = (e: typeof ex) => `<ul class="nl">${e.map((x) => `<li><b>${rec.k === 'c' ? (x.high ? 'Max flood' : 'Max ebb') : x.high ? 'High water' : 'Low water'}</b> ${esc(time(x.time, tz))} <span class="mono">${esc(f(x.level))}</span></li>`).join('')}</ul>`;
  if (intent === 'sun') { const s = sunDay(day, rec.la, rec.lo); return head + `<p>Sunrise ${s.rise ? esc(time(s.rise, tz)) : '—'} · sunset ${s.set ? esc(time(s.set, tz)) : '—'}${s.rise && s.set ? ` · ${dur(s.set.getTime() - s.rise.getTime())} of daylight` : ''}.</p>`; }
  if (intent === 'moon') { const m = moon(new Date(day.getTime() + 12 * 3600e3), rec.la, rec.lo); return head + `<p>${esc(m.name)}, ${(m.fraction * 100).toFixed(0)} % lit. Moonrise ${m.rise ? esc(time(m.rise, tz)) : '—'}, moonset ${m.set ? esc(time(m.set, tz)) : '—'}.</p>`; }
  if (rec.k === 'c' || intent === 'current') {
    if (rec.k !== 'c') return head + '<p>That is a tide station. Search for a current station nearby, or open <a href="/currents/">Tidal currents</a>.</p>';
    const sl = slacks(p, day, end);
    return head + list(ex) + `<p>Slack water: ${sl.map((s) => `${esc(time(s.time, tz))} (${s.toFlood ? 'to flood' : 'to ebb'})`).join(', ') || 'none'}.</p>`;
  }
  if (intent === 'now') {
    const t = new Date(), lv = p.level(t), lv2 = p.level(new Date(t.getTime() + 600e3)), nx = p.extremes(t, new Date(t.getTime() + 26 * 3600e3))[0];
    return head.replace(esc(dateL(day, tz)), esc(dateL(t, tz))) + `<p>Now about <b>${esc(fh(lv))}</b> and ${lv2 > lv ? 'rising' : 'falling'}${nx ? `; next ${nx.high ? 'high' : 'low'} water ${esc(time(nx.time, tz))} at ${esc(fh(nx.level))}, in ${dur(nx.time.getTime() - t.getTime())}` : ''}.</p>`;
  }
  if (intent === 'high' || intent === 'low') { const e = ex.filter((x) => x.high === (intent === 'high')); return head + (e.length ? list(e) : `<p>No ${intent} water on this day.</p>`); }
  if (intent === 'range') { const hi = Math.max(...ex.filter((x) => x.high).map((x) => x.level)), lo = Math.min(...ex.filter((x) => !x.high).map((x) => x.level)); return head + `<p>Range about <b>${esc(fh(hi - lo))}</b> (highest ${esc(fh(hi))}, lowest ${esc(fh(lo))}).</p>`; }
  if (intent === 'phase') { const m = moon(new Date(day.getTime() + 12 * 3600e3), rec.la, rec.lo), d = Math.min(m.phase, Math.abs(m.phase - 0.5), 1 - m.phase); return head + `<p>${esc(m.name)}. ${d < 0.07 ? 'Spring tides around now (largest range), usually peaking a day or two after new or full moon.' : d > 0.18 ? 'Neap tides around now (smallest range).' : 'Between springs and neaps.'} Regime: ${esc(regimeOf(rec.F).label.toLowerCase())}.</p>`; }
  return head + list(ex);
}

export function initAsk() {
  const btn = document.querySelector<HTMLButtonElement>('[data-ask]');
  let dlg: HTMLDialogElement | null = null;
  const open = () => {
    if (!dlg) {
      dlg = document.createElement('dialog'); dlg.className = 'askd'; dlg.setAttribute('aria-label', 'Search stations or ask Neer');
      dlg.innerHTML = `<form method="dialog" class="askf"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
        <input type="search" name="q" autocomplete="off" spellcheck="false" placeholder="Station, or ask: high tide Mumbai tomorrow" aria-label="Station name or tide question" />
        <button type="submit" class="icon-btn" value="close" aria-label="Close">×</button></form>
        <div class="askn" aria-live="polite"></div><ul class="askr" role="listbox" aria-label="Stations"></ul>
        <p class="askh">Neer answers questions like <i>low water Dover on Friday</i>, <i>tide now Kochi</i>, <i>range Bhavnagar 15 Dec</i>, <i>sunset Sydney</i>, <i>slack Golden Gate</i>.</p>`;
      document.body.appendChild(dlg);
      const inp = dlg.querySelector('input')!, res = dlg.querySelector<HTMLElement>('.askr')!, nr = dlg.querySelector<HTMLElement>('.askn')!;
      let tm = 0, seq = 0;
      inp.addEventListener('input', () => {
        clearTimeout(tm);
        tm = window.setTimeout(async () => {
          const q = inp.value.trim(), id = ++seq;
          if (!q) { res.innerHTML = ''; nr.innerHTML = ''; return; }
          const rows = await loadIndex();
          const hits = search(rows, q.replace(STOP, ' '), 12).length ? search(rows, q.replace(STOP, ' '), 12) : search(rows, q, 12);
          if (id !== seq) return;
          res.innerHTML = hits.map((r) => `<li role="option"><a href="${r[6] === 't' ? `/station/${r[0]}/` : `/currents/?s=${r[0]}`}"><b>${esc(r[1])}</b><span>${esc(r[5])}${r[5] ? ' · ' : ''}${esc(countryName(r[4]))}${r[6] === 'c' ? ' · current' : ''}${r[11] ? ' · estimated' : ''}</span></a></li>`).join('') || '<li class="muted">No station matches.</li>';
          try { const a = await answer(q); if (id === seq) nr.innerHTML = a ? `<div class="neer"><span class="nb">Neer</span>${a}</div>` : ''; } catch (e) { nr.textContent = String((e as Error).message); }
        }, 160);
      });
      inp.addEventListener('keydown', (e) => { if (e.key === 'ArrowDown') { e.preventDefault(); (res.querySelector('a') as HTMLElement | null)?.focus(); } });
      res.addEventListener('keydown', (e) => {
        const a = (e.target as HTMLElement).closest('li'); if (!a) return;
        if (e.key === 'ArrowDown') { e.preventDefault(); (a.nextElementSibling?.querySelector('a') as HTMLElement | null)?.focus(); }
        if (e.key === 'ArrowUp') { e.preventDefault(); const p = a.previousElementSibling?.querySelector('a') as HTMLElement | null; (p ?? inp).focus(); }
      });
      dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg!.close(); });
      inp.form?.addEventListener('submit', (e) => { const first = res.querySelector('a'); if (first && inp.value.trim()) { e.preventDefault(); location.href = (first as HTMLAnchorElement).href; } });
    }
    dlg.showModal(); (dlg.querySelector('input') as HTMLInputElement).select();
  };
  btn?.addEventListener('click', open);
  addEventListener('keydown', (e) => {
    const t = e.target as HTMLElement;
    if (e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(t.tagName) && !t.isContentEditable) { e.preventDefault(); open(); }
  });
  document.addEventListener('click', (e) => { if ((e.target as HTMLElement).closest('[data-open-ask]')) open(); });
}
