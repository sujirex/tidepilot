/** Build-time grouping of the station index: continent → country → region. */
import { readFileSync } from 'node:fs';
import type { IndexRow } from './tide';

export const rows = (): IndexRow[] => JSON.parse(readFileSync('public/data/index.json', 'utf8')).rows;
const dn = new Intl.DisplayNames(['en'], { type: 'region' });
export const cname = (cc: string) => { try { return cc ? dn.of(cc.toUpperCase()) ?? cc : 'Other'; } catch { return cc || 'Other'; } };
const CONT: Record<string, string> = {};
export function continents() {
  const R = rows(), shards = new Map<string, any>();
  for (const r of R) { if (!CONT[r[4]]) { const sh = r[10]; if (!shards.has(sh)) shards.set(sh, JSON.parse(readFileSync(`public/data/s/${sh}.json`, 'utf8'))); CONT[r[4]] = shards.get(sh)[r[0]]?.ct ?? 'Other'; } }
  const by = new Map<string, Map<string, IndexRow[]>>();
  for (const r of R) { const c = CONT[r[4]] || 'Other'; if (!by.has(c)) by.set(c, new Map()); const m = by.get(c)!; if (!m.has(r[4])) m.set(r[4], []); m.get(r[4])!.push(r); }
  return [...by.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([c, m]) => ({ continent: c, id: c.toLowerCase().replace(/\s+/g, '-'), countries: [...m.entries()].map(([cc, list]) => ({ cc, name: cname(cc), list })).sort((a, b) => a.name.localeCompare(b.name)) }));
}
