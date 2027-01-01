import { describe, expect, it } from 'vitest';
import { EXEMPLE } from './essai';
import { type Family, type Person } from './model';
import { figures, pathBetween, settle, skyOf, type SkyModel } from './constellation';

const person = (id: number, last = 'A') => ({ id, last, short: 'P' + id }) as Person;
const family = (id: number, parent1: number | null, parent2: number | null, enfants: number[], more: Partial<Family> = {}) =>
  ({ id, parent1, parent2, enfants, adoption: false, hypothetical: [], unsure: false, ...more }) as unknown as Family;
const model = (people: Person[], families: Family[], links: [number, number][] = []): SkyModel =>
  ({ people, families, relations: id => links.flatMap(([a, b]) => (a === id ? [b] : b === id ? [a] : [])).map(i => ({ id: i, label: '', kind: 'link' as const, uncertain: false })) });

// 1+2 → 3, 4 ; 4+5 → 6 ; 3 adopte 6 ; 9 est seul, 8 n'est cité que par 1
const m = model([1, 2, 3, 4, 5, 6, 8, 9].map(i => person(i, i === 2 || i === 5 ? 'B' : 'A')), [
  family(10, 1, 2, [3, 4]), family(11, 4, 5, [6]), family(12, 3, null, [6], { adoption: true }),
], [[1, 8], [3, 4]]);

describe('constellation', () => {
  const s = skyOf(m, 1);
  const at = (id: number) => s.index.get(id)!;

  it('place une étoile par personne et un nœud par famille', () => {
    expect(s.ids).toEqual([1, 2, 3, 4, 5, 6, 8, 9]);
    expect(s.hubs).toEqual([10, 11, 12]);
    expect(s.links.filter(l => l.kind === 'enfant')).toHaveLength(3);
    expect(s.links.filter(l => l.kind === 'adoption').map(l => l.a)).toEqual([at(3), at(6)]);
  });
  it('ne tire un fil d’acte que vers ceux qui n’ont pas de famille', () => {
    expect(s.links.filter(l => l.kind === 'acte')).toEqual([{ a: at(8), b: at(1), kind: 'acte' }]);
  });
  it('trouve le fil entre deux personnes, par la naissance avant l’adoption', () => {
    const ids = (a: number, b: number) => pathBetween(s, a, b).filter(i => i < s.ids.length).map(i => s.ids[i]);
    expect(ids(1, 6)).toEqual([1, 4, 6]);
    expect(ids(3, 6)).toEqual([3, 4, 6]);
    expect(ids(2, 2)).toEqual([2]);
    expect(ids(1, 9)).toEqual([]);
  });
  it('nomme les figures d’après un nom porté de proche en proche', () => {
    expect(figures(m, s, 4).map(f => [f.name, f.members.map(i => s.ids[i])])).toEqual([['A', [1, 3, 4, 6]]]);
    expect(figures(m, s, 5)).toEqual([]);
  });
  it('donne toujours le même ciel, sans étoiles confondues', () => {
    const a = settle(skyOf(m, 1)), b = settle(skyOf(m, 1));
    expect([...a.x]).toEqual([...b.x]);
    expect(closest(a)).toBeGreaterThan(20);
  });
});

const closest = (s: ReturnType<typeof skyOf>) => {
  let d = Infinity;
  for (let i = 0; i < s.ids.length; i++) for (let j = 0; j < i; j++) d = Math.min(d, Math.hypot(s.x[i] - s.x[j], s.y[i] - s.y[j]));
  return d;
};

describe('constellation de la famille d’exemple', () => {
  const s = settle(skyOf(EXEMPLE, 1));
  it('relie tout le monde et sépare les étoiles', () => {
    expect(s.ids).toHaveLength(EXEMPLE.people.length);
    expect(closest(s)).toBeGreaterThan(12);
    for (const p of EXEMPLE.people) if (p.id !== 1) expect(pathBetween(s, 1, p.id).length, p.full).toBeGreaterThan(0);
  });
  it('dessine les grandes figures', () => expect(figures(EXEMPLE, s).map(f => f.name)).toContain('Tilleul'));
});
