/** Station data on the client: compact index, per-country shards, search, nearest, user settings. */
import type { IndexRow, Rec } from '../lib/tide';

let indexP: Promise<IndexRow[]> | null = null;
const shards = new Map<string, Promise<Record<string, Rec>>>();
export function loadIndex(): Promise<IndexRow[]> {
  indexP ??= fetch('/data/index.json').then((r) => { if (!r.ok) throw new Error('Station list did not load'); return r.json(); }).then((j) => j.rows as IndexRow[]);
  return indexP;
}
function loadShard(sh: string) {
  if (!shards.has(sh)) shards.set(sh, fetch(`/data/s/${sh}.json`).then((r) => { if (!r.ok) throw new Error('Station data did not load'); return r.json(); }));
  return shards.get(sh)!;
}
/** record plus its reference station (subordinates predict from the reference's constituents) */
export async function loadRec(slug: string, shardHint?: string): Promise<{ rec: Rec; ref: Rec }> {
  if (SLUG_ALIAS[slug]) { slug = SLUG_ALIAS[slug]; shardHint = undefined; }
  let sh = shardHint;
  if (!sh) { const row = (await loadIndex()).find((r) => r[0] === slug); if (!row) throw new Error(`Unknown station “${slug}”`); sh = row[10]; }
  const rec = (await loadShard(sh))[slug];
  if (!rec) throw new Error(`Unknown station “${slug}”`);
  if (rec.ty === 'r' || !rec.ref) return { rec, ref: rec };
  const rr = (await loadIndex()).find((r) => r[0] === rec.ref);
  const ref = rr ? (await loadShard(rr[10]))[rec.ref] : undefined;
  if (!ref) throw new Error('Reference station missing');
  return { rec, ref };
}

/* ---------- search ---------- */
const norm = (s: string) => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
const CC_NAME = new Intl.DisplayNames(['en'], { type: 'region' });
export const countryName = (cc: string) => { try { return cc ? CC_NAME.of(cc.toUpperCase()) ?? cc : ''; } catch { return cc; } };
let normCache: string[] | null = null;
/** other names for Indian ports, so "kochi" or "vizag" find them first */
const PLACE_ALIAS: Record<string, string> = { kochi: 'cochin', ernakulam: 'cochin', vizag: 'vishakhapatnam', visakhapatnam: 'vishakhapatnam', madras: 'chennai', goa: 'mormugao', marmagao: 'mormugao', murmugao: 'mormugao', vasco: 'mormugao', bombay: 'mumbai', calcutta: 'kolkata', bharuch: 'dahej', kutch: 'mundra', kachchh: 'mundra', deendayal: 'kandla', surat: 'hazira', paradeep: 'paradip', andaman: 'port blair', lakshadweep: 'minicoy' };
export function search(rows: IndexRow[], q: string, max = 30, kind?: 't' | 'c'): IndexRow[] {
  const n = norm(q); if (!n) return [];
  const al = PLACE_ALIAS[n];
  if (al) { const a = search(rows, al, max, kind), rest = searchRaw(rows, n, max, kind).filter((r) => !a.includes(r)); return [...a, ...rest].slice(0, max); }
  return searchRaw(rows, n, max, kind);
}
function searchRaw(rows: IndexRow[], n: string, max: number, kind?: 't' | 'c'): IndexRow[] {
  normCache ??= rows.map((r) => norm(`${r[1]} ${r[5]} ${countryName(r[4])}`));
  const words = n.split(' ');
  const scored: [number, IndexRow][] = [];
  rows.forEach((r, i) => {
    if (kind && r[6] !== kind) return;
    const h = normCache![i], name = norm(r[1]);
    if (!words.every((w) => h.includes(w))) return;
    let s = 0;
    if (name === n) s += 100; else if (name.startsWith(n)) s += 60; else if (name.includes(n)) s += 30;
    words.forEach((w) => { if (name.split(' ').some((t) => t.startsWith(w))) s += 8; });
    if (r[7] === 'r') s += 3; if (r[6] === 't') s += 2; if (r[11]) s -= 5;
    scored.push([s - name.length * 0.05, r]);
  });
  return scored.sort((a, b) => b[0] - a[0]).slice(0, max).map((x) => x[1]);
}
export function distKm(la1: number, lo1: number, la2: number, lo2: number) {
  const R = 6371, d = Math.PI / 180, a = Math.sin(((la2 - la1) * d) / 2) ** 2 + Math.cos(la1 * d) * Math.cos(la2 * d) * Math.sin(((lo2 - lo1) * d) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}
export function nearest(rows: IndexRow[], la: number, lo: number, n = 8, kind?: 't' | 'c', exclude?: string) {
  return rows.filter((r) => (!kind || r[6] === kind) && r[0] !== exclude).map((r) => [distKm(la, lo, r[2], r[3]), r] as [number, IndexRow]).sort((a, b) => a[0] - b[0]).slice(0, n);
}

/* ---------- settings ---------- */
const K = { st: 'tidepilot-station', fav: 'tidepilot-favourites', units: 'tidepilot-units', clock: 'tidepilot-timefmt', zone: 'tidepilot-zone', recent: 'tidepilot-recent' };
const get = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const set = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private */ } };
export const DEFAULT_STATION = 'dahej-in';
/** slugs that were renamed when Indian ports got calibrated constants */
export const SLUG_ALIAS: Record<string, string> = { 'dahej-in-estimated': 'dahej-in', 'mormugao-in-estimated': 'mormugao-in', 'chennai-in-estimated': 'chennai-in' };
const al = (x: string) => SLUG_ALIAS[x] ?? x;
export const settings = {
  get station() { const v = get(K.st); return v ? al(v) : DEFAULT_STATION; }, set station(v: string) { set(K.st, v); settings.pushRecent(v); },
  get favourites(): string[] { try { return (JSON.parse(get(K.fav) ?? '[]') as string[]).map(al); } catch { return []; } },
  set favourites(v: string[]) { set(K.fav, JSON.stringify(v.slice(0, 24))); },
  toggleFav(s: string) { const f = settings.favourites; settings.favourites = f.includes(s) ? f.filter((x) => x !== s) : [s, ...f]; return settings.favourites.includes(s); },
  get recent(): string[] { try { return [...new Set((JSON.parse(get(K.recent) ?? '[]') as string[]).map(al))]; } catch { return []; } },
  pushRecent(s: string) { set(K.recent, JSON.stringify([s, ...settings.recent.filter((x) => x !== s)].slice(0, 8))); },
  get units(): 'm' | 'ft' { return get(K.units) === 'ft' ? 'ft' : 'm'; }, set units(v) { set(K.units, v); },
  get clock(): '24h' | '12h' { return get(K.clock) === '12h' ? '12h' : '24h'; }, set clock(v) { set(K.clock, v); },
  /** station = the station's own time zone; device = this device; utc */
  get zone(): 'station' | 'device' | 'utc' { const z = get(K.zone); return z === 'device' || z === 'utc' ? z : 'station'; }, set zone(v) { set(K.zone, v); },
};
