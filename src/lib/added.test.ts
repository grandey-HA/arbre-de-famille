import { describe, expect, it } from 'vitest';
import { buildFamily, mergeCards, type AddedCard } from './added';
import { EXEMPLE, EXEMPLE_BRUT as raw } from './essai';

const card = (o: Partial<AddedCard>): AddedCard => ({
  id: 'c' + (o.personne ?? 10001), personne: 10001, de: 9, lien: 'fratrie', cote: 'droite', avec: null, communs: false, prenom: 'Zoé', nom: 'Tilleul', sexe: 'F',
  naissance: '', naissance_lieu: '', deces: '', deces_lieu: '', union: 'marie', mariage: '', mariage_lieu: '', auteur: 1, par: 'Camille Tilleul', date: '2026-01-01T10:00:00.000Z', ...o,
});
const build = (...cards: AddedCard[]) => buildFamily(raw, {}, cards);
const label = (m: ReturnType<typeof build>, id: number, other: number) => m.relations(id).find(r => r.id === other)?.label;

describe('fiches ajoutées', () => {
  it('ajoutent un enfant, un parent, un conjoint ou un frère, à sa place', () => {
    const m = build(card({}), card({ personne: 10002, de: 28, lien: 'conjoint', sexe: 'M', prenom: 'Ali' }), card({ personne: 10003, de: 28, lien: 'enfant', avec: 10002, prenom: 'Nour' }), card({ personne: 10004, de: 29, lien: 'parent', sexe: 'M', prenom: 'Jean' }));
    expect(label(m, 10001, 9)).toBe('Frère');
    expect(label(m, 10001, 7)).toBe('Père');
    expect(label(m, 10003, 10002)).toBe('Père');
    expect(label(m, 29, 10004)).toBe('Père');
    for (const i of [10001, 10002, 10003, 10004]) expect(m.byId.get(i)!.pos, String(i)).not.toBeNull();
    expect(m.byId.get(10004)!.row).toBe(m.byId.get(29)!.row! - 1);
    expect(m.byId.get(10003)!.branch).toBe('conj');
  });
  it('se rangent à gauche ou à droite, comme demandé', () => {
    const x = (m: ReturnType<typeof build>, i: number) => m.byId.get(i)!.pos!.x;
    const left = build(card({ cote: 'gauche' })), right = build(card({}));
    expect(x(left, 10001)).toBeLessThan(x(left, 9));
    expect(x(right, 10001)).toBeGreaterThan(x(right, 9));
  });
  it('ne changent pas les données d’origine', () => {
    const before = JSON.stringify(raw);
    mergeCards(raw, [card({})]);
    expect(JSON.stringify(raw)).toBe(before);
  });
  it('ignorent une fiche accrochée à une personne inconnue', () => expect(build(card({ de: 999 })).people).toHaveLength(EXEMPLE.people.length));
});
