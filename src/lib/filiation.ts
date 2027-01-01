import type { Model } from './model';
import { spotOf, type Spot } from './places';

export interface Kin { id: number; label: string; spot: Spot | null }
/** Lien entre deux lieux de naissance. `gap` : une génération sans lieu connu est sautée, ou le lien reste à confirmer. */
export interface Link { from: string; to: string; person: number; gen: number; gap: boolean }
export interface Filiation { children: Kin[]; ancestors: Kin[][]; childLinks: Link[]; links: Link[][] }

/** Enfants et ascendants d'une personne, génération par génération, avec les liens à tracer entre lieux de naissance. */
export function filiation(model: Model, id: number): Filiation {
  const kin = (i: number, label: string): Kin => ({ id: i, label, spot: spotOf(model.byId.get(i)?.birth?.lieu) });
  const me = kin(id, '');
  const rels = model.relations(id);

  const children = rels.filter(r => r.kind === 'child');
  const childLinks = children.flatMap(r => {
    const k = kin(r.id, r.label);
    return me.spot && k.spot ? [{ from: me.spot.name, to: k.spot.name, person: r.id, gen: -1, gap: r.uncertain }] : [];
  });

  const ancestors: Kin[][] = [], links: Link[][] = [];
  const seen = new Set([id]);
  // `anchor` : dernier descendant dont le lieu de naissance est connu, d'où repart le trait.
  let level = [{ id, anchor: me.spot, gap: false }];
  while (level.length) {
    const people: Kin[] = [], lines: Link[] = [], next: typeof level = [];
    for (const c of level) {
      for (const r of model.relations(c.id)) {
        if (r.kind !== 'parent' || seen.has(r.id)) continue;
        seen.add(r.id);
        const k = kin(r.id, r.label), gap = c.gap || r.uncertain;
        people.push(k);
        if (k.spot && c.anchor) lines.push({ from: k.spot.name, to: c.anchor.name, person: r.id, gen: ancestors.length + 1, gap });
        next.push(k.spot ? { id: r.id, anchor: k.spot, gap: false } : { id: r.id, anchor: c.anchor, gap: true });
      }
    }
    if (people.length) { ancestors.push(people); links.push(lines); }
    level = next;
  }
  return { children: children.map(r => kin(r.id, r.label)), ancestors, childLinks, links };
}

const ORDINAL = ['', 'Parents', 'Grands-parents', 'Arrière-grands-parents'];
export const levelLabel = (n: number) => ORDINAL[n] ?? `${n}ᵉ génération`;

/** Arc léger entre deux points, toujours bombé vers le haut. */
export function arcPath(x1: number, y1: number, x2: number, y2: number) {
  const dx = x2 - x1, dy = y2 - y1;
  let nx = -dy, ny = dx;
  if (ny > 0 || (ny === 0 && nx > 0)) { nx = -nx; ny = -ny; }
  const b = 0.24;
  const r = (v: number) => Math.round(v * 10) / 10;
  return `M${r(x1)} ${r(y1)}Q${r((x1 + x2) / 2 + nx * b)} ${r((y1 + y2) / 2 + ny * b)} ${r(x2)} ${r(y2)}`;
}

/** Point d'un arc, de 0 (départ) à 1 (arrivée). */
export function arcAt(d: string, t: number) {
  const [x1, y1, cx, cy, x2, y2] = d.match(/-?[\d.]+/g)!.map(Number), u = 1 - t;
  return { x: u * u * x1 + 2 * u * t * cx + t * t * x2, y: u * u * y1 + 2 * u * t * cy + t * t * y2 };
}

/** Quelques points le long d'un arc, pour que les étiquettes l'évitent. */
export const arcPoints = (d: string, n = 14) => Array.from({ length: n + 1 }, (_, i) => arcAt(d, i / n));

export interface Cluster { x: number; y: number; spots: Spot[] }
/** Regroupe les lieux trop proches à l'écran (rayon en unités de carte) ; les premiers de la liste servent de centre. */
export function clusterSpots(spots: Spot[], radius: number): Cluster[] {
  const out: Cluster[] = [];
  for (const s of spots) {
    const c = out.find(c => Math.hypot(c.x - s.x, c.y - s.y) < radius);
    if (c) c.spots.push(s); else out.push({ x: s.x, y: s.y, spots: [s] });
  }
  return out;
}
