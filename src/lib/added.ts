// Fiches ajoutées depuis l'arbre : reliées aux familles des données, dans le même format. La mise en page (layout.ts) leur fait une place.
import { buildModel, type Manifest, type Model, type RawData, type RawFamily } from './model';

/** Une fiche telle que le serveur la garde (server/carnet.js). `personne` est son numéro, `de` celui de la fiche voisine. */
export interface AddedCard {
  id: string; personne: number;
  de: number; lien: 'parent' | 'enfant' | 'conjoint' | 'fratrie'; cote: 'gauche' | 'droite';
  /** Autre parent d'un enfant ajouté. */
  avec: number | null;
  /** Le conjoint ajouté est aussi le parent des enfants dont l'autre parent est inconnu. */
  communs: boolean;
  prenom: string; nom: string; sexe: 'M' | 'F';
  naissance: string; naissance_lieu: string; deces: string; deces_lieu: string;
  union: 'marie' | 'couple'; mariage: string; mariage_lieu: string;
  auteur: number; par: string; date: string; modifiee?: string; etat?: 'lue' | 'reportee';
}
/** Ce qui se corrige après coup ; le reste dit où la fiche s'accroche. */
export type Civil = Pick<AddedCard, 'prenom' | 'nom' | 'sexe' | 'naissance' | 'naissance_lieu' | 'deces' | 'deces_lieu' | 'union' | 'mariage' | 'mariage_lieu'>;
export type NewCard = Civil & Pick<AddedCard, 'de' | 'lien' | 'cote' | 'avec' | 'communs'>;

export const FIRST_ADDED = 10001;

type Fam = Pick<RawFamily, 'parent1' | 'parent2' | 'enfants' | 'adoption'>;
const isParent = (f: Fam, id: number) => f.parent1 === id || f.parent2 === id;
const parentsIn = (f: Fam) => [f.parent1, f.parent2].filter(Boolean) as number[];
const birthOf = <F extends Fam>(families: F[], id: number) => families.find(f => !f.adoption && f.enfants.includes(id));
const aloneWith = <F extends Fam>(families: F[], id: number) => families.filter(f => !f.adoption && isParent(f, id) && parentsIn(f).length === 1 && f.enfants.length);

/** Ce qui existe déjà autour d'une personne : ses parents, ses conjoints, ses enfants d'un autre parent inconnu. */
export function around(m: Pick<Model, 'families'>, id: number) {
  const birth = birthOf(m.families, id);
  return {
    parents: birth ? parentsIn(birth) : [],
    partners: [...new Set(m.families.filter(f => !f.adoption && isParent(f, id)).flatMap(parentsIn))].filter(i => i !== id),
    alone: aloneWith(m.families, id).flatMap(f => f.enfants),
  };
}

/** L'archive et les fiches ajoutées, dans le même format. Une fiche dont la voisine a disparu est laissée de côté. */
export function mergeCards(raw: RawData, cards: AddedCard[]): RawData {
  if (!cards.length) return raw;
  const personnes = [...raw.personnes], sources = [...raw.sources];
  const familles = raw.familles.map(f => ({ ...f, enfants: [...f.enfants] }));
  const known = new Set(personnes.map(p => p.id));
  for (const c of cards) {
    const n = c.personne;
    if (!known.has(c.de) || known.has(n)) continue;
    const other = c.avec && known.has(c.avec) ? c.avec : null;
    const sexOf = (id: number) => (id === n ? c.sexe : personnes.find(p => p.id === id)!.sexe);
    const family = (parents: number[], enfants: number[]): RawFamily => {
      const [a = null, b = null] = parents;
      const swap = a ? sexOf(a) === 'F' : false; // le père d'abord, comme dans l'archive
      const f: RawFamily = { id: n, parent1: swap ? b : a, parent2: swap ? a : b, enfants, mariage: null, source: n, adoption: false };
      familles.push(f);
      return f;
    };
    const join = (f: RawFamily) => { if (!f.parent1 && (c.sexe === 'M' || f.parent2)) f.parent1 = n; else f.parent2 = n; };

    if (c.lien === 'parent') {
      const birth = birthOf(familles, c.de);
      if (birth && parentsIn(birth).length === 2) continue;
      if (birth) join(birth); else family([n], [c.de]);
    } else if (c.lien === 'enfant') {
      const home = other ? familles.find(f => !f.adoption && isParent(f, c.de) && isParent(f, other)) : familles.find(f => !f.adoption && isParent(f, c.de) && parentsIn(f).length === 1);
      if (home) home.enfants.push(n); else family(other ? [c.de, other] : [c.de], [n]);
    } else if (c.lien === 'fratrie') {
      const birth = birthOf(familles, c.de);
      // À gauche ou à droite, comme demandé : l'arbre garde l'ordre de la fratrie.
      if (birth) birth.enfants.splice(birth.enfants.indexOf(c.de) + (c.cote === 'gauche' ? 0 : 1), 0, n); else family([], c.cote === 'gauche' ? [n, c.de] : [c.de, n]);
    } else {
      const shared = c.communs ? aloneWith(familles, c.de) : [];
      shared.forEach(join);
      for (const f of shared.length ? shared : [family([c.de, n], [])]) {
        if (c.union === 'marie') f.mariage = { date_gedcom: c.mariage, lieu: c.mariage_lieu, source: n };
        else f.union_libre = true;
      }
    }
    known.add(n);
    const event = (date_gedcom: string, lieu: string) => (date_gedcom || lieu ? { date_gedcom, lieu, source: n } : null);
    personnes.push({
      id: n, nom: `${c.prenom} /${c.nom}/`, sexe: c.sexe, naissance: event(c.naissance, c.naissance_lieu), deces: event(c.deces, c.deces_lieu),
      sources: [n],
    });
    const day = new Date(c.date).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }).replace(/^1 /, '1er ');
    sources.push({ id: n, reference: `Fiche ajoutée par ${c.par} le ${day}.` });
  }
  return { ...raw, personnes, familles, sources };
}

export const buildFamily = (raw: RawData, manifest: Manifest, cards: AddedCard[]): Model => buildModel(mergeCards(raw, cards), manifest);
