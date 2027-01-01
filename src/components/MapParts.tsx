import { memo } from 'react';
import { project } from '../lib/geo';
import type { View, usePanZoom } from '../lib/usePanZoom';
import FOND from '../data/fond.json';

export type Pt = { x: number; y: number };
/** px : en deçà, deux lieux partagent un même point. */
export const MERGE = 24;
/** Contour de la métropole, pour la vue d'ensemble. */
export const FRANCE: Pt[] = [[-4.8, 48.4], [2.5, 51.1], [8.2, 48.9], [3, 42.4], [-1.8, 43.3]].map(([a, b]) => { const [x, y] = project(a, b); return { x, y }; });

const Shapes = memo(() => (
  <>
    {FOND.voisins.map((d, i) => <path key={i} d={d} className="land-far" vectorEffect="non-scaling-stroke" />)}
    <path d={FOND.france} className="land" vectorEffect="non-scaling-stroke" />
  </>
));
export const Land = ({ v }: { v: View }) => <g transform={`translate(${v.x} ${v.y}) scale(${v.k})`} strokeLinejoin="round"><Shapes /></g>;

/** Cadre des points de la carte dans la partie libre de l'écran. */
export function frameOn(pz: ReturnType<typeof usePanZoom<HTMLDivElement, HTMLDivElement>>, pts: Pt[], inset: { l: number; r: number; t: number; b: number }, animate = true) {
  const c = pz.container.current;
  if (!c?.clientWidth || !pts.length) return;
  const xs = pts.map(p => p.x), ys = pts.map(p => p.y);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const w = Math.max(80, c.clientWidth - inset.l - inset.r), h = Math.max(80, c.clientHeight - inset.t - inset.b);
  // Une lignée restée dans le même coin est vue de plus près, pour séparer ses villages.
  const near = Math.hypot(x1 - x0, y1 - y0) < 60 && x1 > x0;
  const k = Math.min(w / Math.max(1, x1 - x0), h / Math.max(1, y1 - y0), near ? 5 : 1.5);
  const t = { k, x: inset.l + w / 2 - (x0 + x1) / 2 * k, y: inset.t + h / 2 - (y0 + y1) / 2 * k };
  if (animate) pz.animateTo(t, 750); else { pz.view.current = t; pz.apply(); }
}

/** Place chaque étiquette à droite, à gauche, dessous ou dessus de son point ; celle qui gênerait est omise. */
export function placeLabels<T extends { x: number; y: number; title: string; names: string }>(items: T[], dots: Pt[], lines: Pt[], width: number, left = 0) {
  type Box = { l: number; t: number; r: number; b: number };
  const taken: Box[] = [], G = 15;
  const hit = (a: Box, b: Box) => a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t;
  return items.flatMap(i => {
    const w = Math.ceil(Math.max(i.title.length * 7.1, i.names.length * 6)) + 4, h = i.names ? 31 : 17;
    const spots = [
      { lx: i.x + G, ly: i.y - h / 2, align: 'left' as const }, { lx: i.x - G - w, ly: i.y - h / 2, align: 'right' as const },
      { lx: i.x - w / 2, ly: i.y + G, align: 'center' as const }, { lx: i.x - w / 2, ly: i.y - G - h, align: 'center' as const },
      { lx: i.x + 8, ly: i.y + 9, align: 'left' as const }, { lx: i.x - 8 - w, ly: i.y + 9, align: 'right' as const },
      { lx: i.x + 8, ly: i.y - 9 - h, align: 'left' as const }, { lx: i.x - 8 - w, ly: i.y - 9 - h, align: 'right' as const },
    ];
    // D'abord une place à l'écart des arcs ; à défaut, une place seulement libre.
    for (const [n, s] of [...spots, ...spots].entries()) {
      const b = { l: s.lx, t: s.ly, r: s.lx + w, b: s.ly + h };
      if (b.l < left + 4 || b.r > width - 4) continue;
      if (n < spots.length && lines.some(p => p.x > b.l && p.x < b.r && p.y > b.t && p.y < b.b)) continue;
      if (taken.some(o => hit(b, o)) || dots.some(d => hit(b, { l: d.x - 8, t: d.y - 8, r: d.x + 8, b: d.y + 8 }))) continue;
      taken.push(b);
      return [{ ...i, ...s, w }];
    }
    return [];
  });
}
