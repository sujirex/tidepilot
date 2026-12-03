/** Station search palette (press /). Questions go to Neer, the assistant (see neer.ts). */
import { loadIndex, search, countryName } from './data';
import { esc } from '../lib/fmt';

const STOP = /\b(tide|tides|times?|port|station|for|at|in|the)\b/g;

export function initAsk() {
  const btn = document.querySelector<HTMLButtonElement>('[data-ask]');
  let dlg: HTMLDialogElement | null = null;
  const open = () => {
    if (!dlg) {
      dlg = document.createElement('dialog'); dlg.className = 'askd'; dlg.setAttribute('aria-label', 'Search stations');
      dlg.innerHTML = `<form method="dialog" class="askf"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
        <input type="search" name="q" autocomplete="off" spellcheck="false" placeholder="Station, port or country" aria-label="Station name" />
        <button type="submit" class="icon-btn" value="close" aria-label="Close">×</button></form>
        <ul class="askr" role="listbox" aria-label="Stations"></ul>
        <p class="askh">Have a question instead? <button type="button" class="linkb" data-open-neer>Ask Neer</button>, the tide assistant.</p>`;
      document.body.appendChild(dlg);
      const inp = dlg.querySelector('input')!, res = dlg.querySelector<HTMLElement>('.askr')!;
      let tm = 0, seq = 0;
      inp.addEventListener('input', () => {
        clearTimeout(tm);
        tm = window.setTimeout(async () => {
          const q = inp.value.trim(), id = ++seq;
          if (!q) { res.innerHTML = ''; return; }
          const rows = await loadIndex();
          const hits = search(rows, q.replace(STOP, ' '), 12).length ? search(rows, q.replace(STOP, ' '), 12) : search(rows, q, 12);
          if (id !== seq) return;
          res.innerHTML = hits.map((r) => `<li role="option"><a href="${r[6] === 't' ? `/station/${r[0]}/` : `/currents/?s=${r[0]}`}"><b>${esc(r[1])}</b><span>${esc(r[5])}${r[5] ? ' · ' : ''}${esc(countryName(r[4]))}${r[6] === 'c' ? ' · current' : ''}${r[11] ? ' · estimated' : ''}</span></a></li>`).join('') || '<li class="muted">No station matches.</li>';
        }, 160);
      });
      inp.addEventListener('keydown', (e) => { if (e.key === 'ArrowDown') { e.preventDefault(); (res.querySelector('a') as HTMLElement | null)?.focus(); } });
      res.addEventListener('keydown', (e) => {
        const a = (e.target as HTMLElement).closest('li'); if (!a) return;
        if (e.key === 'ArrowDown') { e.preventDefault(); (a.nextElementSibling?.querySelector('a') as HTMLElement | null)?.focus(); }
        if (e.key === 'ArrowUp') { e.preventDefault(); const p = a.previousElementSibling?.querySelector('a') as HTMLElement | null; (p ?? inp).focus(); }
      });
      dlg.addEventListener('click', (e) => { if (e.target === dlg || (e.target as HTMLElement).closest('[data-open-neer]')) dlg!.close(); });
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
