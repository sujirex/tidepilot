import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { tidePredictor, currentPredictor, slacks, regimeOf, species, type Rec, type IndexRow } from '../src/lib/tide';

const index = JSON.parse(readFileSync('public/data/index.json', 'utf8')).rows as IndexRow[];
const shardCache = new Map<string, Record<string, Rec>>();
const rec = (slug: string): Rec => { const row = index.find((r) => r[0] === slug)!; const sh = row[10]; if (!shardCache.has(sh)) shardCache.set(sh, JSON.parse(readFileSync(`public/data/s/${sh}.json`, 'utf8'))); return shardCache.get(sh)![slug]; };
const bySrc = (id: string) => { for (const r of index) { const x = rec(r[0]); if (x.src.id === id && x.k === 't') return x; } throw new Error(id); };

// NOAA official high/low predictions, 4–10 Dec 2026, metres above MLLW, GMT (fetched from the CO-OPS API)
const noaa = JSON.parse(readFileSync('tests/noaa-2026-12.json', 'utf8')) as Record<string, string>;
test('high and low waters match NOAA official predictions', () => {
  for (const [id, s] of Object.entries(noaa)) {
    const r = bySrc(id), ref = r.ty === 's' ? rec(r.ref!) : r;
    const p = tidePredictor(r, ref);
    const ex = p.extremes(new Date('2026-12-04T00:00Z'), new Date('2026-12-11T00:00Z'));
    const want = s.split(';').map((x) => { const [t, v, ty] = x.split('|'); return { t: Date.parse(t.replace(' ', 'T') + 'Z'), v: +v, hi: ty === 'H' }; });
    assert.equal(ex.length, want.length, `${id} count`);
    let dt2 = 0;
    want.forEach((w, i) => {
      const e = ex[i]; assert.equal(e.high, w.hi, `${id} type ${i}`);
      const dt = (e.time.getTime() - w.t) / 60e3; dt2 += dt * dt;
      assert.ok(Math.abs(dt) < 9, `${id} time ${i}: ${dt.toFixed(1)} min`);
      assert.ok(Math.abs(e.level - w.v) < 0.09, `${id} height ${i}: ${e.level.toFixed(3)} vs ${w.v}`);
    });
    assert.ok(Math.sqrt(dt2 / want.length) < 4, `${id} rms time`);
  }
});
test('continuous curve agrees with the extremes', () => {
  const r = bySrc('9414290'), p = tidePredictor(r);
  const s = p.series(new Date('2026-12-04T00:00Z'), new Date('2026-12-05T00:00Z'), 6);
  const ex = p.extremes(new Date('2026-12-04T00:00Z'), new Date('2026-12-05T00:00Z'));
  for (const e of ex) { const near = s.reduce((a, b) => (Math.abs(b.t - e.time.getTime()) < Math.abs(a.t - e.time.getTime()) ? b : a)); assert.ok(Math.abs(near.h - e.level) < 0.02); }
});
test('subordinate curve passes through its corrected extremes', () => {
  const r = bySrc('1610367'), p = tidePredictor(r, rec(r.ref!));
  const ex = p.extremes(new Date('2026-12-04T00:00Z'), new Date('2026-12-05T00:00Z'));
  const s = p.series(new Date('2026-12-04T00:00Z'), new Date('2026-12-05T00:00Z'), 1);
  for (const e of ex) { const near = s.reduce((a, b) => (Math.abs(b.t - e.time.getTime()) < Math.abs(a.t - e.time.getTime()) ? b : a)); assert.ok(Math.abs(near.h - e.level) < 0.005); }
});
test('currents: flood, ebb and slack alternate', () => {
  const row = index.find((x) => x[6] === 'c' && x[7] === 'r')!; const r = rec(row[0]), p = currentPredictor(r);
  const a = new Date('2026-12-04T00:00Z'), b = new Date('2026-12-05T00:00Z');
  const ex = p.extremes(a, b), sl = slacks(p, a, b);
  assert.ok(ex.length >= 2 && sl.length >= 2);
  for (let i = 1; i < sl.length; i++) assert.notEqual(sl[i].toFlood, sl[i - 1].toFlood);
});
test('regime and species', () => {
  assert.equal(regimeOf(0.1).key, 'sd'); assert.equal(regimeOf(4).key, 'd');
  assert.equal(species('M2'), 2); assert.equal(species('K1'), 1); assert.equal(species('2N2'), 2); assert.equal(species('MS4'), 4); assert.equal(species('SA'), 0); assert.equal(species('RHO'), 1);
});
test('data: no non-commercial licences, legacy flagged', () => {
  const lic = new Set<string>(); for (const r of index.slice(0, 2000)) lic.add(String(rec(r[0]).lic.t));
  assert.ok(![...lic].some((l) => /nc/i.test(l)));
  const leg = index.filter((r) => r[11] === 1); assert.equal(leg.length, 6);
  for (const s of ['dahej-in', 'mundra-in', 'mormugao-in', 'chennai-in']) assert.ok(rec(s).fit, s);
});
// NOAA official current predictions (max flood/ebb and slack), 4–5 Dec 2026, knots, GMT
const noaaCur = JSON.parse(readFileSync('tests/noaa-currents-2026-12.json', 'utf8')) as Record<string, string>;
test('tidal currents match NOAA official predictions', () => {
  for (const [id, s] of Object.entries(noaaCur)) {
    const row = index.find((x) => x[6] === 'c' && rec(x[0]).src.id === id)!; const r = rec(row[0]), p = currentPredictor(r, r.ty === 's' ? rec(r.ref!) : r);
    const a = new Date('2026-12-04T00:00Z'), b = new Date('2026-12-06T00:00Z'), ex = p.extremes(a, b), sl = slacks(p, a, b);
    for (const x of s.split(';')) {
      const [t, v, ty] = x.split('|'), T = Date.parse(t.replace(' ', 'T') + 'Z');
      if (ty === 'slack') { const m = sl.reduce((q, z) => (Math.abs(z.time.getTime() - T) < Math.abs(q.time.getTime() - T) ? z : q)); assert.ok(Math.abs(m.time.getTime() - T) < 15 * 60e3, `${id} slack ${t}`); }
      else { const m = ex.filter((e) => e.high === (ty === 'flood')).reduce((q, z) => (Math.abs(z.time.getTime() - T) < Math.abs(q.time.getTime() - T) ? z : q)); assert.ok(Math.abs(m.level - +v) < 0.15, `${id} ${ty} ${t}: ${m.level.toFixed(2)} vs ${v}`); assert.ok(Math.abs(m.time.getTime() - T) < 25 * 60e3, `${id} ${ty} time ${t}`); }
    }
  }
});

// Dahej Port's published 2026 tide table: the calibrated constants must reproduce its high and low waters
const dahej = JSON.parse(readFileSync('tests/dahej-2026.json', 'utf8')).events as string[];
test('Dahej matches the port tide table', () => {
  const r = rec('dahej-in'), p = tidePredictor(r, r);
  const want = dahej.map((x) => { const [d, t, v] = x.split(' '); return { t: Date.parse(`${d}T${t.slice(0, 2)}:${t.slice(2)}:00+05:30`), v: +v }; });
  let dt2 = 0, dh2 = 0;
  for (const w of want) {
    const ex = p.extremes(new Date(w.t - 3 * 3600e3), new Date(w.t + 3 * 3600e3));
    const e = ex.sort((a, b) => Math.abs(a.time.getTime() - w.t) - Math.abs(b.time.getTime() - w.t))[0];
    assert.ok(e, `no extreme near ${new Date(w.t).toISOString()}`);
    const dt = (e.time.getTime() - w.t) / 60e3, dh = e.level - w.v; dt2 += dt * dt; dh2 += dh * dh;
    assert.ok(Math.abs(dt) < 4, `time ${new Date(w.t).toISOString()}: ${dt.toFixed(1)} min`);
    assert.ok(Math.abs(dh) < 0.08, `height ${new Date(w.t).toISOString()}: ${dh.toFixed(3)} m`);
  }
  assert.ok(Math.sqrt(dt2 / want.length) < 2, 'time rms'); assert.ok(Math.sqrt(dh2 / want.length) < 0.05, 'height rms');
});
