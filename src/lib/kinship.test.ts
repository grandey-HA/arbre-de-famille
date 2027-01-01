import { describe, expect, it } from 'vitest';
import { EXEMPLE as m } from './essai';
import { branchLabels, kinship, roleFor } from './kinship';

const kin = (me: number, other: number) => kinship(m, me, other)?.text;
const role = (me: number | null, id: number) => roleFor(m, me, m.byId.get(id)!);

describe('liens selon la personne choisie', () => {
  it('se reconnaît soi-même', () => expect(kinship(m, 5, 5)).toEqual({ text: 'Vous', path: [5] }));
  it('nomme ascendants et descendants', () => {
    expect(kin(1, 6)).toBe('Votre mère');
    expect(kin(1, 10)).toBe('Votre grand-père');
    expect(kin(3, 10)).toBe('Votre arrière-grand-père');
    expect(kin(3, 29)).toBe('Votre arrière-arrière-arrière-grand-père');
    expect(kin(5, 1)).toBe('Votre fille');
    expect(kin(10, 4)).toBe('Votre arrière-petit-fils');
  });
  it('nomme oncles, neveux et cousins', () => {
    expect(kin(1, 7)).toBe('Votre frère');
    expect(kin(1, 12)).toBe('Votre tante');
    expect(kin(1, 14)).toBe('Votre cousine germaine');
    expect(kin(7, 3)).toBe('Votre nièce');
    expect(kin(3, 9)).toBe('Votre cousin germain');
  });
  it('nomme conjoints et belle-famille', () => {
    expect(kin(1, 2)).toBe('Votre époux');
    expect(kin(7, 8)).toBe('Votre compagne');
    expect(kin(12, 13)).toBe('Votre ex-époux');
    expect(kin(2, 5)).toBe('Votre beau-père');
  });
  it('distingue l’adoption et les filiations à confirmer', () => {
    expect(kin(17, 35)).toBe('Votre père adoptif');
    expect(kin(17, 15)).toBe('Votre père');
    expect(kin(22, 33)).toBe('Votre père (à confirmer)');
  });
  it('donne le chemin de proche en proche', () => expect(kinship(m, 1, 18)?.path).toEqual([1, 5, 10, 18]));
});

describe('rôle affiché', () => {
  it('se dit du point de vue de la personne n° 1 quand on regarde seulement', () => {
    expect(role(null, 5)).toBe('Père de Camille');
    expect(role(null, 10)).toBe('Grand-père de Camille');
    expect(role(null, 2)).toBe('Époux de Camille');
    expect(role(null, 13)).toBe('Ex-époux de la tante de Camille');
    expect(role(null, 33)).toBe('Arrière-arrière-grand-père de Camille (à confirmer)');
    expect(role(null, 1)).toBe('');
  });
  it('suit la personne choisie', () => expect(role(5, 10)).toBe('Votre père'));
  it('garde un rôle écrit à la main pour qui n’a pas de lien', () => expect(role(null, 34)).toBe('Témoin au mariage de Corentin et Yvonne'));
});

describe('noms des branches', () => {
  it('ne parle de père et de mère qu’à la personne n° 1 et à sa fratrie', () => {
    for (const me of [null, 1, 7]) expect(branchLabels(m, me)).toMatchObject({ pat: 'Branche paternelle', mat: 'Branche maternelle', conj: 'Côté de Thomas' });
    expect(branchLabels(m, 5)).toMatchObject({ pat: 'Côté de Marc', mat: 'Côté d’Hélène' });
  });
});
