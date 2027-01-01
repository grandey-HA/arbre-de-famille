import { describe, expect, it } from 'vitest';
import { EXEMPLE, EXEMPLE_BRUT } from './essai';
import { genLabel, parentsOf } from './tree';

const branch = (id: number) => EXEMPLE.byId.get(id)!.branch;

describe('branches', () => {
  it('range chacun du côté du père, de la mère ou du conjoint', () => {
    for (const i of [5, 10, 12, 13, 14, 18, 29, 31, 32, 20]) expect(branch(i), String(i)).toBe('pat');
    for (const i of [6, 15, 16, 17, 22, 25, 33, 35]) expect(branch(i), String(i)).toBe('mat');
    for (const i of [26, 27, 28]) expect(branch(i), String(i)).toBe('conj');
  });
  it('garde ensemble la personne, son foyer et sa fratrie', () => { for (const i of [1, 2, 3, 4, 7, 8, 9]) expect(branch(i), String(i)).toBe('core'); });
  it('met à part qui n’a pas de famille connue', () => expect(branch(34)).toBe('other'));
});

describe('repères', () => {
  it('distingue père et mère, et préfère la naissance à l’adoption', () => {
    expect(parentsOf(EXEMPLE_BRUT.personnes, EXEMPLE_BRUT.familles, 3)).toEqual({ father: 2, mother: 1 }); // la mère est citée en second
    expect(parentsOf(EXEMPLE_BRUT.personnes, EXEMPLE_BRUT.familles, 17)).toEqual({ father: 15, mother: 16 });
    expect(parentsOf(EXEMPLE_BRUT.personnes, EXEMPLE_BRUT.familles, 29)).toEqual({ father: null, mother: null });
  });
  it('numérote les générations en chiffres romains', () => expect([0, -1, -3, -8, -13].map(genLabel)).toEqual(['I', 'II', 'IV', 'IX', 'XIV']));
});
