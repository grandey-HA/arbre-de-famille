import { describe, expect, it } from 'vitest';
import { frDate, parseDate } from './dates';

describe('date tapée à la main', () => {
  it.each([
    ['1954', '1954'], ['12/03/1954', '12 MAR 1954'], ['1.3.1954', '1 MAR 1954'], ['3/1954', 'MAR 1954'],
    ['12 mars 1954', '12 MAR 1954'], ['1er août 1902', '1 AUG 1902'], ['Décembre 1880', 'DEC 1880'], ['5 fevrier 1901', '5 FEB 1901'],
    ['vers 1920', 'ABT 1920'], ['v. 1920', 'ABT 1920'], ['avant le 4 octobre 1937', 'BEF 4 OCT 1937'], ['après 1911', 'AFT 1911'], ['  ', ''],
  ])('lit « %s »', (text, gedcom) => { expect(parseDate(text)).toBe(gedcom); });

  it.each(['31/02/1954', '12/13/1954', 'mars', '54', 'hier', '12 mars', '3000'])('refuse « %s »', t => { expect(parseDate(t)).toBeNull(); });

  it('relit ce que l’appli affiche', () => {
    for (const g of ['1 MAR 1954', 'BEF 4 OCT 1937', 'BEF 1937', 'BEF JUN 1923', 'ABT 1920', 'AFT 1 MAY 1911', 'AUG 1905']) expect(parseDate(frDate(g))).toBe(g);
  });
});
