/** Station picker: type-ahead over the whole index, keyboard friendly (combobox pattern). */
import { loadIndex, search, countryName } from './data';
import type { IndexRow } from '../lib/tide';
import { esc } from '../lib/fmt';

let n = 0;
export async function picker(host: HTMLElement, opts: { label: string; value?: string; kind?: 't' | 'c'; onPick: (r: IndexRow) => void }) {
  const rows = await loadIndex(), id = `pk${++n}`;
  const cur = rows.find((r) => r[0] === opts.value);
  host.innerHTML = `<div class="pick"><label for="${id}">${esc(opts.label)}</label><input id="${id}" type="search" role="combobox" aria-expanded="false" aria-controls="${id}-l" aria-autocomplete="list" autocomplete="off" spellcheck="false" value="${esc(cur ? `${cur[1]}, ${countryName(cur[4])}` : '')}" placeholder="Type a station or place" /><ul id="${id}-l" role="listbox" hidden></ul></div>`;
  const inp = host.querySelector('input')!, ul = host.querySelector('ul')!;
  let hits: IndexRow[] = [], act = -1;
  const paint = () => { ul.innerHTML = hits.map((r, i) => `<li role="option" id="${id}-o${i}" aria-selected="${i === act}" data-i="${i}"><b>${esc(r[1])}</b> <span>${esc(r[5])}${r[5] ? ' · ' : ''}${esc(countryName(r[4]))}${r[11] ? ' · estimated' : ''}</span></li>`).join(''); ul.hidden = !hits.length; inp.setAttribute('aria-expanded', String(!!hits.length)); if (act >= 0) inp.setAttribute('aria-activedescendant', `${id}-o${act}`); else inp.removeAttribute('aria-activedescendant'); };
  const choose = (r: IndexRow) => { inp.value = `${r[1]}, ${countryName(r[4])}`; hits = []; act = -1; paint(); opts.onPick(r); };
  inp.addEventListener('input', () => { hits = search(rows, inp.value, 10, opts.kind); act = hits.length ? 0 : -1; paint(); });
  inp.addEventListener('focus', () => inp.select());
  inp.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' && hits.length) { e.preventDefault(); act = (act + 1) % hits.length; paint(); }
    else if (e.key === 'ArrowUp' && hits.length) { e.preventDefault(); act = (act - 1 + hits.length) % hits.length; paint(); }
    else if (e.key === 'Enter' && act >= 0) { e.preventDefault(); choose(hits[act]); }
    else if (e.key === 'Escape') { hits = []; paint(); }
  });
  ul.addEventListener('mousedown', (e) => { const li = (e.target as HTMLElement).closest('li'); if (li) { e.preventDefault(); choose(hits[+li.dataset.i!]); } });
  inp.addEventListener('blur', () => setTimeout(() => { hits = []; paint(); }, 120));
}
