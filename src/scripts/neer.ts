/**
 * Neer — TidePilot's tide assistant. A chat panel that reads a station, a day and what you want to know
 * from plain words and answers from the same predictions as the rest of TidePilot, with a small chart,
 * the turning points and links to go further. It remembers the station and day of the conversation, so
 * "and tomorrow?" or "low water?" work as follow-ups. Everything runs in the browser; no text leaves the device.
 */
import { loadIndex, loadRec, search, nearest, countryName, settings } from './data';
import { predictor, slacks, regimeOf, type Rec, type Predictor, type IndexRow } from '../lib/tide';
import { moon, sunDay } from '../lib/astro';
import { time, dateL, dayStart, h as fh, kn, zoneOf, offLabel, dur } from './fmtt';
import { esc } from '../lib/fmt';
import { loadLive } from './live';

let uid = 0;
/** Neer's face: a drop of water riding a wave, on the app's aurora gradient */
export function neerAvatar(size = 36) {
  const id = `nv${++uid}`;
  return `<svg class="nav-av" width="${size}" height="${size}" viewBox="0 0 40 40" aria-hidden="true"><defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0891B2"/><stop offset=".55" stop-color="#2563EB"/><stop offset="1" stop-color="#7C3AED"/></linearGradient></defs>
  <circle cx="20" cy="20" r="20" fill="url(#${id})"/>
  <path d="M20 7.5c4.6 5.6 7.4 9.7 7.4 13.4a7.4 7.4 0 0 1-14.8 0c0-3.7 2.8-7.8 7.4-13.4z" fill="#fff" opacity=".96"/>
  <circle cx="17.4" cy="20.6" r="1.25" fill="#1E3A8A"/><circle cx="22.6" cy="20.6" r="1.25" fill="#1E3A8A"/>
  <path d="M17.2 24c1.6 1.3 4 1.3 5.6 0" stroke="#1E3A8A" stroke-width="1.3" fill="none" stroke-linecap="round"/>
  <path d="M4 31.5c3-2.2 6-2.2 9 0s6 2.2 9 0 6-2.2 9 0 4.5 2 6 1" stroke="#fff" stroke-width="1.8" fill="none" stroke-linecap="round" opacity=".75"/></svg>`;
}

const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
type Intent = 'high' | 'low' | 'now' | 'range' | 'phase' | 'sun' | 'moon' | 'current' | 'all' | 'week' | 'live' | 'acc' | 'help' | 'hi' | 'thanks' | 'near';
const INTENT: [RegExp, Intent][] = [
  [/^(hi|hello|hey|namaste|vanakkam|good (morning|evening|afternoon))\b/, 'hi'], [/\b(thanks|thank you|thx)\b/, 'thanks'],
  [/\b(help|what can you|how do i use|who are you)\b/, 'help'],
  [/\b(live|observed|gauge|real[- ]?time|actual|surge)\b/, 'live'], [/\b(accura\w*|reliab\w*|trust|error|verified|source)\b/, 'acc'],
  [/\b(near me|nearest|closest|around me)\b/, 'near'],
  [/\b(week|7 days|next days|coming days)\b/, 'week'],
  [/\b(high|hw|high water|high tide|max(imum)? tide|bharti)\b/, 'high'], [/\b(low|lw|low water|low tide|oht)\b/, 'low'],
  [/\b(now|right now|current level|at the moment|currently)\b/, 'now'], [/\b(range)\b/, 'range'],
  [/\b(spring|neap)\b/, 'phase'], [/\b(sunrise|sunset|daylight|dark)\b/, 'sun'], [/\b(moon)\b/, 'moon'],
  [/\b(slack|flood|ebb|currents?|stream)\b/, 'current'], [/\b(tides?|times?|table|schedule)\b/, 'all'],
];
const STOP = /\b(what|whats|what's|when|where|is|are|the|at|in|for|of|on|a|an|to|i|my|me|and|about|how|also|then|time|times|tide|tides|water|high|low|hw|lw|today|tomorrow|tonight|now|next|this|week|days?|coming|range|spring|neap|sunrise|sunset|moon|slack|flood|ebb|current|currents|stream|please|show|tell|will|be|it|morning|evening|afternoon|night|port|station|much|right|level|at the moment|max|maximum|minimum|min|table|schedule|currently|daylight|dark|live|observed|gauge|real ?time|realtime|actual|surge|accurate|accuracy|reliable|trust|error|verified|source|near|nearest|closest|around|there|here|same|place|can|you|do|does|give|get|need|want|know|check|bharti|oht|\d{1,2}(st|nd|rd|th)?|jan\w*|feb\w*|mar\w*|apr\w*|may|jun\w*|jul\w*|aug\w*|sep\w*|oct\w*|nov\w*|dec\w*|monday|tuesday|wednesday|thursday|friday|saturday|sunday|\d{4}-\d{2}-\d{2})\b/g;

/** what the conversation is about, so follow-ups can leave things out */
interface Ctx { slug?: string; shard?: string; day?: number; dayText?: boolean; intent?: Intent }
const ctx: Ctx = {};

function parseDay(q: string, tz: string): Date | null {
  const now = new Date();
  if (/\btoday\b|\btonight\b/.test(q)) return dayStart(tz, now);
  if (/\bday after tomorrow\b/.test(q)) return dayStart(tz, now, 2);
  if (/\btomorrow\b/.test(q)) return dayStart(tz, now, 1);
  if (/\byesterday\b/.test(q)) return dayStart(tz, now, -1);
  const inN = q.match(/\bin (\d{1,2}) days?\b/); if (inN) return dayStart(tz, now, +inN[1]);
  const iso = q.match(/\b(\d{4})-(\d{2})-(\d{2})\b/); if (iso) return dayStart(tz, Date.UTC(+iso[1], +iso[2] - 1, +iso[3], 12));
  const dm = q.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\w*/) ?? q.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\w*\s+(\d{1,2})(?:st|nd|rd|th)?\b/);
  if (dm) {
    const [d, m] = /\d/.test(dm[1]) ? [+dm[1], MONTHS.indexOf(dm[2])] : [+dm[2], MONTHS.indexOf(dm[1])];
    let y = now.getUTCFullYear(); if (Date.UTC(y, m, d) < Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) - 86400e3 * 30) y++;
    return dayStart(tz, Date.UTC(y, m, d, 12));
  }
  const wd = DAYS.findIndex((d) => q.includes(d));
  if (wd >= 0) { const today = new Date(dayStart(tz).getTime() + 12 * 3600e3).getUTCDay(); return dayStart(tz, now, (wd - today + 7) % 7 || (/\bnext\b/.test(q) ? 7 : 0)); }
  return null;
}

/** small day curve with the turning points and a now marker */
function spark(p: Predictor, rec: Rec, a: Date, b: Date) {
  const W = 320, H = 92, P = 6, pts = p.series(a, b, 10), ex = p.extremes(a, b), tz = zoneOf(rec.tz);
  const hs = pts.map((q) => q.h), lo = Math.min(...hs), hi = Math.max(...hs), span = hi - lo || 1;
  const X = (t: number) => P + ((t - a.getTime()) / (b.getTime() - a.getTime())) * (W - 2 * P), Y = (h: number) => H - 18 - ((h - lo) / span) * (H - 32);
  const d = pts.map((q, i) => `${i ? 'L' : 'M'}${X(q.t).toFixed(1)},${Y(q.h).toFixed(1)}`).join('');
  const now = Date.now(), nm = now > a.getTime() && now < b.getTime() ? `<line x1="${X(now).toFixed(1)}" x2="${X(now).toFixed(1)}" y1="4" y2="${H - 16}" class="nsp-now"/>` : '';
  const zero = rec.k === 'c' && lo < 0 && hi > 0 ? `<line x1="${P}" x2="${W - P}" y1="${Y(0).toFixed(1)}" y2="${Y(0).toFixed(1)}" class="nsp-zero"/>` : '';
  const dots = ex.map((e) => `<circle cx="${X(e.time.getTime()).toFixed(1)}" cy="${Y(e.level).toFixed(1)}" r="3.2" class="${e.high ? 'nsp-h' : 'nsp-l'}"/><text x="${X(e.time.getTime()).toFixed(1)}" y="${H - 3}" class="nsp-t">${esc(time(e.time, tz))}</text>`).join('');
  return `<svg class="nsp" viewBox="0 0 ${W} ${H}" role="img" aria-label="${rec.k === 'c' ? 'Current' : 'Tide'} curve for ${esc(dateL(a, tz))}">${zero}<path d="${d} L${X(b.getTime()).toFixed(1)},${H - 16} L${P},${H - 16}Z" class="nsp-a"/><path d="${d}" class="nsp-l1"/>${nm}${dots}</svg>`;
}

const acts = (rec: Rec) => {
  const st = rec.k === 't' ? `/station/${rec.s}/` : `/currents/?s=${rec.s}`;
  return `<div class="nacts"><a class="btn sm" href="${st}">Open ${rec.k === 't' ? 'station' : 'current'}</a>${rec.k === 't' ? `<a class="btn sm" href="/tables/?s=${rec.s}">Tide tables</a><a class="btn sm" href="/planner/?s=${rec.s}">Plan a window</a>` : ''}</div>`;
};

function accText(rec: Rec) {
  const f = rec.fit;
  if (rec.unv) return `<p><b>Unverified estimate.</b> These constants come from TidePilot v1 with no documented source; where such estimates could be checked they were off by up to 2½ hours. Use the official Indian Tide Tables for decisions.</p>`;
  if (f?.method === 'table-hourly' || f?.method === 'table-extremes') return `<p><b>Calibrated to the port's own tide table</b> (${esc(f.period)}). Against its high and low waters TidePilot is within ${f.validation.tRms} min RMS (worst ${f.validation.tMax} min) and ${((f.validation.hRms ?? 0) * 100).toFixed(0)} cm RMS.</p>`;
  if (f?.method === 'gauge-30d') return `<p><b>Fitted to the live tide gauge</b> (${esc(f.period)}). On held-back data it matched the gauge to ${((f.validation.cvRms ?? 0) * 100).toFixed(0)} cm RMS. Seasonal sea level shifts are not captured by one month.</p>`;
  return `<p><b>Published harmonic constants</b>${rec.src?.n ? ` from ${esc(rec.src.n)}` : ''}. Where TidePilot checked against official predictions, times agree within a few minutes. Weather is not included.</p>`;
}

async function pickRow(q: string, intent: Intent | undefined): Promise<{ row?: IndexRow; named: boolean }> {
  const rows = await loadIndex();
  const place = q.replace(/[?,.!]/g, ' ').replace(STOP, ' ').replace(/\s+/g, ' ').trim();
  if (place.length >= 3) {
    const row = search(rows, place, 1, intent === 'current' ? 'c' : undefined)[0] ?? search(rows, place, 1)[0];
    if (row) return { row, named: true };
  }
  const slug = ctx.slug ?? settings.station;
  return { row: rows.find((r) => r[0] === slug), named: false };
}

async function geo(): Promise<GeolocationPosition> {
  return new Promise((ok, no) => navigator.geolocation ? navigator.geolocation.getCurrentPosition(ok, no, { timeout: 8000, maximumAge: 600e3 }) : no(new Error('no geolocation')));
}

/** builds Neer's reply to one message */
export async function reply(q0: string): Promise<string> {
  const q = q0.toLowerCase().trim();
  let intent = INTENT.find(([re]) => re.test(q))?.[1];
  const follow = /^(and|what about|how about|also|then|same)\b/.test(q) || (!!ctx.slug && (!!intent || parseDay(q, 'Asia/Kolkata') !== null));
  if (intent === 'hi') return `<p>Hello. Ask me about any of 8,400 tide and current stations — try a port and a day. I know Indian ports well, Dahej especially.</p>`;
  if (intent === 'thanks') return `<p>You're welcome. Fair tides.</p>`;
  if (intent === 'help') return `<p>I answer from TidePilot's own predictions, on this device:</p><ul class="nl"><li><i>high tide Dahej tomorrow</i></li><li><i>tide now Kochi</i> · <i>live Chennai</i> (observed gauge)</li><li><i>this week Mundra</i> · <i>range Bhavnagar 15 Dec</i></li><li><i>slack Golden Gate</i> · <i>sunset Mumbai</i> · <i>spring or neap?</i></li><li><i>how accurate is Dahej?</i> · <i>nearest station</i></li></ul><p>Follow-ups work: <i>and Friday?</i>, <i>low water?</i>, <i>what about Hazira?</i></p>`;
  if (intent === 'near') {
    try {
      const pos = await geo(), rows = await loadIndex(), n = nearest(rows, pos.coords.latitude, pos.coords.longitude, 5, 't');
      return `<p>Nearest tide stations:</p><ul class="nl">${n.map(([km, r]) => `<li><a href="/station/${r[0]}/">${esc(r[1])}</a> <span class="muted">${km.toFixed(0)} km</span></li>`).join('')}</ul>`;
    } catch { return `<p>I could not get your location. Tell me a port name instead, or open the <a href="/map/">map</a>.</p>`; }
  }
  const { row, named } = await pickRow(q, intent);
  if (!row) return `<p>Which station? Try “high tide Dahej tomorrow”.</p>`;
  if (!intent) intent = follow && ctx.intent ? ctx.intent : named ? 'all' : undefined;
  if (!intent) return `<p>I did not catch that. Ask me about a port and a day, like “low water Mumbai Friday”, or type <i>help</i>.</p>`;
  const { rec, ref } = await loadRec(row[0], row[10]);
  const tz = zoneOf(rec.tz), p = predictor(rec, ref);
  const sameStation = rec.s === ctx.slug;
  const day = parseDay(q, rec.tz) ?? (sameStation && follow && ctx.day ? new Date(ctx.day) : dayStart(rec.tz));
  Object.assign(ctx, { slug: rec.s, shard: row[10], day: day.getTime(), intent: ['acc', 'live'].includes(intent) ? ctx.intent ?? 'all' : intent });
  const end = new Date(day.getTime() + 86400e3), f = (v: number) => (rec.k === 'c' ? kn(v) : fh(v));
  const head = `<p class="nh"><b>${esc(rec.n)}</b>${rec.rg ? `, ${esc(rec.rg)}` : ''} · ${esc(countryName(rec.cc ?? ''))}${rec.fit ? ' <span class="badge good">calibrated</span>' : ''}${rec.unv ? ' <span class="badge warn">unverified</span>' : ''}<br><span class="muted">${esc(dateL(day, tz))} · ${esc(offLabel(tz, day))}</span></p>`;
  const ex = p.extremes(day, end);
  const list = (e: typeof ex) => `<ul class="nex">${e.map((x) => `<li class="${x.high ? 'hw' : 'lw'}${x.time.getTime() < Date.now() ? ' past' : ''}"><span>${rec.k === 'c' ? (x.high ? 'Max flood' : 'Max ebb') : x.high ? 'High' : 'Low'}</span><b>${esc(time(x.time, tz))}</b><span class="mono">${esc(f(x.level))}</span></li>`).join('')}</ul>`;
  const card = (body: string, chart = true) => head + (chart ? spark(p, rec, day, end) : '') + body + acts(rec);

  if (intent === 'acc') return head + accText(rec) + acts(rec);
  if (intent === 'live') {
    if (!rec.gauge) {
      const g = (await loadIndex()).filter((r) => ['cochin-in', 'vishakhapatnam-in', 'port-blair-in', 'minicoy-in', 'mormugao-in', 'chennai-in'].includes(r[0]));
      return head + `<p>${esc(rec.n)} has no live gauge feed in TidePilot. Live observed levels are shown for ${g.map((r) => `<a href="/station/${r[0]}/">${esc(r[1])}</a>`).join(', ')}.${rec.cc === 'IN' ? ' Dahej has no public real-time gauge; its predictions are calibrated to the port\'s tide table instead.' : ''}</p>` + acts(rec);
    }
    try {
      const L = await loadLive(rec, p); if (!L) throw new Error('No data');
      const last = L.obs[L.obs.length - 1], res = L.resid[L.resid.length - 1];
      return head + `<p>Gauge <b>${esc(rec.gauge)}</b>, last reading ${esc(time(L.last, tz))} (${dur(Date.now() - L.last)} ago): <b>${esc(fh(last.h))}</b> on the predicted datum, ${Math.abs(res.h) < 0.1 ? 'as predicted' : `${esc(fh(Math.abs(res.h)))} ${res.h > 0 ? 'higher' : 'lower'} than predicted`}. Over two days the two agree to ${(L.rms * 100).toFixed(0)} cm RMS.</p>` + acts(rec);
    } catch (e) { return head + `<p>The live feed is not answering right now (${esc((e as Error).message)}). Predictions still work.</p>` + acts(rec); }
  }
  if (intent === 'sun') { const s = sunDay(day, rec.la, rec.lo); return head + `<p>Sunrise <b>${s.rise ? esc(time(s.rise, tz)) : '—'}</b> · sunset <b>${s.set ? esc(time(s.set, tz)) : '—'}</b>${s.rise && s.set ? ` · ${dur(s.set.getTime() - s.rise.getTime())} of daylight` : ''}.</p>` + acts(rec); }
  if (intent === 'moon') { const m = moon(new Date(day.getTime() + 12 * 3600e3), rec.la, rec.lo); return head + `<p>${esc(m.name)}, ${(m.fraction * 100).toFixed(0)} % lit. Moonrise ${m.rise ? esc(time(m.rise, tz)) : '—'}, moonset ${m.set ? esc(time(m.set, tz)) : '—'}.</p>` + acts(rec); }
  if (rec.k === 'c' || intent === 'current') {
    if (rec.k !== 'c') return head + `<p>${esc(rec.n)} is a tide station. Open <a href="/currents/">Tidal currents</a> for stream predictions, or ask about a current station by name.</p>`;
    const sl = slacks(p, day, end);
    return card(list(ex) + `<p>Slack water: ${sl.map((s) => `${esc(time(s.time, tz))} (${s.toFlood ? 'to flood' : 'to ebb'})`).join(', ') || 'none'}.</p>`);
  }
  if (intent === 'week') {
    const rows: string[] = [];
    for (let i = 0; i < 7; i++) {
      const a = new Date(day.getTime() + i * 86400e3), e = p.extremes(a, new Date(a.getTime() + 86400e3));
      rows.push(`<tr><th scope="row">${esc(new Intl.DateTimeFormat('en-GB', { timeZone: tz, weekday: 'short', day: 'numeric' }).format(a))}</th><td>${e.map((x) => `<span class="${x.high ? 'hw' : 'lw'}">${x.high ? 'H' : 'L'} ${esc(time(x.time, tz))}</span>`).join(' ')}</td></tr>`);
    }
    return head + `<table class="nwk"><tbody>${rows.join('')}</tbody></table>` + acts(rec);
  }
  if (intent === 'now') {
    const t = new Date(), lv = p.level(t), lv2 = p.level(new Date(t.getTime() + 600e3)), nx = p.extremes(t, new Date(t.getTime() + 26 * 3600e3))[0], d0 = dayStart(rec.tz);
    return head.replace(esc(dateL(day, tz)), esc(dateL(t, tz))) + spark(p, rec, d0, new Date(d0.getTime() + 86400e3)) + `<p>Now about <b>${esc(fh(lv))}</b> and ${lv2 > lv ? 'rising' : 'falling'}${nx ? `; next ${nx.high ? 'high' : 'low'} water <b>${esc(time(nx.time, tz))}</b> at ${esc(fh(nx.level))}, in ${dur(nx.time.getTime() - t.getTime())}` : ''}.${rec.gauge ? ' Ask <i>live</i> for the observed level.' : ''}</p>` + acts(rec);
  }
  if (intent === 'high' || intent === 'low') { const e = ex.filter((x) => x.high === (intent === 'high')); return card(e.length ? list(e) : `<p>No ${intent} water on this day.</p>`); }
  if (intent === 'range') { const hi = Math.max(...ex.filter((x) => x.high).map((x) => x.level)), lo = Math.min(...ex.filter((x) => !x.high).map((x) => x.level)); return card(`<p>Range about <b>${esc(fh(hi - lo))}</b> (highest ${esc(fh(hi))}, lowest ${esc(fh(lo))}).</p>`); }
  if (intent === 'phase') { const m = moon(new Date(day.getTime() + 12 * 3600e3), rec.la, rec.lo), d = Math.min(m.phase, Math.abs(m.phase - 0.5), 1 - m.phase); return head + `<p>${esc(m.name)}. ${d < 0.07 ? 'Spring tides around now (largest range), usually peaking a day or two after new or full moon.' : d > 0.18 ? 'Neap tides around now (smallest range).' : 'Between springs and neaps.'} Regime: ${esc(regimeOf(rec.F).label.toLowerCase())}.</p>` + acts(rec); }
  return card(list(ex));
}

const SUGGEST = ['High tide Dahej today', 'Tide now', 'This week Mundra', 'Live Chennai', 'How accurate is Dahej?', 'Nearest station'];

export function initNeer() {
  const fab = document.createElement('button');
  fab.type = 'button'; fab.className = 'neer-fab'; fab.setAttribute('aria-label', 'Ask Neer, the tide assistant'); fab.setAttribute('aria-expanded', 'false');
  fab.innerHTML = `${neerAvatar(30)}<span>Ask Neer</span>`;
  const panel = document.createElement('section');
  panel.className = 'neer-panel'; panel.hidden = true; panel.setAttribute('aria-label', 'Neer, tide assistant');
  panel.innerHTML = `<header class="np-h">${neerAvatar(38)}<div><p class="np-n">Neer</p><p class="np-s"><span class="np-dot" aria-hidden="true"></span>Tide assistant · runs on your device</p></div><span class="grow"></span>
      <button type="button" class="icon-btn" data-np-clear aria-label="New conversation" title="New conversation"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg></button>
      <button type="button" class="icon-btn" data-np-close aria-label="Close Neer">×</button></header>
    <div class="np-log" role="log" aria-live="polite"></div>
    <div class="np-sug"></div>
    <form class="np-f"><input name="q" autocomplete="off" placeholder="Ask about any port and day…" aria-label="Message Neer" maxlength="200" /><button type="submit" class="np-send" aria-label="Send"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button></form>`;
  document.body.append(fab, panel);
  const log = panel.querySelector<HTMLElement>('.np-log')!, sug = panel.querySelector<HTMLElement>('.np-sug')!, form = panel.querySelector('form')!, inp = form.querySelector('input')!;
  const KEY = 'tp-neer';
  let hist: { who: 'u' | 'n'; html: string }[] = [];
  try { hist = JSON.parse(sessionStorage.getItem(KEY) ?? '[]'); } catch { /* storage unavailable */ }
  const save = () => { try { sessionStorage.setItem(KEY, JSON.stringify(hist.slice(-30))); } catch { /* ignore */ } };
  const bubble = (who: 'u' | 'n', html: string) => {
    const el = document.createElement('div'); el.className = `nm ${who}`;
    el.innerHTML = who === 'n' ? `${neerAvatar(26)}<div class="nb2">${html}</div>` : `<div class="nb2">${html}</div>`;
    log.appendChild(el); log.scrollTop = log.scrollHeight; return el;
  };
  const greet = () => bubble('n', `<p>Hi, I'm <b>Neer</b> — water, in Tamil and Hindi. Ask me when the tide turns at any port, or what a gauge is reading right now.</p>`);
  const chips = () => { sug.innerHTML = SUGGEST.map((s) => `<button type="button" class="np-chip">${esc(s)}</button>`).join(''); };
  const render = () => { log.innerHTML = ''; greet(); for (const m of hist) bubble(m.who, m.html); chips(); };
  let busy = false;
  const ask = async (text: string) => {
    const t = text.trim(); if (!t || busy) return; busy = true;
    const u = esc(t); bubble('u', u); hist.push({ who: 'u', html: u }); inp.value = '';
    const typing = bubble('n', '<span class="np-typing" aria-label="Neer is typing"><i></i><i></i><i></i></span>');
    let html: string;
    try { [html] = await Promise.all([reply(t), new Promise((r) => setTimeout(r, 380))]); } catch (e) { html = `<p>Something went wrong: ${esc((e as Error).message)}</p>`; }
    typing.querySelector('.nb2')!.innerHTML = html; log.scrollTop = log.scrollHeight;
    hist.push({ who: 'n', html }); save(); busy = false;
  };
  const open = (q?: string) => {
    if (panel.hidden) { panel.hidden = false; fab.setAttribute('aria-expanded', 'true'); document.body.classList.add('np-open'); if (!log.childElementCount) render(); }
    if (q) ask(q); else inp.focus();
  };
  const close = () => { panel.hidden = true; fab.setAttribute('aria-expanded', 'false'); document.body.classList.remove('np-open'); fab.focus(); };
  fab.addEventListener('click', () => (panel.hidden ? open() : close()));
  panel.querySelector('[data-np-close]')!.addEventListener('click', close);
  panel.querySelector('[data-np-clear]')!.addEventListener('click', () => { hist = []; for (const k of Object.keys(ctx)) delete (ctx as Record<string, unknown>)[k]; save(); render(); inp.focus(); });
  sug.addEventListener('click', (e) => { const b = (e.target as HTMLElement).closest('.np-chip'); if (b) ask(b.textContent ?? ''); });
  form.addEventListener('submit', (e) => { e.preventDefault(); ask(inp.value); });
  panel.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  document.addEventListener('click', (e) => { const b = (e.target as HTMLElement).closest<HTMLElement>('[data-open-neer]'); if (b) { e.preventDefault(); open(b.dataset.openNeer || undefined); } });
  addEventListener('keydown', (e) => { const t = e.target as HTMLElement; if (e.key.toLowerCase() === 'n' && e.altKey) { e.preventDefault(); open(); } else if (e.key === '?' && !/INPUT|TEXTAREA|SELECT/.test(t.tagName) && !t.isContentEditable) { e.preventDefault(); open(); } });
}
