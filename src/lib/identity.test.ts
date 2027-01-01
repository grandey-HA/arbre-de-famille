import { describe, expect, it } from 'vitest';
import { EXEMPLE } from './essai';
import { households, keeper, readMe, saveMe } from './identity';

const store = (init: Record<string, string> = {}) => {
  const d = new Map(Object.entries(init));
  return { getItem: (k: string) => d.get(k) ?? null, setItem: (k: string, v: string) => { d.set(k, v); } };
};

describe('mémoire de la personne choisie', () => {
  it('ne sait rien à la première visite', () => expect(readMe(store())).toBeUndefined());
  it('retrouve la personne choisie', () => { const s = store(); saveMe(4, s); expect(readMe(s)).toBe(4); });
  it('retient « je regarde seulement »', () => { const s = store(); saveMe(null, s); expect(readMe(s)).toBeNull(); });
  it('redemande si la valeur est abîmée', () => expect(readMe(store({ 'arbre:moi': 'abc' }))).toBeUndefined());
  it('continue si le navigateur refuse le stockage', () => {
    const no = { getItem: () => { throw Error('refus'); }, setItem: () => { throw Error('refus'); } };
    expect(readMe(no)).toBeUndefined();
    expect(() => saveMe(4, no)).not.toThrow();
  });
});

describe('foyers proposés', () => {
  const hs = households(EXEMPLE), ids = hs.flatMap(h => h.people.map(p => p.id));
  it('propose chaque proche en vie une seule fois', () => {
    expect(new Set(ids).size).toBe(ids.length);
    for (const i of [1, 2, 3, 4, 5, 6, 7, 8, 9, 12, 14, 17, 26, 27, 28]) expect(ids, String(i)).toContain(i);
  });
  it('ne propose ni les défunts ni les générations anciennes', () => { for (const i of [10, 11, 15, 16, 18, 29]) expect(ids).not.toContain(i); });
  it('nomme la personne qui tient l’arbre', () => expect(keeper(EXEMPLE)).toBe('Camille'));
});
