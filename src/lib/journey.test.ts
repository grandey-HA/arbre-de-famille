import { describe, expect, it } from 'vitest';
import { EXEMPLE } from './essai';
import { type Family, type LifeEvent, type Person } from './model';
import { arcAt } from './filiation';
import { spotIn } from './places';
import { crew, cue, hop, livesOf, progress, tempo, tripsOf, when, whereAt, type Records } from './journey';
import { sortKey } from './dates';

const ev = (date: string, place: string, kind = 'recensement', label = 'Recensement'): LifeEvent => ({ key: date + place, kind: kind as LifeEvent['kind'], label, date, place, ids: [], sort: sortKey(date) });
interface P { id: number; sex?: 'M' | 'F'; birth?: string; death?: string; events: LifeEvent[] }
const records = (people: P[], families: Partial<Family>[] = []): Records => ({
  byId: new Map(people.map(p => [p.id, { id: p.id, short: 'P' + p.id, sex: p.sex ?? 'M', birth: p.birth ? { date_gedcom: p.birth, lieu: p.events.find(e => e.kind === 'naissance')?.place ?? '' } : null, death: p.death ? { date_gedcom: p.death, lieu: '' } : null } as Person])),
  families: families.map(f => ({ adoption: false, hypothetical: [], enfants: [], parent1: null, parent2: null, ...f }) as unknown as Family),
  events: id => people.find(p => p.id === id)!.events,
});
const born = (d: string, p: string) => ev(d, p, 'naissance', 'Naissance');
const names = (l: { stops: { spot: { name: string } }[] }) => l.stops.map(s => s.spot.name);

describe('lieux des actes', () => {
  it('retrouve la commune derrière une adresse, un hameau ou un arrondissement', () => {
    expect(spotIn('12, rue des Lilas, Paris 18ᵉ · vue 42')?.name).toBe('Paris');
    expect(spotIn('Le bourg de Crozon, Finistère')?.name).toBe('Crozon');
    expect(spotIn('Le Port, Douarnenez')?.name).toBe('Douarnenez');
    expect(spotIn('Lyon 7e, Rhône')?.name).toBe('Lyon');
  });
  it('ne devine pas : un tribunal ou une rue ne situent personne', () => {
    for (const l of ['Tribunal de grande instance de Rennes', 'Table des mariages de Crozon, Finistère', '103, rue de Brest', '']) expect(spotIn(l), l).toBeNull();
  });
});

describe('point sur un arc', () => {
  it('va d’un bout à l’autre', () => {
    const d = 'M0 0Q50 -40 100 0';
    expect([arcAt(d, 0), arcAt(d, 0.5), arcAt(d, 1)]).toEqual([{ x: 0, y: 0 }, { x: 50, y: -20 }, { x: 100, y: 0 }]);
  });
});

describe('voyage', () => {
  const m = records([
    { id: 1, birth: '3 MAR 1895', death: '2 JUN 1935', events: [born('3 MAR 1895', 'Douarnenez, Finistère'), ev('3 OCT 1910', 'Douarnenez'), ev('8 APR 1920', 'Quimper', 'mariage', 'Mariage avec P2'), ev('1926', '12, rue des Lilas, Paris 15ᵉ'), ev('1 JAN 1940', 'Douarnenez', 'metier')] },
    { id: 2, sex: 'F', birth: '6 NOV 1898', events: [born('6 NOV 1898', 'Turin, Piémont, Italie'), ev('8 APR 1920', 'Quimper', 'mariage', 'Mariage avec P1'), ev('1926', '12, rue des Lilas, Paris 15ᵉ')] },
    { id: 3, sex: 'F', birth: '11 JAN 1923', events: [born('11 JAN 1923', 'Quimper'), ev('1926', '12, rue des Lilas, Paris 15ᵉ')] },
    { id: 4, birth: 'ABT 1800', events: [] },
  ], [{ parent1: 1, parent2: 2, enfants: [3] }]);
  const [a, b, c] = livesOf(m, [1, 2, 3, 4]);

  it('compte le temps en années', () => {
    expect(when('1926')).toBe(1926);
    expect(when('1 JUL 1926')).toBeCloseTo(1926.5);
  });
  it('suit chaque personne d’un lieu à l’autre, sans rien inventer pour qui n’a pas de lieu', () => {
    expect(names(a)).toEqual(['Douarnenez', 'Quimper', 'Paris']);
    expect(livesOf(m, [4])).toEqual([]);
  });
  it('écarte un acte passé après la mort', () => {
    expect(a.end).toBeCloseTo(when('2 JUN 1935'));
    expect(whereAt(a, 1938)).toBeNull();
  });
  it('situe les parents à la naissance de leur enfant', () => {
    expect(b.stops[1].last).toBeCloseTo(when('11 JAN 1923'));
    const alone = livesOf(records([{ id: 1, events: [] }, { id: 2, birth: '1950', events: [born('1950', 'Brest')] }], [{ parent1: 1, enfants: [2] }]), [1])[0];
    expect(alone.stops[0]).toMatchObject({ spot: { name: 'Brest' }, why: 'Naissance de P2' });
    const ondine = records([{ id: 1, events: [] }, { id: 2, birth: '1950', events: [born('1950', 'Brest')] }], [{ parent1: 1, enfants: [2] }]);
    ondine.byId.get(2)!.short = 'Ondine';
    expect(livesOf(ondine, [1])[0].stops[0].why).toBe('Naissance d’Ondine');
  });
  it('ne prend pas une noce ailleurs pour un déménagement', () => {
    const l = livesOf(records([{ id: 1, events: [ev('2010', 'Rennes'), ev('2015', 'Angers', 'mariage', 'Mariage'), ev('2018', 'Rennes')] }]), [1])[0];
    expect(names(l)).toEqual(['Rennes']);
    const moved = livesOf(records([{ id: 1, events: [ev('2010', 'Rennes'), ev('2015', 'Angers', 'mariage', 'Mariage'), ev('2018', 'Grenoble')] }]), [1])[0];
    expect(names(moved)).toEqual(['Rennes', 'Angers', 'Grenoble']);
  });
  it('fait partir peu avant la date où l’acte prouve l’arrivée', () => {
    expect(whereAt(b, 1910)?.name).toBe('Turin');
    expect(whereAt(b, 1919.5)).toBeNull(); // en route
    expect(whereAt(b, 1921)?.name).toBe('Quimper');
    expect(whereAt(b, 1890)).toBeNull();
  });
  it('réunit ceux qui font le même trajet ensemble', () => {
    const t = tripsOf([a, b, c]);
    expect(t.map(x => [x.from.name, x.to.name, x.people])).toEqual([['Douarnenez', 'Quimper', [1]], ['Turin', 'Quimper', [2]], ['Quimper', 'Paris', [1, 2, 3]]]);
    expect(t[2].why).toBe('Recensement');
    for (const x of t) expect(x.arrive - x.depart).toBeGreaterThan(0);
  });
  it('dit où en est chaque trajet : pas commencé, en route, arrivé', () => {
    const [x] = tripsOf([b]);
    expect([x.depart - 1, (x.depart + x.arrive) / 2, x.arrive + 3].map(y => progress(x, y))).toEqual([0, 0.5, 1]);
  });
  it('passe d’un trajet au suivant et au précédent', () => {
    const t = tripsOf([a, b, c]), paris = t[2];
    expect(hop(t, 1900, 1)).toBeCloseTo(cue(t[0]));
    expect(hop(t, 1921, 1)).toBeCloseTo(cue(paris));
    expect(hop(t, 1950, 1)).toBeNull();
    expect(hop(t, 1950, -1)).toBeCloseTo(cue(paris));
    expect(hop(t, 1900, -1)).toBeNull();
  });
  it('ralentit quand quelqu’un voyage, accélère quand rien ne bouge', () => {
    const t = tripsOf([a, b, c]);
    expect(tempo(1919, t)).toBeLessThan(tempo(1905, t));
  });
});

describe('voyage de la famille d’exemple', () => {
  const lives = livesOf(EXEMPLE, EXEMPLE.people.map(p => p.id));
  it('situe tous les mariages et les décès', () => {
    for (const p of EXEMPLE.people) for (const e of EXEMPLE.events(p.id)) if (['mariage', 'deces'].includes(e.kind) && e.place) expect(spotIn(e.place), e.place).not.toBeNull();
  });
  it('mène Rosa de Turin à Grenoble', () => expect(names(lives.find(l => l.id === 25)!)).toEqual(['Turin', 'Grenoble']));
  it('écrit le nom une fois par famille', () => {
    expect(crew(EXEMPLE, [1, 5])).toBe('Camille et Marc Tilleul');
    expect(crew(EXEMPLE, [1, 2])).toBe('Camille Tilleul et Thomas Sorbier');
  });
  it('écrit « Naissance d’Yves », pas « de Yves »', () => {
    expect(EXEMPLE.timeline.filter(e => /^(Naissance|Décès|Mariage) de [AEIOUYÉÈÊ]/.test(e.label)).map(e => e.label)).toEqual([]);
  });
});
