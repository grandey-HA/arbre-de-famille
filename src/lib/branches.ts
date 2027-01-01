import type { Model } from './model';

const parentsIn = (f: { parent1: number | null; parent2: number | null }) => [f.parent1, f.parent2].filter(Boolean) as number[];

/**
 * Fiches à masquer quand on réduit la branche au-dessus d'une personne : ses ascendants,
 * leurs frères et sœurs, conjoints et cousins. La personne, sa fratrie et leurs descendants restent.
 */
export function branchAbove(m: Model, id: number): Set<number> {
  const own = m.families.filter(f => f.enfants.includes(id));
  const direct = new Set(own.flatMap(parentsIn)); // ascendants directs
  for (const i of direct) for (const f of m.families) if (f.enfants.includes(i)) for (const j of parentsIn(f)) direct.add(j);
  const reach = (start: number[], skip: (f: Model['families'][number]) => boolean = () => false) => {
    const seen = new Set(start), queue = [...start];
    for (let i = queue.pop(); i !== undefined; i = queue.pop()) {
      for (const f of m.families) {
        if (own.includes(f) || skip(f)) continue;
        const all = [...parentsIn(f), ...f.enfants];
        if (all.includes(i)) for (const j of all) if (!seen.has(j)) { seen.add(j); queue.push(j); }
      }
    }
    return seen;
  };
  const above = reach(own.flatMap(parentsIn));
  // Un mariage entre cousins ramène aux mêmes ascendants : on ne remonte pas par là.
  const kept = reach([id, ...own.flatMap(f => f.enfants)], f => parentsIn(f).some(i => direct.has(i)));
  return new Set([...above].filter(i => !kept.has(i) && m.byId.get(i)?.pos));
}

/** Toutes les fiches masquées par les branches réduites. */
export function hiddenBy(m: Model, folded: Iterable<number>): Set<number> {
  const out = new Set<number>();
  for (const id of folded) for (const i of branchAbove(m, id)) out.add(i);
  return out;
}

/** Rouvre juste ce qu'il faut pour que la fiche soit visible. */
export function reveal(m: Model, folded: number[], id: number): number[] {
  const next = folded.filter(f => !branchAbove(m, f).has(id));
  return next.length === folded.length ? folded : next;
}

/** Réduit la branche au-dessus d'une personne, ou la rouvre si ses parents sont déjà masqués. */
export function toggleBranch(m: Model, folded: number[], id: number): number[] {
  const above = branchAbove(m, id);
  if (!above.size) return folded;
  const hidden = hiddenBy(m, folded);
  const parents = m.families.filter(f => f.enfants.includes(id)).flatMap(parentsIn).filter(i => hidden.has(i));
  return parents.length ? parents.reduce((acc, p) => reveal(m, acc, p), folded) : [...folded, id];
}
