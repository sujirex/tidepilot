/** World map on a canvas: land from Natural Earth, every station as a dot, pan and zoom by mouse, touch and keys. */
import type { IndexRow } from '../lib/tide';

export type ColorBy = 'regime' | 'range' | 'kind';
export interface MapOpts { interactive?: boolean; colorBy?: ColorBy; onPick?: (r: IndexRow) => void; filter?: (r: IndexRow) => boolean; highlight?: string | null }
let landP: Promise<number[][]> | null = null;
const loadLand = () => (landP ??= fetch('/data/land.json').then((r) => r.json()));
const css = (v: string) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();

export function regimeClass(F: number) { return F < 0.25 ? 0 : F < 1.5 ? 1 : F < 3 ? 2 : 3; }
export const REGIME_LABELS = ['Semidiurnal', 'Mixed, mainly semidiurnal', 'Mixed, mainly diurnal', 'Diurnal'];
export const RANGE_STEPS = [0.5, 1, 2, 4, 6];

export async function worldMap(host: HTMLElement, rows: IndexRow[], o: MapOpts = {}) {
  const land = await loadLand();
  const cv = document.createElement('canvas'); cv.className = 'wm'; cv.setAttribute('role', 'img');
  cv.setAttribute('aria-label', `World map of ${rows.length.toLocaleString('en-US')} tide and current stations`);
  host.replaceChildren(cv);
  if (o.interactive) { cv.tabIndex = 0; }
  const ctx = cv.getContext('2d')!;
  let W = 0, H = 0, dpr = 1, k = 1, cx = 0, cy = 15, colorBy: ColorBy = o.colorBy ?? 'regime', filter = o.filter, hl = o.highlight ?? null;
  const base = () => W / 360;
  const X = (lo: number) => W / 2 + (lo - cx) * base() * k, Y = (la: number) => H / 2 - (la - cy) * base() * k;
  const unX = (x: number) => cx + (x - W / 2) / (base() * k), unY = (y: number) => cy - (y - H / 2) / (base() * k);
  const pal = () => ({ sea: css('--sea') || css('--plate'), land: css('--land') || css('--plate-2'), coast: css('--border-2'), c: [css('--c1'), css('--c3'), css('--c4'), css('--c7')], seq: [css('--q1'), css('--q2'), css('--q3'), css('--q4'), css('--q5'), css('--q6')], ink: css('--ink'), cur: css('--c2') });
  const colorOf = (r: IndexRow, P: ReturnType<typeof pal>) => {
    if (colorBy === 'kind') return r[6] === 'c' ? P.cur : P.c[0];
    if (colorBy === 'range') { const i = RANGE_STEPS.findIndex((s) => r[9] < s); return P.seq[i < 0 ? 5 : i]; }
    return P.c[regimeClass(r[8])];
  };
  const draw = () => {
    const P = pal();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = P.sea; ctx.fillRect(0, 0, W, H);
    // graticule
    ctx.strokeStyle = P.coast; ctx.globalAlpha = 0.35; ctx.lineWidth = 0.5; ctx.beginPath();
    for (let lo = -180; lo <= 180; lo += 30) { ctx.moveTo(X(lo), Y(85)); ctx.lineTo(X(lo), Y(-85)); }
    for (let la = -60; la <= 80; la += 30) { ctx.moveTo(X(-180), Y(la)); ctx.lineTo(X(180), Y(la)); }
    ctx.stroke(); ctx.globalAlpha = 1;
    ctx.fillStyle = P.land; ctx.strokeStyle = P.coast; ctx.lineWidth = 0.6;
    for (const off of [-360, 0, 360]) {
      if (X(-180 + off) > W || X(180 + off) < 0) continue;
      ctx.beginPath();
      for (const ring of land) {
        ctx.moveTo(X(ring[0] / 100 + off), Y(ring[1] / 100));
        for (let i = 2; i < ring.length; i += 2) ctx.lineTo(X(ring[i] / 100 + off), Y(ring[i + 1] / 100));
        ctx.closePath();
      }
      ctx.fill(); ctx.stroke();
    }
    const r = Math.max(1.6, Math.min(5, 1.4 * Math.sqrt(k)));
    for (const row of rows) {
      if (filter && !filter(row)) continue;
      const x = X(row[3]), y = Y(row[2]);
      if (x < -5 || x > W + 5 || y < -5 || y > H + 5) continue;
      ctx.fillStyle = colorOf(row, P); ctx.beginPath(); ctx.arc(x, y, row[11] ? r + 1 : r, 0, 6.2832); ctx.fill();
      if (row[11]) { ctx.strokeStyle = P.ink; ctx.lineWidth = 1; ctx.stroke(); }
    }
    if (hl) { const row = rows.find((q) => q[0] === hl); if (row) { ctx.strokeStyle = P.ink; ctx.lineWidth = 2.2; ctx.beginPath(); ctx.arc(X(row[3]), Y(row[2]), r + 6, 0, 6.2832); ctx.stroke(); } }
  };
  let fitted = false;
  const kMin = () => Math.max(1, (H * 360) / (W * 150));
  const size = () => { const b = host.getBoundingClientRect(); W = b.width; H = b.height; if (!fitted && W > 0) { k = kMin(); fitted = true; } dpr = Math.min(2, devicePixelRatio || 1); cv.width = W * dpr; cv.height = H * dpr; cv.style.width = `${W}px`; cv.style.height = `${H}px`; draw(); };
  new ResizeObserver(size).observe(host); size();
  addEventListener('tp:theme', draw);
  const clamp = () => { k = Math.max(kMin(), Math.min(160, k)); cy = Math.max(-80, Math.min(80, cy)); cx = ((cx + 540) % 360) - 180; };
  const zoomAt = (f: number, x: number, y: number) => { const lo = unX(x), la = unY(y); k *= f; clamp(); cx += lo - unX(x); cy += la - unY(y); clamp(); draw(); };
  const pick = (x: number, y: number) => {
    let best: IndexRow | null = null, bd = 12 * 12;
    for (const row of rows) { if (filter && !filter(row)) continue; const dx = X(row[3]) - x, dy = Y(row[2]) - y, d = dx * dx + dy * dy; if (d < bd) { bd = d; best = row; } }
    return best;
  };
  if (o.interactive) {
    let drag: { x: number; y: number; cx: number; cy: number; moved: boolean } | null = null; const pts = new Map<number, { x: number; y: number }>(); let pinch = 0;
    cv.addEventListener('pointerdown', (e) => { cv.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.offsetX, y: e.offsetY }); if (pts.size === 1) drag = { x: e.offsetX, y: e.offsetY, cx, cy, moved: false }; if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = Math.hypot(a.x - b.x, a.y - b.y); } });
    cv.addEventListener('pointermove', (e) => {
      if (pts.has(e.pointerId)) pts.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
      if (pts.size === 2) { const [a, b] = [...pts.values()], d = Math.hypot(a.x - b.x, a.y - b.y); if (pinch) zoomAt(d / pinch, (a.x + b.x) / 2, (a.y + b.y) / 2); pinch = d; return; }
      if (drag) { const dx = e.offsetX - drag.x, dy = e.offsetY - drag.y; if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true; cx = drag.cx - dx / (base() * k); cy = drag.cy + dy / (base() * k); clamp(); draw(); }
      else { cv.style.cursor = pick(e.offsetX, e.offsetY) ? 'pointer' : 'grab'; }
    });
    const up = (e: PointerEvent) => { pts.delete(e.pointerId); if (drag && !drag.moved && pts.size === 0) { const r = pick(e.offsetX, e.offsetY); if (r) o.onPick?.(r); } if (pts.size === 0) drag = null; pinch = 0; };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    cv.addEventListener('wheel', (e) => { e.preventDefault(); zoomAt(Math.exp(-e.deltaY * 0.0015), e.offsetX, e.offsetY); }, { passive: false });
    cv.addEventListener('keydown', (e) => {
      const s = 30 / (base() * k), m: Record<string, () => void> = { ArrowLeft: () => (cx -= s), ArrowRight: () => (cx += s), ArrowUp: () => (cy += s), ArrowDown: () => (cy -= s), '+': () => (k *= 1.4), '=': () => (k *= 1.4), '-': () => (k /= 1.4) };
      if (m[e.key]) { e.preventDefault(); m[e.key](); clamp(); draw(); }
    });
  }
  return {
    setColor(c: ColorBy) { colorBy = c; draw(); }, setFilter(f?: (r: IndexRow) => boolean) { filter = f; draw(); },
    focus(la: number, lo: number, zoom = 12, slug?: string) { cx = lo; cy = la; k = zoom; hl = slug ?? hl; clamp(); draw(); },
    zoom(f: number) { zoomAt(f, W / 2, H / 2); }, reset() { k = kMin(); cx = 0; cy = 15; draw(); },
  };
}
