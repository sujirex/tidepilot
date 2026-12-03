/**
 * Build-time data pipeline. Reads the Neaps tide database (published harmonic constants for tide and
 * tidal-current stations worldwide) and writes:
 *   public/data/index.json          compact list of every station (search, map, grouping)
 *   public/data/s/<shard>.json      full station records, one file per country (US/CA by state/province)
 *   public/data/land.json           world land polygons for the map (Natural Earth via world-atlas)
 *   src/generated/stations.json     what the static station pages need at build time
 * Only stations whose licence allows commercial use are kept (public domain, MIT, CC BY 4.0).
 * TidePilot v1's estimated Indian ports are added, flagged as unverified.
 */
import { stations } from '@neaps/tide-database';
import { feature } from 'topojson-client';
import { mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const OUT = 'public/data', GEN = 'src/generated';
rmSync(OUT, { recursive: true, force: true });
mkdirSync(`${OUT}/s`, { recursive: true }); mkdirSync(GEN, { recursive: true });

const r = (v, d) => (v == null || !isFinite(v) ? null : Math.round(v * 10 ** d) / 10 ** d);
const slugify = (s) => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 70);

const ok = stations.filter((s) => s.license?.commercial_use !== false);
const tide = ok.filter((s) => s.kind === 'tide');
const curRef = ok.filter((s) => s.kind === 'current' && s.type === 'reference' && s.harmonic_constituents.length);
const curRefIds = new Set(curRef.map((s) => s.id));
const curSub = ok.filter((s) => s.kind === 'current' && s.type === 'subordinate' && curRefIds.has(String(s.current?.offsets?.reference ?? '').split('@')[0]));
const all = [...tide, ...curRef, ...curSub];
const byId = new Map(all.map((s) => [s.id, s]));

// slugs: name + state/province or country; disambiguate with the source id
const used = new Map(), slugOf = new Map();
for (const s of all) {
  const place = s.region_code ? s.region_code.split('-').pop() : s.country_code || '';
  let base = slugify(`${s.name} ${place}`) || slugify(s.id);
  if (s.kind === 'current') base = `${base}-current`;
  let slug = base;
  if (used.has(slug)) slug = `${base}-${slugify(s.source?.id ?? s.id).slice(-10)}`;
  let k = 2; while (used.has(slug)) slug = `${base}-${k++}`;
  used.set(slug, s.id); slugOf.set(s.id, slug);
}
const shardOf = (s) => {
  const cc = (s.country_code || 'xx').toLowerCase();
  if ((cc === 'us' || cc === 'ca') && s.region_code) return `${cc}-${s.region_code.split('-').pop().toLowerCase()}`;
  return cc;
};
const amp = (hc, n) => hc.find((c) => c.name === n)?.amplitude ?? 0;
/** tidal form factor F = (K1+O1)/(M2+S2) and a spring-range estimate 2(M2+S2) */
function regime(hc) {
  const sd = amp(hc, 'M2') + amp(hc, 'S2'), d = amp(hc, 'K1') + amp(hc, 'O1');
  return { F: sd > 0 ? d / sd : 99, spring: 2 * sd, mixedRange: 2 * (sd + d) };
}
const refOf = (s) => (s.type === 'subordinate' ? byId.get(s.kind === 'current' ? String(s.current.offsets.reference).split('@')[0] : s.offsets?.reference) : s);

const shards = new Map(), index = [], pages = [];
for (const s of all) {
  const slug = slugOf.get(s.id), sh = shardOf(s), ref = refOf(s);
  if (!ref) continue;
  const hcRef = ref.harmonic_constituents;
  const reg = regime(hcRef);
  // representative range for the map: datum range if published, otherwise from the constituents
  const D = s.datums ?? {};
  let range = D.MHHW != null && D.MLLW != null ? D.MHHW - D.MLLW : D.MHW != null && D.MLW != null ? D.MHW - D.MLW : reg.mixedRange * 0.85;
  if (s.type === 'subordinate' && s.kind === 'tide' && s.offsets?.height?.type === 'ratio') range *= (s.offsets.height.high + s.offsets.height.low) / 2;
  if (s.kind === 'current') range = reg.spring / 2; // knots, typical spring max
  const rec = {
    s: slug, n: s.name, la: r(s.latitude, 4), lo: r(s.longitude, 4), tz: s.timezone, k: s.kind === 'tide' ? 't' : 'c', ty: s.type === 'reference' ? 'r' : 's',
    loc: s.locality ?? null, rg: s.region ?? null, co: s.country ?? null, cc: s.country_code ?? null, ct: s.continent ?? null, ctx: s.context ?? null,
    cd: s.chart_datum ?? null, d: Object.fromEntries(Object.entries(s.datums ?? {}).map(([k, v]) => [k, r(v, 3)])),
    b: s.astronomical_bounds ? [r(s.astronomical_bounds.lat, 3), r(s.astronomical_bounds.hat, 3)] : null,
    src: { n: s.source?.name, id: s.source?.id, u: s.source?.url }, at: s.attribution, lic: { t: s.license?.type, u: s.license?.url },
    ep: s.epoch ?? null, q: s.quality?.score ?? null, disc: s.disclaimers && s.disclaimers !== 'No obvious issues' ? s.disclaimers : null,
    nc: s.id.startsWith('noaa') ? 'schureman' : 'iho',
  };
  if (s.type === 'reference') rec.hc = s.harmonic_constituents.map((c) => [c.name, r(c.amplitude, 4), r(c.phase, 2)]);
  else rec.ref = slugOf.get(ref.id);
  if (s.kind === 'tide' && s.type === 'subordinate') rec.off = s.offsets;
  if (s.kind === 'current') rec.cur = s.type === 'reference' ? { fd: s.current?.flood_direction, ed: s.current?.ebb_direction, mf: r(s.current?.mean_flow ?? 0, 3) } : { fd: s.current?.flood_direction, ed: s.current?.ebb_direction, off: s.current?.offsets };
  rec.F = r(reg.F, 2); rec.rng = r(range, 2);
  if (!shards.has(sh)) shards.set(sh, {});
  shards.get(sh)[slug] = rec;
  index.push([slug, s.name, rec.la, rec.lo, rec.cc ?? '', s.region ?? s.country ?? '', rec.k, rec.ty, rec.F, rec.rng, sh]);
  if (s.kind === 'tide') pages.push({ slug, shard: sh });
}

// TidePilot v1 Indian ports (estimated constants), flagged unverified
const legacy = JSON.parse(readFileSync('src/data/legacy-india.json', 'utf8'));
const L = {};
for (const p of legacy.ports) {
  const slug = `${slugify(p.name)}-in-estimated`;
  const hc = p.hc.map(([n, a, g]) => [n, a, g]);
  const reg = regime(hc.map(([name, amplitude]) => ({ name, amplitude })));
  L[slug] = {
    s: slug, n: p.name, la: p.lat, lo: p.lon, tz: 'Asia/Kolkata', k: 't', ty: 'r', loc: p.fullName, rg: p.state, co: 'India', cc: 'IN', ct: 'Asia', ctx: p.fullName,
    cd: 'CD', d: { MSL: p.Z0, MHWS: p.mhws, MLWS: p.mlws, CD: 0 }, b: null,
    src: { n: 'TidePilot v1 estimate (undocumented source)', id: p.id, u: null }, at: 'TidePilot v1 estimated constants — not from a published harmonic analysis.', lic: { t: 'estimate', u: null },
    ep: null, q: null, disc: legacy.note + (p.note ? ' ' + p.note : ''), nc: 'iho', unv: 1, z0: p.Z0, hc, F: r(reg.F, 2), rng: r(p.mhws - p.mlws, 2),
  };
  index.push([slug, p.name, p.lat, p.lon, 'IN', p.state, 't', 'r', L[slug].F, L[slug].rng, 'in-legacy', 1]);
  pages.push({ slug, shard: 'in-legacy' });
}
shards.set('in-legacy', L);

for (const [k, v] of shards) writeFileSync(`${OUT}/s/${k}.json`, JSON.stringify(v));
index.sort((a, b) => a[1].localeCompare(b[1]));
writeFileSync(`${OUT}/index.json`, JSON.stringify({ v: 1, built: new Date().toISOString().slice(0, 10), fields: ['slug', 'name', 'lat', 'lon', 'cc', 'region', 'kind', 'type', 'F', 'range', 'shard', 'unverified'], rows: index }));
writeFileSync(`${GEN}/stations.json`, JSON.stringify(pages));

// world land polygons, quantized to 0.01°
const topo = require('world-atlas/land-50m.json');
const land = feature(topo, topo.objects.land);
const polys = [];
for (const f of land.features) {
  const g = f.geometry, P = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
  for (const poly of P) for (const ring of poly) {
    const q = []; let px = null, py = null;
    for (const [x, y] of ring) { const a = Math.round(x * 100), b = Math.round(y * 100); if (a !== px || b !== py) { q.push(a, b); px = a; py = b; } }
    if (q.length >= 8) polys.push(q);
  }
}
writeFileSync(`${OUT}/land.json`, JSON.stringify(polys));

const nTide = index.filter((x) => x[6] === 't').length, nCur = index.length - nTide;
const countries = new Set(index.map((x) => x[4])).size;
writeFileSync(`${GEN}/stats.json`, JSON.stringify({ stations: index.length, tide: nTide, current: nCur, countries, shards: shards.size, built: new Date().toISOString().slice(0, 10), dbVersion: require('@neaps/tide-database/package.json').version }));
console.log(`data: ${index.length} stations (${nTide} tide, ${nCur} current) in ${countries} countries, ${shards.size} shards, ${polys.length} land rings`);
