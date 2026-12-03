/**
 * Live sea level for Indian tide gauges, relayed from the IOC Sea Level Station Monitoring Facility
 * (VLIZ / IOC, doi:10.14284/482). Raw, not quality-controlled data, provided under the IOC Oceanographic
 * Data Exchange Policy. The browser cannot read the facility directly (no CORS), so this Pages Function
 * fetches the last two days, reduces them to 6-minute medians and caches the result for 5 minutes.
 */
const CODES = new Set(['coch', 'vish', 'ptbl', 'mini', 'marm', 'chenn']);
const STEP = 360; // seconds

export async function onRequestGet({ request, waitUntil }) {
  const url = new URL(request.url), code = url.searchParams.get('code') ?? '';
  if (!CODES.has(code)) return json({ error: 'unknown gauge' }, 400, 60);
  const cache = caches.default, key = new Request(`https://tidepilot-cache/gauge/${code}`);
  const hit = await cache.match(key);
  if (hit) return hit;
  let res;
  try {
    const r = await fetch(`https://www.ioc-sealevelmonitoring.org/bgraph.php?code=${code}&output=tab&period=2`, { headers: { 'User-Agent': 'TidePilot (tidepilot.sujikumar.com)' }, cf: { cacheTtl: 240 } });
    if (!r.ok) throw new Error(`facility answered ${r.status}`);
    const html = await r.text();
    const sensor = (html.match(/<td class=field>([^<]+)<\/td>/) || [])[1] ?? '';
    const bins = new Map();
    for (const m of html.matchAll(/<tr><td>(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d)<\/td><td>(-?[\d.]+)<\/td>/g)) {
      const t = Date.parse(m[1].replace(' ', 'T') + 'Z') / 1000, v = +m[2];
      if (!isFinite(t) || !isFinite(v)) continue;
      const k = Math.floor(t / STEP); if (!bins.has(k)) bins.set(k, []); bins.get(k).push(v);
    }
    const points = [...bins.entries()].sort((a, b) => a[0] - b[0]).map(([k, a]) => { a.sort((x, y) => x - y); return [k * STEP + STEP / 2, Math.round(a[a.length >> 1] * 1000) / 1000]; });
    res = json({ code, sensor, updated: new Date().toISOString(), last: points.length ? points[points.length - 1][0] : null, points, source: 'IOC Sea Level Station Monitoring Facility (VLIZ/IOC), doi:10.14284/482 — raw data, not quality controlled' }, 200, 300);
  } catch (e) {
    res = json({ code, error: String(e && e.message || e), points: [] }, 502, 60);
  }
  waitUntil(cache.put(key, res.clone()));
  return res;
}
function json(body, status, maxAge) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': `public, max-age=${maxAge}`, 'X-Content-Type-Options': 'nosniff' } });
}
