import { ageAtDeath, frDate, isApprox, place, sortKey, year, yearLabel } from './dates';
import { deName } from './kinship';
import { layout, type Spot } from './layout';
import { branchesOf, type Branch, type EventKind } from './tree';

// ---- Données brutes (genealogie.json), décrites dans docs/donnees.md ----
interface RawEvent { date_gedcom: string; lieu: string; source: number }
export interface RawPerson {
  id: number; nom: string; sexe: 'M' | 'F'; naissance: RawEvent | null; deces: RawEvent | null; sources: number[];
  notice?: string; notice_sources?: number[];
  /** Récit de vie : chaque paragraphe cite ses sources. */
  vie?: { texte: string; sources: number[] }[];
  /** Prénom d'usage, variantes pour la recherche, précision entre homonymes, rôle écrit à la main (sinon calculé). */
  court?: string; alias?: string; precision?: string; role?: string;
  /** Fiche à confirmer : bordure en pointillés et « ? ». */
  incertain?: boolean;
}
export interface RawFamily {
  id: number; parent1: number | null; parent2: number | null; enfants: number[]; mariage: RawEvent | null; source: number; notice?: string;
  adoption?: boolean; divorce?: boolean; union_libre?: boolean;
  /** Enfants dont la filiation n'est que probable ; union que nul acte ne prouve. */
  probables?: number[]; a_confirmer?: boolean;
}
export interface RawMoment { type: EventKind; titre: string; date: string; lieu: string; personnes: number[]; source: number }
export interface RawDoc { id: string; titre: string; detail: string; type: Doc['type']; annee: number; source: number; fichier: string; pages: number[] }
export interface RawLink { personne_a: number; personne_b: number; role_de_b_pour_a: string; role_de_a_pour_b: string }
export interface RawSource { id: number; reference: string }
export interface RawData {
  /** Nom affiché en haut de l'appli : « Les Beauchêne ». */
  nom: string;
  personnes: RawPerson[]; familles: RawFamily[]; liens_complementaires: RawLink[]; sources: RawSource[];
  /** Recensements, métiers, adoptions, divorces. */
  evenements: RawMoment[]; documents: RawDoc[];
}
export interface Manifest { [docId: string]: { pages: Page[]; original: string } }
export interface Page { src: string; thumb: string; w: number; h: number }

// ---- Modèle de l'appli ----
export interface Doc {
  id: string; titre: string; detail: string; type: 'naissance' | 'mariage' | 'deces' | 'recensement'; annee: number;
  source: number; pages: Page[]; original: string; people: number[];
}
export const DOC_TYPE: Record<Doc['type'], string> = { naissance: 'Naissance', mariage: 'Mariage', deces: 'Décès', recensement: 'Recensement' };
export interface Person {
  id: number; first: string; last: string; full: string; short: string; sex: 'M' | 'F';
  birth: RawEvent | null; death: RawEvent | null; age: string; span: string;
  life: string[]; notice: string;
  /** Sources de chaque paragraphe du récit, et de la notice. */
  lifeSources: number[][]; noticeSources: number[];
  disambig: string; role: string; branch: Branch; uncertain: boolean;
  /** Place sur l'arbre, calculée par layout.ts ; `null` si aucune famille ne relie la personne à la n° 1. */
  pos: Spot | null; row: number | null;
  sources: number[]; docs: Doc[]; search: string;
}
export type RelKind = 'parent' | 'union' | 'child' | 'sibling' | 'link';
export interface Relation { id: number; label: string; kind: RelKind; uncertain: boolean; year?: string }
export interface LifeEvent { key: string; kind: EventKind; label: string; date: string; place: string; ids: number[]; sort: number; source: number }
export interface Source { id: number; text: string; url: string | null; docId: string | null }
/** `hypothetical` : enfants dont la filiation est probable ; `unsure` : union que nul acte ne prouve. */
export interface Family extends RawFamily { hypothetical: number[]; unsure: boolean }

export interface Model {
  name: string;
  people: Person[];
  byId: Map<number, Person>;
  families: Family[];
  sources: Map<number, Source>;
  docs: Doc[];
  relations(id: number): Relation[];
  events(id: number): LifeEvent[];
  timeline: LifeEvent[];
  lineage(id: number): Set<number>;
  stats: { people: number; generations: number; sources: number; docs: number; pages: number; families: number };
}

export const norm = (t: string) => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[-’' ]+/g, ' ').trim();

function splitName(nom: string) {
  const m = nom.match(/^(.*?)\s*\/(.*)\/\s*$/);
  return m ? { first: m[1].trim(), last: m[2].trim() } : { first: nom.trim(), last: '' };
}

function sourceOf(s: Pick<RawSource, 'id' | 'reference'>, docId: string | null): Source {
  const [text, rest] = s.reference.split(' https://');
  let url: string | null = rest ? 'https://' + rest.trim() : null;
  if (url && /mail\.google\.com/.test(url)) url = null; // liens de messagerie privés
  return { id: s.id, text: text.trim(), url, docId };
}

export function buildModel(raw: RawData, manifest: Manifest): Model {
  const docs: Doc[] = raw.documents
    .filter(d => manifest[d.id])
    .map(({ fichier: _, ...d }) => ({ ...d, ...manifest[d.id], people: raw.personnes.filter(p => p.sources.includes(d.source)).map(p => p.id) }));
  const branches = branchesOf(raw.personnes, raw.familles), spots = layout(raw.familles);
  const docBySource = new Map(docs.map(d => [d.source, d.id]));

  const people: Person[] = raw.personnes.map(p => {
    const { first, last } = splitName(p.nom);
    const full = (first + ' ' + last).trim();
    const short = p.court ?? (!last && / de /.test(first) ? first : first.split(' ')[0]);
    const age = ageAtDeath(p.naissance?.date_gedcom, p.deces?.date_gedcom);
    const by = year(p.naissance?.date_gedcom), dy = year(p.deces?.date_gedcom);
    const approx = (g?: string) => (g && isApprox(g) ? (g.startsWith('BEF') ? 'av. ' : 'v. ') : '');
    const span = by ? approx(p.naissance?.date_gedcom) + by + (dy ? ' – ' + approx(p.deces?.date_gedcom) + dy : '')
      : dy ? '† ' + approx(p.deces?.date_gedcom) + dy : '';
    const lifeSources = (p.vie ?? []).map(v => v.sources), noticeSources = p.notice_sources ?? [], pos = spots.get(p.id) ?? null;
    return {
      id: p.id, first, last, full, short, sex: p.sexe, birth: p.naissance, death: p.deces, age, span,
      life: (p.vie ?? []).map(v => v.texte), notice: p.notice ?? '', disambig: p.precision ?? '',
      role: p.role ?? '', branch: branches.get(p.id) ?? 'other', uncertain: !!p.incertain, pos, row: pos?.row ?? null,
      lifeSources, noticeSources, sources: [...new Set([...p.sources, ...lifeSources.flat(), ...noticeSources])],
      docs: docs.filter(d => p.sources.includes(d.source)).sort((a, b) => a.annee - b.annee),
      search: norm([full, p.alias ?? '', span, place(p.naissance?.lieu), place(p.deces?.lieu)].join(' ')),
    };
  });
  const byId = new Map(people.map(p => [p.id, p]));
  const P = (id: number) => byId.get(id)!;

  const families: Family[] = raw.familles.map(f => ({
    ...f,
    hypothetical: f.probables ?? [],
    unsure: !!f.a_confirmer,
  }));

  const sources = new Map(raw.sources.map(s => [s.id, sourceOf(s, docBySource.get(s.id) ?? null)]));

  function relations(id: number): Relation[] {
    const rels = new Map<number, Relation>();
    const add = (i: number | null, label: string, kind: RelKind, extra: Partial<Relation> = {}) => {
      if (!i || i === id || rels.has(i)) return;
      rels.set(i, { id: i, label, kind, uncertain: false, ...extra });
    };
    for (const f of families) {
      if (f.enfants.includes(id)) {
        for (const par of [f.parent1, f.parent2]) {
          if (!par) continue;
          const adoptive = f.adoption && !families.some(g => !g.adoption && g.enfants.includes(id) && (g.parent1 === par || g.parent2 === par));
          const F = P(par).sex === 'F';
          add(par, (F ? 'Mère' : 'Père') + (adoptive ? (F ? ' adoptive' : ' adoptif') : ''), 'parent',
            { uncertain: f.hypothetical.includes(id) });
        }
        if (!f.adoption) for (const k of f.enfants) {
          const uncertain = f.hypothetical.includes(id) || f.hypothetical.includes(k);
          add(k, (P(k).sex === 'F' ? 'Sœur' : 'Frère') + (uncertain ? ' probable' : ''), 'sibling', { uncertain });
        }
      }
    }
    // Même père ou même mère dans une autre union ; un lien nommé dans les données garde son libellé.
    for (const f of families) if (!f.adoption && f.enfants.includes(id)) for (const g of families) {
      const shared = [f.parent1, f.parent2].find(p => p && (p === g.parent1 || p === g.parent2));
      if (g === f || g.adoption || !shared) continue;
      for (const k of g.enfants) {
        const link = raw.liens_complementaires.find(l => (l.personne_a === id && l.personne_b === k) || (l.personne_b === id && l.personne_a === k));
        const label = link ? (link.personne_a === id ? link.role_de_b_pour_a : link.role_de_a_pour_b)
          : (P(k).sex === 'F' ? 'Sœur' : 'Frère') + (P(shared).sex === 'F' ? ' par la mère' : ' par le père');
        add(k, label, 'sibling', { uncertain: f.hypothetical.includes(id) || g.hypothetical.includes(k) });
      }
    }
    for (const f of families) {
      if (f.parent1 !== id && f.parent2 !== id) continue;
      const other = f.parent1 === id ? f.parent2 : f.parent1;
      if (other) {
        const label = (f.unsure ? 'Couple à confirmer' : f.union_libre ? (P(other).sex === 'F' ? 'Compagne' : 'Compagnon') : !f.mariage ? 'Autre parent' : f.divorce ? (P(other).sex === 'F' ? 'Ex-épouse' : 'Ex-époux') : P(other).sex === 'F' ? 'Épouse' : 'Époux');
        add(other, label, 'union', { year: yearLabel(f.mariage?.date_gedcom), uncertain: f.unsure });
      }
      for (const k of f.enfants) {
        const lab = f.adoption ? (P(k).sex === 'F' ? 'Fille adoptive' : 'Fils adoptif') : (P(k).sex === 'F' ? 'Fille' : 'Fils') + (f.hypothetical.includes(k) ? ' probable' : '');
        add(k, lab, 'child', { uncertain: f.hypothetical.includes(k) });
      }
    }
    for (const l of raw.liens_complementaires) {
      if (l.personne_a === id) add(l.personne_b, l.role_de_b_pour_a, 'link', { uncertain: /possible|présum|selon|vérifier/.test(l.role_de_b_pour_a) });
      if (l.personne_b === id) add(l.personne_a, l.role_de_a_pour_b, 'link', { uncertain: /possible|présum|selon|vérifier/.test(l.role_de_a_pour_b) });
    }
    return [...rels.values()];
  }

  const ev = (kind: EventKind, label: string, date: string, where: string, ids: number[], source: number): LifeEvent => ({
    key: kind + '|' + date + '|' + where + '|' + ids.join(','), kind, label, date, place: where, ids, sort: sortKey(date), source,
  });

  function events(id: number): LifeEvent[] {
    const p = P(id), out: LifeEvent[] = [];
    if (p.birth?.date_gedcom) out.push(ev('naissance', 'Naissance', p.birth.date_gedcom, place(p.birth.lieu), [id], p.birth.source));
    for (const f of families) {
      if (!f.mariage?.date_gedcom || (f.parent1 !== id && f.parent2 !== id)) continue;
      const other = f.parent1 === id ? f.parent2 : f.parent1;
      out.push(ev('mariage', 'Mariage' + (other ? ' avec ' + P(other).full : ''), f.mariage.date_gedcom, place(f.mariage.lieu), [f.parent1, f.parent2].filter(Boolean) as number[], f.mariage.source));
    }
    for (const e of raw.evenements) if (e.personnes.includes(id)) out.push(ev(e.type, e.titre, e.date, e.lieu, e.personnes, e.source));
    if (p.death) {
      const before = p.death.date_gedcom.startsWith('BEF');
      out.push(ev('deces', before ? `Déjà décédé${p.sex === 'F' ? 'e' : ''} selon un acte` : 'Décès' + (p.age ? ' à ' + p.age : ''), p.death.date_gedcom, place(p.death.lieu), [id], p.death.source));
    }
    // Un décès sans date ferme le parcours.
    return out.sort((a, b) => (a.sort || Infinity) - (b.sort || Infinity) || 0);
  }

  const timeline: LifeEvent[] = [];
  for (const p of people) {
    if (p.birth?.date_gedcom) timeline.push(ev('naissance', 'Naissance ' + deName(p.full), p.birth.date_gedcom, place(p.birth.lieu), [p.id], p.birth.source));
    if (p.death?.date_gedcom) timeline.push(ev('deces', (p.death.date_gedcom.startsWith('BEF') ? 'Déjà décédé' + (p.sex === 'F' ? 'e' : '') + ' : ' : 'Décès ') + (p.death.date_gedcom.startsWith('BEF') ? p.full : deName(p.full)) + (p.age ? ', ' + p.age : ''), p.death.date_gedcom, place(p.death.lieu), [p.id], p.death.source));
  }
  for (const f of families) if (f.mariage?.date_gedcom) {
    const names = [f.parent1, f.parent2].filter(Boolean).map(i => P(i!).full);
    timeline.push(ev('mariage', 'Mariage ' + deName(names.join(' et ')), f.mariage.date_gedcom, place(f.mariage.lieu), [f.parent1, f.parent2].filter(Boolean) as number[], f.mariage.source));
  }
  for (const e of raw.evenements) {
    if (e.type === 'metier') continue; // trop nombreux pour la chronologie : on les lit sur la fiche
    const names = e.personnes.map(i => P(i).short).join(', ');
    timeline.push(ev(e.type, e.type === 'recensement' ? e.titre + ' · ' + names : e.titre, e.date, e.lieu, e.personnes, e.source));
  }
  timeline.sort((a, b) => a.sort - b.sort || a.label.localeCompare(b.label, 'fr'));

  const parentsOf = (id: number) => families.filter(f => f.enfants.includes(id)).flatMap(f => [f.parent1, f.parent2]).filter(Boolean) as number[];
  const childrenOf = (id: number) => families.filter(f => f.parent1 === id || f.parent2 === id).flatMap(f => f.enfants);
  function lineage(id: number) {
    const seen = new Set<number>([id]);
    const walk = (i: number, next: (i: number) => number[]) => { for (const j of next(i)) if (!seen.has(j)) { seen.add(j); walk(j, next); } };
    walk(id, parentsOf);
    walk(id, childrenOf);
    for (const f of families) if (f.parent1 === id || f.parent2 === id) { if (f.parent1) seen.add(f.parent1); if (f.parent2) seen.add(f.parent2); }
    return seen;
  }

  const rows = new Set(people.filter(p => p.row != null).map(p => p.row));
  return {
    name: raw.nom, people, byId, families, sources, docs, relations, events, timeline, lineage,
    stats: { people: people.length, generations: rows.size, sources: sources.size, docs: docs.length, pages: docs.reduce((n, d) => n + d.pages.length, 0), families: families.length },
  };
}

export { frDate, place };
