import { describe, expect, it } from 'vitest';
import { EXEMPLE as m } from './essai';
import { branchAbove, hiddenBy, reveal, toggleBranch } from './branches';
import { filiation } from './filiation';
import { spotOf, town } from './places';
import { initPhotos, photosOf } from './photos';
import { geometry } from './treeGeometry';

const P = (id: number) => m.byId.get(id)!;

describe('fiches', () => {
  it('lisent nom, prénom d’usage, dates et âge', () => {
    expect(P(10)).toMatchObject({ short: 'Yves', last: 'Tilleul', full: 'Yves Marie Tilleul', age: '72 ans' });
  });
  it('citent toutes leurs sources, celles du récit et de la notice comprises', () => expect([...P(10).sources].sort()).toEqual([0, 4, 5, 7]));
  it('portent les actes de leurs sources', () => expect(P(18).docs.map(d => d.id).sort()).toEqual(['mariage-corentin-1924', 'naissance-corentin-1895', 'recensement-1931']));
  it('disent ce qui reste à prouver', () => {
    expect(P(33).uncertain).toBe(true);
    expect(m.relations(33).find(r => r.id === 22)).toMatchObject({ label: 'Fils probable', uncertain: true });
  });
  it('rangent la vie dans l’ordre du temps', () => {
    for (const p of m.people) { const s = m.events(p.id).map(e => e.sort).filter(Boolean); expect(s, p.full).toEqual([...s].sort((a, b) => a - b)); }
    expect(m.events(18).map(e => e.kind)).toEqual(expect.arrayContaining(['naissance', 'mariage', 'metier', 'recensement', 'deces']));
  });
  it("donnent une lignée : ascendants et descendants, pas les collatéraux", () => expect([1, 3, 18, 29, 12, 13, 36].map(i => m.lineage(10).has(i))).toEqual([true, true, true, true, true, false, false]));
});

describe('branches réduites', () => {
  it('masquent les ascendants, pas la fratrie ni les descendants', () => {
    const h = branchAbove(m, 5);
    for (const i of [10, 11, 18, 29]) expect(h.has(i), 'masqué ' + i).toBe(true);
    for (const i of [5, 12, 6, 15, 1, 3]) expect(h.has(i), 'visible ' + i).toBe(false);
  });
  it('se réduisent, se rouvrent et laissent voir une fiche cherchée', () => {
    expect(toggleBranch(m, [], 5)).toEqual([5]);
    expect(toggleBranch(m, [5], 5)).toEqual([]);
    expect(toggleBranch(m, [], 29)).toEqual([]);
    expect(reveal(m, [5, 6], 10)).toEqual([6]);
  });
  it('ne laissent aucun trait vers une fiche masquée', () => {
    const hidden = hiddenBy(m, [5, 6]), geo = geometry(m, hidden);
    for (const w of [...geo.wires, ...geo.rings]) for (const i of w.ids) expect(hidden.has(i)).toBe(false);
  });
});

describe('carte', () => {
  it('ramène un arrondissement à sa ville', () => expect(['Paris 14e, Paris, France', 'Quimper, Finistère, France', ''].map(l => town(l))).toEqual(['Paris', 'Quimper', '']));
  it('situe toutes les naissances de l’exemple', () => { for (const p of m.people) if (p.birth?.lieu) expect(spotOf(p.birth.lieu), p.birth.lieu).not.toBeNull(); });
  it('relie une personne à ses parents et à ses enfants', () => {
    const f = filiation(m, 5);
    expect(f.childLinks.map(l => [l.person, l.from, l.to])).toEqual([[1, 'Quimper', 'Rennes'], [7, 'Quimper', 'Rennes']]);
    expect(f.links[0].map(l => [l.person, l.from]).sort()).toEqual([[10, 'Douarnenez'], [11, 'Brest']]);
  });
  it('montre les vues des lieux où l’on a vécu', () => {
    const view = { id: 'port', titre: '', legende: '', auteur: '', licence: '', url: '', w: 1, h: 1, fichier: '', lieux: ['Douarnenez'], personnes: [] };
    initPhotos([view]);
    expect([photosOf(m, 10), photosOf(m, 25)]).toEqual([[view], []]);
    initPhotos([]);
  });
});
