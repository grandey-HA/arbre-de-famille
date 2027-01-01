import { describe, expect, it } from 'vitest';
import { arcPath, clusterSpots, filiation } from './filiation';
import type { Model } from './model';
import { spotOf } from './places';

describe('lieux', () => {
  it('oriente la carte : nord en haut, est à droite', () => {
    const [n, s, e] = ['Brest', 'Angers', 'Turin'].map(l => spotOf(l)!);
    expect(n.y).toBeLessThan(s.y);
    expect(e.x).toBeGreaterThan(s.x);
  });
  it('bombe les arcs vers le haut dans les deux sens', () => {
    for (const d of [arcPath(0, 0, 100, 0), arcPath(100, 0, 0, 0)]) expect(+d.match(/Q\S+ (\S+)/)![1]).toBeLessThan(0);
  });
  it('regroupe les lieux trop proches', () => {
    const s = ['Douarnenez', 'Crozon', 'Turin'].map(l => spotOf(l)!);
    expect(clusterSpots(s, 30)).toHaveLength(2);
    expect(clusterSpots(s, 2)).toHaveLength(3);
  });
});

describe('générations sans lieu', () => {
  it('relie en pointillé par-dessus une personne au lieu inconnu', () => {
    const lieu: Record<number, string> = { 1: 'Rennes', 2: '', 3: 'Brest' };
    const stub = {
      byId: new Map([1, 2, 3].map(id => [id, { id, birth: { lieu: lieu[id] } }])),
      relations: (id: number) => (id < 3 ? [{ id: id + 1, label: 'Père', kind: 'parent', uncertain: false }] : []),
    } as unknown as Model;
    expect(filiation(stub, 1).links).toEqual([[], [{ from: 'Brest', to: 'Rennes', person: 3, gen: 2, gap: true }]]);
  });
});
