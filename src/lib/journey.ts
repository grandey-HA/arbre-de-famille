import { sortKey, year } from './dates';
import { deName } from './kinship';
import type { Model, Person } from './model';
import { spotIn, type Spot } from './places';

/** Ce que le voyage lit du modèle. */
export type Records = Pick<Model, 'byId' | 'families' | 'events'>;

/** Séjour attesté : `from` et `last` sont le premier et le dernier acte qui y situent la personne. */
export interface Stop { spot: Spot; from: number; last: number; why: string; sure: boolean }
export interface Life { id: number; stops: Stop[]; start: number; end: number }
export interface Trip { key: string; from: Spot; to: Spot; depart: number; arrive: number; people: number[]; why: string; sure: boolean }

/** Le départ n'est jamais daté : on le montre au plus tôt deux ans et demi avant l'acte qui prouve l'arrivée. */
const TRAVEL = 2.5;
/** Sans décès connu, on perd de vue une personne quelques années après son dernier acte, sauf si elle a moins de 90 ans aujourd'hui. */
const FADE = 4;

/** Date en années : « 1 JUL 1926 » → 1926,5. */
export function when(date: string): number {
  const k = sortKey(date), m = Math.floor(k / 100) % 100, d = k % 100;
  return Math.floor(k / 10000) + (m ? (m - 1) / 12 : 0) + (d ? (d - 1) / 372 : 0);
}

const departure = (a: Stop, b: Stop) => Math.max(a.last, b.from - TRAVEL);

/** Lieux successifs de chaque personne, d'après ses actes et la naissance de ses enfants. */
export function livesOf(m: Records, ids: Iterable<number>): Life[] {
  const out: Life[] = [];
  for (const id of ids) {
    const p = m.byId.get(id)!, death = p.death?.date_gedcom, before = !!death?.startsWith('BEF');
    const died = death && year(death) ? when(death) : Infinity;
    let seen: { at: number; spot: Spot; why: string; sure: boolean; wedding: boolean }[] = [];
    const add = (date: string, lieu: string, why: string, wedding = false) => {
      const spot = spotIn(lieu), at = when(date);
      // Un acte peut citer quelqu'un déjà mort : il ne l'y situe pas.
      if (spot && year(date) && (before ? at < died : at <= died)) seen.push({ at, spot, why, sure: !/piste|probable/i.test(why), wedding });
    };
    for (const e of m.events(id)) if (e.kind !== 'divorce' && e.kind !== 'adoption') add(e.date, e.place, e.label, e.kind === 'mariage');
    for (const f of m.families) {
      if (f.adoption || (f.parent1 !== id && f.parent2 !== id)) continue;
      for (const k of f.enfants) {
        const c = m.byId.get(k);
        if (c?.birth && !f.hypothetical.includes(k)) add(c.birth.date_gedcom, c.birth.lieu, 'Naissance ' + deName(c.short));
      }
    }
    if (!seen.length) continue;
    seen.sort((a, b) => a.at - b.at);
    // Une noce entre deux séjours au même endroit : on y est allé, on n'y a pas déménagé.
    seen = seen.filter((s, i) => !(s.wedding && seen[i - 1] && seen[i - 1].spot.name === seen[i + 1]?.spot.name));
    const stops: Stop[] = [];
    for (const s of seen) {
      const cur = stops.at(-1);
      if (cur?.spot.name === s.spot.name) cur.last = s.at;
      else stops.push({ spot: s.spot, from: s.at, last: s.at, why: s.why, sure: s.sure });
    }
    const last = stops.at(-1)!.last;
    const living = !death && (year(p.birth?.date_gedcom) ?? 0) > new Date().getFullYear() - 90;
    out.push({ id, stops, start: stops[0].from, end: living ? Infinity : death && !before ? Math.max(last, died) : last + FADE });
  }
  return out;
}

/** Lieu où se trouve la personne, ou `null` : pas née, disparue ou en chemin. */
export function whereAt(l: Life, t: number): Spot | null {
  if (t < l.start || t > l.end) return null;
  let i = l.stops.length - 1;
  while (i > 0 && l.stops[i].from > t) i--;
  const next = l.stops[i + 1];
  return next && t >= departure(l.stops[i], next) ? null : l.stops[i].spot;
}

/** Trajets dans l'ordre d'arrivée ; ceux qui partent et arrivent ensemble voyagent ensemble. */
export function tripsOf(lives: Life[]): Trip[] {
  const out = new Map<string, Trip>();
  for (const l of lives) l.stops.forEach((b, i) => {
    const a = l.stops[i - 1];
    if (!a) return;
    const depart = departure(a, b), key = [a.spot.name, b.spot.name, depart.toFixed(2), b.from.toFixed(3)].join('|');
    const same = out.get(key);
    if (same) same.people.push(l.id);
    else out.set(key, { key, from: a.spot, to: b.spot, depart, arrive: b.from, people: [l.id], why: b.why, sure: b.sure });
  });
  return [...out.values()].sort((a, b) => a.arrive - b.arrive || a.depart - b.depart);
}

export const kmOf = (t: Trip) => Math.hypot(t.from.x - t.to.x, t.from.y - t.to.y);

/** Années par seconde : on ralentit pendant les trajets qui se voient. */
export const tempo = (t: number, trips: Trip[]) => (trips.some(x => t > x.depart - 0.4 && t < x.arrive + 0.6) ? 2 : 9);

/** Avancement d'un trajet, de 0 (pas parti) à 1 (arrivé). */
export const progress = (x: Trip, t: number) => Math.max(0, Math.min(1, (t - x.depart) / (x.arrive - x.depart || 1)));

/** Instant où se placer pour voir partir un trajet. */
export const cue = (x: Trip) => x.depart - 0.3;

/** Départ suivant (1) ou précédent (−1) ; les départs simultanés comptent pour un. */
export function hop(trips: Trip[], t: number, dir: 1 | -1): number | null {
  const all = trips.map(cue).filter(c => (dir > 0 ? c > t + 0.1 : c < t - 1));
  return all.length ? (dir > 0 ? Math.min(...all) : Math.max(...all)) : null;
}

const list = (l: string[]) => (l.length > 1 ? l.slice(0, -1).join(', ') + ' et ' + l.at(-1) : l[0]);

/** « Louis et Jeanne Martin » : le nom est écrit une fois par famille, l'année de naissance distingue les homonymes. */
export function crew(m: Pick<Model, 'people' | 'byId'>, ids: number[]): string {
  const by = new Map<string, Person[]>();
  for (const i of ids) { const p = m.byId.get(i)!; by.set(p.last, [...(by.get(p.last) ?? []), p]); }
  const twin = (p: Person) => m.people.some(q => q.id !== p.id && q.short === p.short && q.last === p.last);
  return list([...by].flatMap(([last, l]) => l.map((p, i) => {
    const born = twin(p) && year(p.birth?.date_gedcom);
    return (i === l.length - 1 ? `${p.short} ${last}`.trim() : p.short) + (born ? ` (${born})` : '');
  })));
}
