import type { RawFamily, RawPerson } from './model';

/** La personne n° 1 tient l'arbre : tout est calculé autour d'elle (branches, rôles, mise en page). */
export const ROOT = 1;

export type Branch = 'core' | 'pat' | 'mat' | 'conj' | 'other';
export const BRANCHES: Branch[] = ['core', 'pat', 'mat', 'conj', 'other'];
export type EventKind = 'naissance' | 'mariage' | 'deces' | 'recensement' | 'metier' | 'adoption' | 'divorce';

type Fam = Pick<RawFamily, 'parent1' | 'parent2' | 'enfants' | 'adoption'>;
export const parentsIn = (f: Pick<Fam, 'parent1' | 'parent2'>) => [f.parent1, f.parent2].filter((i): i is number => !!i);

/** Père et mère de naissance, dans cet ordre. */
export function parentsOf(people: Pick<RawPerson, 'id' | 'sexe'>[], families: Fam[], id: number): { father: number | null; mother: number | null } {
  const birth = families.find(f => !f.adoption && f.enfants.includes(id)) ?? families.find(f => f.enfants.includes(id));
  const [a = null, b = null] = birth ? parentsIn(birth) : [];
  const woman = (i: number | null) => people.find(p => p.id === i)?.sexe === 'F';
  return woman(a) ? { father: b, mother: a } : { father: a, mother: b };
}

/**
 * Branche de chacun, vue de la personne n° 1 : son foyer, sa fratrie et leurs descendants (`core`), le côté de son père,
 * celui de sa mère, celui de son conjoint ; `other` pour les personnes qu'aucune famille ne relie à elle.
 */
export function branchesOf(people: Pick<RawPerson, 'id' | 'sexe'>[], families: Fam[], root = ROOT): Map<number, Branch> {
  const out = new Map<number, Branch>([[root, 'core']]);
  const partners = (id: number) => families.filter(f => parentsIn(f).includes(id)).flatMap(parentsIn).filter(i => i !== id);
  const mates = partners(root), siblings = families.filter(f => !f.adoption && f.enfants.includes(root)).flatMap(f => f.enfants);
  const down = [root, ...siblings];
  for (const id of down) { // le tableau grandit en route : enfants, petits-enfants…
    out.set(id, 'core');
    for (const i of partners(id)) out.set(i, 'core');
    for (const f of families) if (parentsIn(f).includes(id)) for (const k of f.enfants) if (!down.includes(k)) down.push(k);
  }
  const spread = (start: number | null, branch: Branch) => {
    const queue = start ? [start] : [];
    for (const id of queue) {
      if (out.has(id) && out.get(id) !== 'core') continue;
      if (!out.has(id)) out.set(id, branch);
      for (const f of families) {
        const all = [...parentsIn(f), ...f.enfants];
        // Un foyer du centre ne fait pas passer d'un côté à l'autre.
        if (all.includes(id) && !f.enfants.some(k => down.includes(k))) queue.push(...all.filter(i => !out.has(i)));
      }
    }
  };
  const { father, mother } = parentsOf(people, families, root);
  spread(father, 'pat');
  spread(mother, 'mat');
  for (const i of mates) spread(i, 'conj');
  // Beaux-parents de la fratrie et des enfants : ils restent avec le foyer du centre.
  for (const [id, b] of [...out]) if (b === 'core') spread(id, 'core');
  return out;
}

/** Génération I au rang 0, la plus jeune ; les ascendants ont des rangs négatifs. */
export function genLabel(row: number): string {
  let n = 1 - row, out = '';
  for (const [v, s] of [[10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']] as const) for (; n >= v; n -= v) out += s;
  return out;
}
