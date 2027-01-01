import type { Model } from './model';
import { yearLabel } from './dates';

/** Ce que les tracés lisent du modèle. */
export type Tree = Pick<Model, 'people' | 'byId' | 'families'>;

export const CARD_W = 184;
export const CARD_H = 84;
export const UNIT = 1.1; // 200 unités de mise en page = 220 px
export const ROW_H = 210;

export const px = (x: number) => x * UNIT;
export const py = (row: number) => row * ROW_H;

export type LineStyle = 'filiation' | 'adoption' | 'hypothese' | 'union';
export interface Wire { d: string; style: LineStyle; ids: number[]; fam: number }
export interface Ring { x: number; y: number; year: string; ids: [number, number]; title: string; side: boolean; libre: boolean }

/** Hauteur, au-dessus d'une carte, de la pastille d'une branche réduite (et de la barre de sa fratrie). */
export const FOLD_GAP = 24;

/** Tracés de l'arbre, hors fiches masquées par une branche réduite. */
export function geometry(m: Tree, hidden: ReadonlySet<number> = new Set()) {
  const pos = (id: number) => {
    const p = hidden.has(id) ? null : m.byId.get(id)?.pos;
    return p ? { x: px(p.x), y: py(p.row), row: p.row } : null;
  };
  const wires: Wire[] = [];
  const rings: Ring[] = [];
  const H = CARD_H / 2;

  interface Drop { fam: number; dropX: number; uy: number; startY: number; kids: { id: number; x: number; y: number; style: LineStyle }[]; span: [number, number]; row: number; style: LineStyle; ids: number[] }
  const drops: Drop[] = [];

  for (const f of m.families) {
    const a = f.parent1 ? pos(f.parent1) : null, b = f.parent2 ? pos(f.parent2) : null;
    const kids = f.enfants.map(k => ({ id: k, p: pos(k) })).filter(k => k.p) as { id: number; p: { x: number; y: number } }[];
    if (!a && !b) {
      // Parents masqués : une barre garde la fratrie reliée.
      if (kids.length > 1 && !f.adoption) {
        const xs = kids.map(k => k.p.x), top = Math.min(...kids.map(k => k.p.y)) - H - FOLD_GAP;
        const ids = kids.map(k => k.id);
        wires.push({ d: `M${Math.min(...xs)},${top}H${Math.max(...xs)}`, style: 'filiation', ids, fam: f.id });
        for (const k of kids) wires.push({ d: `M${k.p.x},${top}V${k.p.y - H}`, style: 'filiation', ids, fam: f.id });
      }
      continue;
    }
    const names = [f.parent1, f.parent2].filter(Boolean).map(i => m.byId.get(i!)!.full).join(' et ');
    const y0 = yearLabel(f.mariage?.date_gedcom);

    if (a && b) {
      const union: LineStyle = f.unsure ? 'hypothese' : 'union';
      const title = (f.unsure ? 'Union à confirmer : ' : f.mariage ? 'Mariage de ' : f.union_libre ? 'Couple non marié : ' : 'Union de ') + names;
      const adjacent = Math.abs(a.x - b.x) <= px(200) + 1 && a.y === b.y;
      if (!kids.length && adjacent) {
        // Union sans enfant : liaison latérale entre les deux cartes.
        const [l, r] = a.x < b.x ? [a, b] : [b, a];
        wires.push({ d: `M${l.x + CARD_W / 2},${l.y}H${r.x - CARD_W / 2}`, style: union, ids: [f.parent1!, f.parent2!], fam: f.id });
        rings.push({ x: (l.x + r.x) / 2, y: l.y, year: y0, ids: [f.parent1!, f.parent2!], title, libre: !!f.union_libre, side: true });
        continue;
      }
      const uy = a.y + H + 24;
      wires.push({ d: `M${a.x},${a.y + H}V${uy}H${b.x}V${b.y + H}`, style: union, ids: [f.parent1!, f.parent2!], fam: f.id });
      const mx = (a.x + b.x) / 2;
      rings.push({ x: mx, y: uy, year: y0, ids: [f.parent1!, f.parent2!], title, libre: !!f.union_libre, side: false });
      if (kids.length) {
        const style: LineStyle = f.adoption ? 'adoption' : 'filiation';
        const ks = kids.map(k => ({ id: k.id, x: k.p.x + (f.adoption ? 44 : 0), y: k.p.y, style: f.hypothetical.includes(k.id) ? 'hypothese' as const : style }));
        const xs = [mx, ...ks.map(k => k.x)];
        drops.push({ fam: f.id, dropX: mx, uy: uy + 9, startY: uy + 9, kids: ks, span: [Math.min(...xs), Math.max(...xs)], row: a.row, style, ids: [f.parent1!, f.parent2!] });
      }
    } else {
      // Parent unique : la ligne part en décalé pour ne pas suggérer l'autre union.
      const par = (a ?? b)!, pid = (f.parent1 ?? f.parent2)!;
      for (const k of kids) {
        // Une adoption arrive à côté du trait de la naissance, jamais dessus.
        const x = k.p.x + (f.adoption ? 44 : 0), straight = Math.abs(x - par.x) < 1;
        const sx = straight ? par.x : par.x + (x > par.x ? 1 : -1) * 54;
        const style: LineStyle = f.adoption ? 'adoption' : f.hypothetical.includes(k.id) ? 'hypothese' : 'filiation';
        drops.push({ fam: f.id, dropX: sx, uy: par.y + H, startY: par.y + H, kids: [{ id: k.id, x, y: k.p.y, style }], span: [Math.min(sx, x), Math.max(sx, x)], row: par.row, style, ids: [pid] });
      }
    }
  }

  // Étagement des barres horizontales d'une même bande : une famille dont la descente
  // ou un enfant traverse la barre d'une autre impose l'ordre des deux barres.
  const byRow = new Map<number, Drop[]>();
  for (const d of drops) byRow.set(d.row, [...(byRow.get(d.row) ?? []), d]);
  for (const list of byRow.values()) {
    const within = (x: number, [l, r]: [number, number]) => l < x && x < r;
    const above = (d: Drop) => list.filter(o => o !== d && (within(o.dropX, d.span) || d.kids.some(k => within(k.x, o.span))));
    const order: Drop[] = [], seen = new Set<Drop>();
    const visit = (d: Drop) => { if (seen.has(d)) return; seen.add(d); above(d).forEach(visit); order.push(d); };
    list.forEach(visit);
    const placed: { drop: Drop; span: [number, number]; level: number }[] = [];
    for (const d of order) {
      const over = above(d);
      let level = Math.max(0, ...placed.filter(p => over.includes(p.drop)).map(p => p.level + 1));
      while (placed.some(p => p.level === level && p.span[0] < d.span[1] + 8 && d.span[0] < p.span[1] + 8)) level++;
      placed.push({ drop: d, span: d.span, level });
    }
    // Au-delà de trois étages, on les resserre : aucune barre ne descend sur les cartes du rang suivant.
    const step = Math.min(22, (ROW_H - CARD_H - 72) / Math.max(1, ...placed.map(p => p.level)));
    for (const { drop: d, level } of placed) {
      const busY = py(d.row) + H + 58 + level * step;
      const straight = d.kids.length === 1 && Math.abs(d.kids[0].x - d.dropX) < 1;
      if (straight) {
        const k = d.kids[0];
        wires.push({ d: `M${d.dropX},${d.startY}V${k.y - H}`, style: k.style, ids: [...d.ids, k.id], fam: d.fam });
        continue;
      }
      wires.push({ d: `M${d.dropX},${d.startY}V${busY}`, style: d.style, ids: [...d.ids, ...d.kids.map(k => k.id)], fam: d.fam });
      for (const k of d.kids) {
        wires.push({ d: `M${d.dropX},${busY}H${k.x}V${k.y - H}`, style: k.style, ids: [...d.ids, k.id], fam: d.fam });
      }
    }
  }

  bridge(wires);

  const placed = m.people.filter(p => p.pos && !hidden.has(p.id));
  const xs = placed.map(p => px(p.pos!.x)), ys = placed.map(p => py(p.pos!.row));
  const bounds = { left: Math.min(...xs) - CARD_W / 2 - 20, right: Math.max(...xs) + CARD_W / 2 + 20, top: Math.min(...ys) - H - 20, bottom: Math.max(...ys) + H + 20 };
  const rows = [...new Set(placed.map(p => p.pos!.row))].sort((a, b) => a - b);
  return { wires, rings, bounds, rows };
}

export function boundsOf(m: Pick<Tree, 'byId'>, ids: Iterable<number>) {
  const ps = [...ids].map(i => m.byId.get(i)?.pos).filter(Boolean) as { x: number; row: number }[];
  if (!ps.length) return null;
  const xs = ps.map(p => px(p.x)), ys = ps.map(p => py(p.row));
  return { left: Math.min(...xs) - CARD_W / 2 - 16, right: Math.max(...xs) + CARD_W / 2 + 16, top: Math.min(...ys) - CARD_H / 2 - 16, bottom: Math.max(...ys) + CARD_H / 2 + 16 };
}

interface Seg { fam: number; x1: number; x2: number; y1: number; y2: number }
/** Segments horizontaux et verticaux d'un tracé « M x,y V y H x … ». */
function segments(d: string, fam: number): Seg[] {
  const out: Seg[] = [];
  let x = 0, y = 0;
  for (const [, c, a, b] of d.matchAll(/([MVH])(-?[\d.]+)(?:,(-?[\d.]+))?/g)) {
    const [nx, ny] = c === 'M' ? [+a, +b] : c === 'H' ? [+a, y] : [x, +a];
    if (c !== 'M') out.push({ fam, x1: Math.min(x, nx), x2: Math.max(x, nx), y1: Math.min(y, ny), y2: Math.max(y, ny) });
    [x, y] = [nx, ny];
  }
  return out;
}

export const HOP = 7;

/** Au croisement de deux familles, la barre passe par-dessus le trait par un petit pont : sinon on y lit une liaison. */
function bridge(wires: Wire[]) {
  const posts = wires.flatMap(w => segments(w.d, w.fam).filter(s => s.x1 === s.x2));
  for (const w of wires) {
    let x = 0, y = 0;
    w.d = w.d.replace(/([MVH])(-?[\d.]+)(?:,(-?[\d.]+))?/g, (cmd, c, a, b) => {
      const from = x;
      if (c === 'M') { x = +a; y = +b; return cmd; }
      if (c === 'V') { y = +a; return cmd; }
      x = +a;
      const dir = Math.sign(x - from), lo = Math.min(from, x) + HOP, hi = Math.max(from, x) - HOP;
      const over = posts.filter(s => s.fam !== w.fam && s.x1 > lo && s.x1 < hi && s.y1 < y - 1 && s.y2 > y + 1).map(s => s.x1);
      // Deux traits trop proches se franchissent d'un seul pont.
      const spans: [number, number][] = [];
      for (const at of over.sort((p, q) => (p - q) * dir)) {
        const last = spans.at(-1);
        if (last && Math.abs(at - last[1]) <= 2 * HOP) last[1] = at;
        else spans.push([at, at]);
      }
      return spans.map(([p, q]) => `H${p - dir * HOP}A${Math.abs(q - p) / 2 + HOP},${HOP} 0 0 ${dir > 0 ? 1 : 0} ${q + dir * HOP},${y}`).join('') + cmd;
    });
  }
}

/** Traits de deux familles qui se touchent (« 7-77 ») et traits qui passent sur une carte (« carte 13-7 »). */
export function conflicts(m: Pick<Tree, 'people'>, geo: { wires: Wire[] }): Set<string> {
  const segs = geo.wires.flatMap(w => segments(w.d, w.fam)).sort((a, b) => a.y1 - b.y1), hits = new Set<string>();
  segs.forEach((a, i) => {
    for (let j = i + 1; j < segs.length && segs[j].y1 <= a.y2; j++) {
      const b = segs[j];
      if (a.fam !== b.fam && a.x1 <= b.x2 && b.x1 <= a.x2) hits.add(a.fam < b.fam ? `${a.fam}-${b.fam}` : `${b.fam}-${a.fam}`);
    }
  });
  for (const p of m.people) if (p.pos) {
    const x = px(p.pos.x), y = py(p.pos.row), w = CARD_W / 2 - 1, h = CARD_H / 2 - 1;
    for (const s of segs) {
      if (s.y1 >= y + h) break;
      if (s.x2 > x - w && s.x1 < x + w && s.y2 > y - h) hits.add(`carte ${p.id}-${s.fam}`);
    }
  }
  return hits;
}
