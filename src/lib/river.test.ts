import { describe, expect, it } from 'vitest';
import { EXEMPLE } from './essai';
import { type Family, type LifeEvent, type Person } from './model';
import { sortKey } from './dates';
import { elders, riverOf, spansOf, yAt, type RiverModel } from './river';

interface P { id: number; sex?: 'M' | 'F'; birth?: string; death?: string; events?: [string, string, number[]?][] }
const raw = (d?: string) => (d ? { date_gedcom: d, lieu: '', source: 0 } : null);
const model = (people: P[], families: (Partial<Family> & { date?: string })[] = []): RiverModel => {
  const list = people.map(p => ({ id: p.id, short: 'P' + p.id, sex: p.sex ?? 'M', birth: raw(p.birth), death: raw(p.death) }) as Person);
  return {
    people: list, byId: new Map(list.map(p => [p.id, p])),
    families: families.map((f, i) => ({ id: 100 + i, adoption: false, hypothetical: [], enfants: [], parent1: null, parent2: null, mariage: raw(f.date), ...f }) as unknown as Family),
    events: id => (people.find(p => p.id === id)!.events ?? []).map(([kind, date, ids]) => ({ key: '', kind, label: '', date, place: '', ids: ids ?? [id], sort: sortKey(date) }) as LifeEvent),
  };
};
const NOW = 2026.9;

describe('durées de vie', () => {
  const m = model([
    { id: 1, birth: '1 JAN 1900', death: '1 JAN 1970' },
    { id: 2, sex: 'F', events: [['recensement', '1931']] },
    { id: 3, birth: '1 JAN 1926', death: 'BEF 1980' },
    { id: 4, birth: '1 JAN 1980' },
    { id: 5, birth: '1 JAN 1890' },
    { id: 6 },
  ], [{ parent1: 1, parent2: 2, enfants: [3], date: '1 JAN 1924' }]);
  const s = spansOf(m, NOW);

  it('garde les dates des actes', () => expect(s.get(1)).toMatchObject({ from: 1900, to: 1970, fromSure: true, toSure: true }));
  it('estime une naissance d’après l’enfant, et le dit', () => expect(s.get(2)).toMatchObject({ from: 1900, fromSure: false, to: 1935, toSure: false }));
  it('ne prend pas « déjà mort » pour une date de décès', () => expect(s.get(3)).toMatchObject({ to: 1980, toSure: false }));
  it('laisse vivre les vivants, et perd les autres après leur dernier acte', () => {
    expect(s.get(4)).toMatchObject({ to: NOW, living: true });
    expect(s.get(5)!.living).toBe(false);
    expect(s.get(5)!.to).toBeLessThan(1920);
  });
  it('n’invente rien sans aucun repère', () => expect(s.has(6)).toBe(false));
});

describe('rivière', () => {
  // 1+2 → 3, 4 ; 3+5 → 6 ; 4 deux fois mariée
  const m = model([
    { id: 1, birth: '1850', death: '1920' }, { id: 2, sex: 'F', birth: '1855', death: '1930' },
    { id: 3, birth: '1880', death: '1950' }, { id: 4, sex: 'F', birth: '1882', death: '1960' },
    { id: 5, sex: 'F', birth: '1885', death: '1970' }, { id: 6, birth: '1910', death: '1990' },
    { id: 7, birth: '1880', death: '1909' }, { id: 8, birth: '1879', death: '1940' },
    { id: 9 },
  ], [
    { parent1: 1, parent2: 2, enfants: [3, 4], date: '1878' }, { parent1: 3, parent2: 5, enfants: [6], date: '1908' },
    { parent1: 7, parent2: 4, date: '1905' }, { parent1: 8, parent2: 4, date: '1912' },
  ]);
  const r = riverOf(m, m.people.map(p => p.id), 6, NOW);
  const t = (id: number) => r.threads.find(x => x.id === id)!;
  const gap = (a: number, b: number, at: number) => Math.abs(yAt(t(a), at)! - yAt(t(b), at)!);

  it('réunit les époux à la date du mariage, et pas avant', () => {
    expect(gap(1, 2, 1878)).toBe(1);
    expect(gap(1, 2, 1865)).toBeGreaterThan(1.5);
    expect(gap(3, 5, 1908)).toBe(1);
  });
  it('fait naître l’enfant dans le courant de ses parents, puis le laisse partir', () => {
    const mid = (yAt(t(1), 1880)! + yAt(t(2), 1880)!) / 2;
    expect(yAt(t(3), 1880)).toBeCloseTo(mid);
    expect(gap(3, 1, 1890)).toBeLessThanOrEqual(3);
    expect(gap(3, 4, 1915)).toBeGreaterThan(1);
  });
  it('suit un remariage', () => {
    expect(gap(4, 7, 1907)).toBe(1);
    expect(gap(4, 8, 1914)).toBe(1);
  });
  it('n’a pas de fil hors de la vie, et compte les personnes sans repère', () => {
    expect(yAt(t(7), 1910)).toBeNull();
    expect(yAt(t(7), 1870)).toBeNull();
    expect(r.missing).toEqual([9]);
  });
  it('ne superpose jamais deux vies', () => expect(overlaps(r)).toEqual([]));

  it('écarte les époux à la date du divorce', () => {
    const d = model([{ id: 1, birth: '1900', death: '1980', events: [['divorce', '1935', [1, 2]]] }, { id: 2, sex: 'F', birth: '1902', death: '1990', events: [['divorce', '1935', [1, 2]]] }, { id: 3, birth: '1926', death: '1999' }],
      [{ parent1: 1, parent2: 2, enfants: [3], date: '1925', divorce: true }]);
    const x = riverOf(d, [1, 2, 3], 3, NOW), y = (id: number, at: number) => yAt(x.threads.find(o => o.id === id)!, at)!;
    expect(Math.abs(y(1, 1930) - y(2, 1930))).toBe(1);
    expect(Math.abs(y(1, 1950) - y(2, 1950))).toBeGreaterThan(2);
  });
});

/** Fils confondus : même hauteur au même moment, hors des virages. */
function overlaps(r: ReturnType<typeof riverOf>) {
  const out: string[] = [];
  const legs = r.threads.flatMap(t => t.legs.map(l => ({ id: t.id, ...l })));
  legs.forEach((a, i) => legs.slice(0, i).forEach(b => {
    if (a.id !== b.id && Math.abs(a.y - b.y) < 0.9 && Math.min(a.to, b.to) - Math.max(a.from, b.from) > 0.5) out.push(`${a.id}/${b.id}`);
  }));
  return out;
}

describe('qui a connu qui', () => {
  const m = model([{ id: 1, birth: '1850', death: '1931' }, { id: 2, birth: '1880', death: '1900' }, { id: 3, birth: '1900', death: '1950' }, { id: 4, birth: '1925' }, { id: 5, sex: 'F' }],
    [{ parent1: 1, enfants: [2] }, { parent1: 2, enfants: [3] }, { parent1: 3, parent2: 5, enfants: [4] }]);
  it('retient la plus ancienne génération encore en vie à la naissance', () => {
    expect(elders(m, spansOf(m, NOW), 4)).toEqual({ up: 3, ids: [1], years: 6 });
    expect(elders(m, spansOf(m, NOW), 5)).toBeNull();
  });
});

describe('rivière de la famille d’exemple', () => {
  it('place toute la famille sans confondre deux vies', () => {
    const r = riverOf(EXEMPLE, EXEMPLE.people.map(p => p.id), 1, NOW);
    expect(overlaps(r)).toEqual([]);
    expect(r.threads.length + r.missing.length).toBe(EXEMPLE.people.length);
  });
  it('place la lignée de chacun', () => {
    for (const p of EXEMPLE.people) expect(overlaps(riverOf(EXEMPLE, EXEMPLE.lineage(p.id), p.id, NOW)), p.full).toEqual([]);
  });
});
