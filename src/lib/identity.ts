import { deName } from './kinship';
import type { Model, Person } from './model';
import { ROOT, parentsIn, parentsOf } from './tree';

/** Personne choisie : son identifiant, `null` pour « je regarde seulement », `undefined` si on n'a pas encore demandé. */
export type Me = number | null | undefined;
type Store = Pick<Storage, 'getItem' | 'setItem'>;
const KEY = 'arbre:moi';

export function readMe(store?: Store): Me {
  try {
    const v = (store ?? localStorage).getItem(KEY);
    return v === 'visite' ? null : v && /^[1-9]\d*$/.test(v) ? +v : undefined;
  } catch { return undefined; } // navigation privée
}

export function saveMe(me: number | null, store?: Store) {
  try { (store ?? localStorage).setItem(KEY, me ? String(me) : 'visite'); } catch { /* navigation privée : on redemandera */ }
}

export interface Household { title: string; people: Person[] }

/** Proches en vie qui peuvent se choisir, par foyer : les grands-parents, puis chaque parent et sa fratrie, du côté de la n° 1 et de son conjoint. */
export function households(m: Model): Household[] {
  const taken = new Set<number>(), raw = m.people.map(p => ({ id: p.id, sexe: p.sex }));
  const parents = (id: number) => { const { father, mother } = parentsOf(raw, m.families, id); return [father, mother].filter((i): i is number => !!i); };
  const siblings = (id: number) => m.families.find(f => !f.adoption && f.enfants.includes(id))?.enfants ?? [id];
  const own = (id: number) => m.families.filter(f => parentsIn(f).includes(id));
  const mates = own(ROOT).flatMap(parentsIn).filter(i => i !== ROOT);
  const near = [ROOT, ...mates].flatMap(parents);
  const gather = (id: number): Person[] => {
    const p = m.byId.get(id);
    if (!p || taken.has(id)) return [];
    taken.add(id);
    return [...(p.death ? [] : [p]), ...own(id).flatMap(parentsIn).flatMap(gather), ...own(id).flatMap(f => f.enfants).flatMap(gather)];
  };
  const elders = [...new Set(near.flatMap(parents))].map(i => m.byId.get(i)!).filter(p => !p.death);
  elders.forEach(p => taken.add(p.id));
  const heads = [...new Set([...near.flatMap(siblings), ROOT, ...mates].sort((a, b) => +near.includes(b) - +near.includes(a)))];
  return [
    ...(elders.length ? [{ title: 'Grands-parents', people: elders }] : []),
    ...heads.flatMap(id => { const people = gather(id), p = m.byId.get(id)!; return people.length ? [{ title: 'Famille ' + deName((p.short + ' ' + p.last).trim()), people }] : []; }),
  ];
}

/** Prénom de la personne n° 1 : elle tient l'arbre, invite et valide. */
export const keeper = (m: Model) => m.byId.get(ROOT)?.short ?? 'la personne qui tient l’arbre';
