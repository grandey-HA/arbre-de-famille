import type { Model, Person } from './model';
import type { Bounds } from './usePanZoom';

/** Ce que l'éventail lit du modèle. */
export type Pedigree = Pick<Model, 'byId' | 'families'>;

/** Éventail : la personne au centre, une génération d'ancêtres par anneau. Angles en radians, 0 vers le haut, sens horaire. */
export interface Sector { a0: number; a1: number; r0: number; r1: number }
export interface FanNode extends Sector {
  /** Stable d'un éventail à l'autre : c'est ce qui permet l'animation. */
  key: string;
  /** `null` : parent à retrouver. */
  id: number | null;
  child: number | null; parentKey: string | null; sex: Person['sex']; gen: number;
  uncertain: boolean;
  /** Ancêtres connus au-delà du dernier anneau affiché. */
  more: number;
}
export interface Fan { nodes: FanNode[]; /** Rayon du disque central. */ center: number; radius: number; /** Ancêtres connus, toutes générations. */ known: number; /** Générations connues au-dessus de la personne. */ max: number }

/** Rayon du disque central, puis épaisseur des anneaux : les deux ou trois premiers s'écrivent en travers,
 * les suivants le long du rayon, donc plus épais. */
const SIZES = {
  wide: { center: 74, ring: (gen: number) => (gen <= 2 ? 88 : 112) },
  compact: { center: 52, ring: (gen: number) => (gen <= 3 ? 60 : 92) },
};

/** Part minimale d'un parent connu dans la largeur de son enfant. */
const MIN_SHARE = 0.18;

interface Tree { id: number | null; child: number | null; sex: Person['sex']; gen: number; uncertain: boolean; parents: Tree[]; ancestors: Set<number>; height: number }

function climb(m: Pedigree, id: number, gen: number, child: number | null, uncertain: boolean, line: number[]): Tree {
  const f = m.families.find(f => !f.adoption && f.enfants.includes(id));
  const doubt = !!f?.hypothetical.includes(id);
  const parents: Tree[] = [];
  for (const [i, sex] of [[f?.parent1, 'M'], [f?.parent2, 'F']] as [number | null | undefined, Person['sex']][]) {
    parents.push(i && ![...line, id].includes(i) ? climb(m, i, gen + 1, id, doubt, [...line, id])
      : { id: null, child: id, sex, gen: gen + 1, uncertain: false, parents: [], ancestors: new Set(), height: 0 });
  }
  const known = parents.filter(p => p.id);
  return {
    id, child, sex: m.byId.get(id)!.sex, gen, uncertain, parents,
    ancestors: new Set(known.flatMap(p => [p.id!, ...p.ancestors])),
    height: known.length ? 1 + Math.max(...known.map(p => p.height)) : 0,
  };
}

/** Place les ancêtres : plus une branche est connue, plus elle est large. */
export function fanLayout(m: Pedigree, root: number, { depth, sweep, compact = false }: { depth: number; sweep: number; compact?: boolean }): Fan {
  const { center, ring } = compact ? SIZES.compact : SIZES.wide;
  const radiusAt = (gen: number) => { let r = center; for (let g = 1; g <= gen; g++) r += ring(g); return r; };
  const tree = climb(m, root, 0, null, false, []);
  const weight = (t: Tree): number => (t.id === null ? 0.5 : t.gen >= depth ? 1 : Math.max(1, t.parents.reduce((s, p) => s + weight(p), 0)));
  const nodes: FanNode[] = [], seen = new Map<number, number>();
  const put = (t: Tree, a0: number, a1: number, parentKey: string | null) => {
    let key = parentKey + (t.sex === 'M' ? 'p' : 'm');
    if (t.id !== null) {
      const n = (seen.get(t.id) ?? 0) + 1;
      seen.set(t.id, n);
      key = n > 1 ? `${t.id}#${n}` : String(t.id);
    }
    const last = t.gen >= depth;
    nodes.push({
      key, id: t.id, child: t.child, parentKey, sex: t.sex, gen: t.gen, uncertain: t.uncertain, more: last ? t.ancestors.size : 0,
      ...(t.gen ? { a0, a1, r0: radiusAt(t.gen - 1), r1: radiusAt(t.gen) } : { a0: -Math.PI, a1: Math.PI, r0: 0, r1: center }),
    });
    if (last || !t.parents.length) return;
    const [father, mother] = t.parents, share = weight(father) / (weight(father) + weight(mother));
    const split = Math.max(father.id ? MIN_SHARE : 0, Math.min(mother.id ? 1 - MIN_SHARE : 1, share));
    let a = a0;
    for (const p of t.parents) {
      const b = p === father ? a0 + (a1 - a0) * split : a1;
      put(p, a, b, key);
      a = b;
    }
  };
  put(tree, -sweep / 2, sweep / 2, null);
  return { nodes, center, radius: Math.max(...nodes.map(n => n.r1)), known: tree.ancestors.size, max: tree.height };
}

export interface Label { dir: 'arc' | 'radial'; lines: string[] }
/** Largeur moyenne d'une lettre : le prénom est écrit plus gros que le nom et les dates. */
const CHAR = [7.4, 6.4, 6.4], LINE = 15;
const cut = (t: string, max: number) => (t.length <= max ? t : t.slice(0, Math.max(1, max - 1)).trimEnd() + '…');

/** Ce qui tient dans un secteur : prénom, nom, dates, dans cet ordre. */
export function labelOf(s: Sector, [first, last, dates]: [string, string, string]): Label {
  const lines = [first, last, dates].filter(Boolean);
  const width = (s.a1 - s.a0) * (s.r0 + s.r1) / 2, thick = s.r1 - s.r0;
  if (width >= Math.max(...lines.map((l, i) => l.length * CHAR[i])) + 16) return { dir: 'arc', lines };
  const fits = Math.floor((width - 2) / LINE);
  return { dir: 'radial', lines: lines.slice(0, Math.max(0, fits)).map((l, i) => cut(l, Math.floor((thick - 12) / CHAR[i]))) };
}

const n = (v: number) => Math.round(v * 100) / 100;
export const pointAt = (a: number, r: number) => ({ x: n(r * Math.sin(a)), y: n(-r * Math.cos(a)) });

export function sectorPath({ a0, a1, r0, r1 }: Sector): string {
  if (a1 - a0 > Math.PI * 2 - 0.001 && r0 < 0.01) return `M0 ${n(-r1)}A${n(r1)} ${n(r1)} 0 1 1 0 ${n(r1)}A${n(r1)} ${n(r1)} 0 1 1 0 ${n(-r1)}Z`;
  const end = Math.min(a1, a0 + Math.PI * 2 - 0.0005), big = end - a0 > Math.PI ? 1 : 0;
  const [p, q, s, t] = [pointAt(a0, r1), pointAt(end, r1), pointAt(end, r0), pointAt(a0, r0)];
  return `M${p.x} ${p.y}A${n(r1)} ${n(r1)} 0 ${big} 1 ${q.x} ${q.y}L${s.x} ${s.y}A${n(r0)} ${n(r0)} 0 ${big} 0 ${t.x} ${t.y}Z`;
}

export const blend = (a: Sector, b: Sector, t: number): Sector => ({
  a0: a.a0 + (b.a0 - a.a0) * t, a1: a.a1 + (b.a1 - a.a1) * t, r0: a.r0 + (b.r0 - a.r0) * t, r1: a.r1 + (b.r1 - a.r1) * t,
});

/** Rectangle qui contient vraiment les cases (un éventail est souvent plus fourni d'un côté). */
export function fanBounds(sectors: Sector[]): Bounds {
  const b = { left: 0, top: 0, right: 0, bottom: 0 };
  for (const { a0, a1, r1 } of sectors) {
    const angles = [a0, a1];
    for (let q = Math.ceil(a0 / (Math.PI / 2)); q * Math.PI / 2 <= a1; q++) angles.push(q * Math.PI / 2);
    for (const p of angles.map(a => pointAt(a, r1))) {
      b.left = Math.min(b.left, p.x); b.right = Math.max(b.right, p.x);
      b.top = Math.min(b.top, p.y); b.bottom = Math.max(b.bottom, p.y);
    }
  }
  return b;
}
