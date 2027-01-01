import { describe, expect, it } from 'vitest';
import { conflicts, geometry, px, type Tree } from './treeGeometry';

// La barre d'une famille dont les parents sont à droite doit passer le trait d'une autre : on ne doit pas y lire une liaison.
describe('croisement de deux familles', () => {
  const people = [[1, 600, 0], [2, 800, 0], [3, 200, 0], [4, 400, 0], [5, 0, 1], [6, 100, 1]].map(([id, x, row]) => ({ id, full: 'P' + id, pos: { x, row } }));
  const family = (id: number, parent1: number, parent2: number, enfants: number[]) => ({ id, parent1, parent2, enfants, hypothetical: [], adoption: false, unsure: false });
  const tree = { people, byId: new Map(people.map(p => [p.id, p])), families: [family(1, 1, 2, [5]), family(2, 3, 4, [6])] } as unknown as Tree;
  const geo = geometry(tree);
  const d = (fam: number) => geo.wires.filter(w => w.fam === fam).map(w => w.d).join(' ');

  it('fait passer la barre par-dessus le trait, par un petit pont', () => {
    expect(d(1)).toContain(`H${px(100) + 7}A7,7 0 0 0 ${px(100) - 7},`);
    expect(d(1).match(/A/g)).toHaveLength(1);
    expect(d(2)).not.toContain('A');
  });

  it('compte toujours le croisement, pour que le placement des fiches l’évite', () => {
    expect([...conflicts(tree, geo)]).toEqual(['1-2']);
  });
});
