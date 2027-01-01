import { describe, expect, it } from 'vitest';
import { EXEMPLE } from './essai';
import { layout, type Spot } from './layout';
import { CARD_W, conflicts, geometry, px } from './treeGeometry';

const fam = (parent1: number | null, parent2: number | null, enfants: number[], adoption = false) => ({ parent1, parent2, enfants, adoption });
const row = (l: Map<number, Spot>, ids: number[]) => ids.map(i => l.get(i)?.row);
const order = (l: Map<number, Spot>, ids: number[]) => [...ids].sort((a, b) => l.get(a)!.x - l.get(b)!.x);
/** Petit tirage reproductible, pour fabriquer des familles de toutes formes. */
const dice = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

describe('mise en page automatique', () => {
  it('range une génération par rang, la plus jeune au rang 0', () => {
    const l = layout([fam(2, 3, [1]), fam(4, 5, [2]), fam(1, 6, [7])]);
    expect(row(l, [7, 1, 6, 2, 3, 4, 5])).toEqual([0, -1, -1, -2, -2, -3, -3]);
    expect(l.get(1)!.x).toBe(0);
  });
  it('met le côté du père à gauche et celui de la mère à droite', () => {
    const l = layout([fam(2, 3, [1]), fam(4, 5, [2]), fam(6, 7, [3])]);
    expect(order(l, [4, 5, 6, 7])).toEqual([4, 5, 6, 7]);
  });
  it('garde l’ordre de la fratrie et l’époux à côté de son épouse', () => {
    const l = layout([fam(8, 9, [1, 2, 3]), fam(2, 4, [])]);
    expect(order(l, [1, 2, 4, 3])).toEqual([1, 2, 4, 3]);
    expect(l.get(4)!.x - l.get(2)!.x).toBe(200);
  });
  it('met une personne remariée entre ses deux conjoints', () => {
    const l = layout([fam(1, 2, [4]), fam(1, 3, [5])]);
    expect([2, 3].map(i => Math.abs(l.get(i)!.x - l.get(1)!.x))).toEqual([200, 200]);
  });
  it('place un enfant sous tous ses parents, même quand des cousins de générations différentes se marient', () => {
    const families = [fam(2, 3, [1]), fam(4, 5, [2, 6]), fam(6, 7, [8]), fam(8, 9, [3])], l = layout(families);
    for (const f of families) for (const k of f.enfants) expect(l.get(k)!.row).toBeGreaterThan(Math.max(l.get(f.parent1!)!.row, l.get(f.parent2!)!.row));
  });
  it('laisse de côté qui n’est relié à la personne n° 1 par aucune famille', () => {
    const l = layout([fam(2, 3, [1]), fam(20, 21, [22])]);
    expect([...l.keys()].sort()).toEqual([1, 2, 3]);
  });
  it('accepte un arbre réduit à une personne, et des données qui se mordent la queue', () => {
    expect(layout([]).get(1)).toEqual({ x: 0, row: 0 });
    expect(layout([fam(1, null, [2]), fam(2, null, [1])]).size).toBe(2);
  });
  it('ne fait chevaucher aucune carte, quelle que soit la famille', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const roll = dice(seed * 7919), families: ReturnType<typeof fam>[] = [];
      let next = 2, line = [1];
      for (let g = 0; g < 5; g++) line = line.flatMap(k => {
        if (roll() < 0.2) return [];
        const a = next++, b = next++, kids = [k, ...Array.from({ length: Math.floor(roll() * 4) }, () => next++)];
        families.push(fam(a, b, kids));
        if (roll() < 0.3) families.push(fam(a, next++, [next++]));
        for (const s of kids.slice(1)) if (roll() < 0.4) families.push(fam(s, next++, [next++, next++]));
        return [a, b];
      });
      const spots = [...layout(families).values()];
      for (const a of spots) for (const b of spots) if (a !== b && a.row === b.row) expect(Math.abs(a.x - b.x), `tirage ${seed}`).toBeGreaterThanOrEqual(199);
    }
  });
});

describe('arbre d’exemple', () => {
  it('place tous ceux qu’une famille relie, sans croiser deux familles étrangères', () => {
    expect(EXEMPLE.people.filter(p => !p.pos).map(p => p.id)).toEqual([34]); // le témoin
    // Deux unions d'une même personne partent de la même carte : leurs traits se touchent forcément.
    const members = (id: string) => { const f = EXEMPLE.families.find(x => x.id === +id)!; return [f.parent1, f.parent2, ...f.enfants].filter(Boolean); };
    const foreign = [...conflicts(EXEMPLE, geometry(EXEMPLE))].filter(k => { const [a, b] = k.split('-'); return k.startsWith('carte') || !members(a).some(i => members(b).includes(i)); });
    expect(foreign).toEqual([]);
  });
  it('laisse un espace entre deux cartes voisines', () => {
    const placed = EXEMPLE.people.filter(p => p.pos);
    for (const p of placed) for (const q of placed) if (p.id < q.id && p.pos!.row === q.pos!.row)
      expect(Math.abs(px(p.pos!.x) - px(q.pos!.x)), `${p.id} et ${q.id}`).toBeGreaterThanOrEqual(CARD_W + 20);
  });
});

describe('traits', () => {
  it('descendent droit vers un enfant unique', () => {
    const x = (i: number) => EXEMPLE.byId.get(i)!.pos!.x;
    expect(Math.abs(x(14) - (x(12) + x(13)) / 2)).toBeLessThanOrEqual(1);
    expect(Math.abs(x(9) - (x(7) + x(8)) / 2)).toBeLessThanOrEqual(1);
  });
  it('montrent une adoption par un seul parent en pointillés, à côté du trait de naissance', () => {
    const wires = geometry(EXEMPLE).wires.filter(w => w.ids.includes(17) && w.ids.includes(35));
    expect(wires.length).toBeGreaterThan(0);
    for (const w of wires) expect(w.style).toBe('adoption');
  });
});
