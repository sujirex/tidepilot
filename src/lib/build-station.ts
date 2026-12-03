/** Build-time access to one station record and its predictor (for figures rendered into static pages). */
import { readFileSync } from 'node:fs';
import { predictor, type Rec, type IndexRow } from './tide';
const rows = (): IndexRow[] => JSON.parse(readFileSync('public/data/index.json', 'utf8')).rows;
const shards = new Map<string, Record<string, Rec>>();
export function recOf(slug: string) {
  const R = rows(), row = R.find((r) => r[0] === slug); if (!row) throw new Error(slug);
  const sh = (s: string) => { if (!shards.has(s)) shards.set(s, JSON.parse(readFileSync(`public/data/s/${s}.json`, 'utf8'))); return shards.get(s)!; };
  const rec = sh(row[10])[slug], ref = rec.ref ? sh(R.find((r) => r[0] === rec.ref)![10])[rec.ref] : rec;
  return { rec, ref, p: predictor(rec, ref) };
}
