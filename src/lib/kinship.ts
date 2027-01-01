import { ROOT, parentsOf, type Branch } from './tree';
import type { Model, Person } from './model';

/** Lien de parenté du point de vue de la personne choisie, et chemin de proche en proche. */
export interface Kin { text: string; path: number[] }

type Sex = Person['sex'];
interface Step { id: number; adoptive: boolean; uncertain: boolean }
interface Ancestor { path: number[]; adoptive: boolean; uncertain: boolean }
/** « cousine germaine » + « de votre mère » : `of` est l'ascendant ou le cousin par qui passe le lien. */
interface Blood { label: string; sex: Sex; suffix: string; of?: { label: string; sex: Sex }; path: number[] }
interface Union { id: number; label: string; married: boolean }

const by = (sex: Sex, m: string, f: string) => (sex === 'F' ? f : m);
const cap = (t: string) => t[0].toUpperCase() + t.slice(1);
const vowel = (t: string) => /^[aeiouyhàâéèêëîïôœ]/i.test(t);
export const deName = (n: string) => (vowel(n) ? 'd’' : 'de ') + n;
const deThe = (label: string, sex: Sex) => (vowel(label) ? 'de l’' : by(sex, 'du ', 'de la ')) + label;

function parentSteps(m: Model, id: number, adoption: boolean): Step[] {
  const out: Step[] = [];
  for (const f of [...m.families].sort((a, b) => +!!a.adoption - +!!b.adoption)) {
    if (!f.enfants.includes(id) || (f.adoption && !adoption)) continue;
    for (const p of [f.parent1, f.parent2]) if (p && !out.some(s => s.id === p)) out.push({ id: p, adoptive: !!f.adoption, uncertain: f.hypothetical.includes(id) });
  }
  return out;
}

/** Tous les ascendants, la personne comprise, chacun avec le chemin le plus court. */
function ancestors(m: Model, id: number, adoption: boolean): Map<number, Ancestor> {
  const seen = new Map<number, Ancestor>([[id, { path: [id], adoptive: false, uncertain: false }]]);
  for (const [i, a] of seen) { // une Map se parcourt aussi sur ce qu'on y ajoute en route
    for (const s of parentSteps(m, i, adoption)) {
      if (!seen.has(s.id)) seen.set(s.id, { path: [...a.path, s.id], adoptive: a.adoptive || s.adoptive, uncertain: a.uncertain || s.uncertain });
    }
  }
  return seen;
}

const ancestorLabel = (n: number, sex: Sex) =>
  n === 1 ? by(sex, 'père', 'mère') : n < 6 ? 'arrière-'.repeat(n - 2) + by(sex, 'grand-père', 'grand-mère') : 'ancêtre';
const childLabel = (n: number, sex: Sex) =>
  n === 1 ? by(sex, 'fils', 'fille') : 'arrière-'.repeat(n - 2) + by(sex, 'petit-fils', 'petite-fille');
const uncleLabel = (n: number, sex: Sex) =>
  n === 2 ? by(sex, 'oncle', 'tante') : 'arrière-'.repeat(n - 3) + by(sex, 'grand-oncle', 'grand-tante');
const nephewLabel = (n: number, sex: Sex) =>
  n === 2 ? by(sex, 'neveu', 'nièce') : 'arrière-'.repeat(n - 3) + by(sex, 'petit-neveu', 'petite-nièce');
const cousinLabel = (n: number, sex: Sex) =>
  n === 2 ? by(sex, 'cousin germain', 'cousine germaine') : n === 3 ? by(sex, 'cousin issu de germain', 'cousine issue de germain') : by(sex, 'cousin éloigné', 'cousine éloignée');

function blood(m: Model, me: number, other: number): Blood | null {
  const sexOf = (id: number) => m.byId.get(id)!.sex;
  for (const adoption of [false, true]) {
    const mine = ancestors(m, me, adoption), theirs = ancestors(m, other, adoption);
    let best: { a: Ancestor; b: Ancestor } | null = null;
    for (const [id, a] of mine) {
      const b = theirs.get(id);
      if (b && (!best || a.path.length + b.path.length < best.a.path.length + best.b.path.length)) best = { a, b };
    }
    if (!best) continue;
    const { a, b } = best, up = a.path.length - 1, down = b.path.length - 1, sex = sexOf(other);
    const path = [...a.path, ...b.path.slice(0, -1).reverse()];
    const suffix = (up >= 6 && !down ? `, ${up} générations plus haut` : '') + (a.uncertain || b.uncertain ? ' (à confirmer)' : '');
    const adopted = a.adoptive || b.adoptive ? by(sex, ' adoptif', ' adoptive') : '';
    const found = (label: string, of?: Blood['of']): Blood => ({ label: label + adopted, sex, suffix, of, path });
    if (!up && !down) return found('');
    if (!down) return found(ancestorLabel(up, sex));
    if (!up) return found(childLabel(down, sex));
    if (up === 1 && down === 1) return found(by(sex, 'frère', 'sœur'));
    if (down === 1) return found(uncleLabel(up, sex));
    if (up === 1) return found(nephewLabel(down, sex));
    if (up === down) return found(cousinLabel(up, sex));
    if (up > down) {
      const via = a.path[up - down];
      return found(cousinLabel(down, sex), { label: ancestorLabel(up - down, sexOf(via)), sex: sexOf(via) });
    }
    const via = b.path[down - up];
    return found(childLabel(down - up, sex), { label: cousinLabel(up, sexOf(via)), sex: sexOf(via) });
  }
  return null;
}

/** Conjoints attestés : mariage, divorce ou union libre. Avoir un enfant ensemble ne suffit pas. */
function unions(m: Model, id: number): Union[] {
  return m.families.flatMap(f => {
    const other = f.parent1 === id ? f.parent2 : f.parent2 === id ? f.parent1 : null;
    if (!other || !(f.mariage || f.divorce || f.union_libre)) return [];
    const sex = m.byId.get(other)!.sex;
    const label = f.divorce ? by(sex, 'ex-époux', 'ex-épouse') : f.union_libre ? by(sex, 'compagnon', 'compagne') : by(sex, 'époux', 'épouse');
    return [{ id: other, label, married: !f.divorce && !f.union_libre }];
  });
}

/** `owner` absent : lien direct (« Votre oncle ») ; sinon par le conjoint (« Oncle de votre époux »). */
function phrase(b: Blood, owner?: string): string {
  if (!owner) return (b.of ? `${cap(b.label)} de votre ${b.of.label}` : `Votre ${b.label}`) + b.suffix;
  return cap(b.label) + (b.of ? ` ${deThe(b.of.label, b.of.sex)}` : '') + ` de votre ${owner}` + b.suffix;
}

function viaSpouse(b: Blood, u: Union): string {
  if (u.married && !b.suffix && !b.of) {
    if (b.label === 'père' || b.label === 'frère') return `Votre beau-${b.label}`;
    if (b.label === 'mère' || b.label === 'sœur') return `Votre belle-${b.label}`;
  }
  return phrase(b, u.label);
}

/** Lien de `other` pour `me`, ou null si l'arbre n'en prouve aucun. */
export function kinship(m: Model, me: number, other: number): Kin | null {
  if (!m.byId.has(me) || !m.byId.has(other)) return null;
  if (me === other) return { text: 'Vous', path: [me] };
  const direct = blood(m, me, other);
  if (direct) return { text: phrase(direct), path: direct.path };

  const mine = unions(m, me), theirs = unions(m, other);
  const own = mine.find(u => u.id === other);
  if (own) return { text: `Votre ${own.label}`, path: [me, other] };

  /** Conjoint d'un parent : le parent le plus proche l'emporte. */
  const inLaws = (from: number, owner?: Union) => theirs
    .map(u => ({ u, b: blood(m, from, u.id) }))
    .filter((x): x is { u: Union; b: Blood } => !!x.b?.path && x.b.path.length > 1)
    .sort((x, y) => x.b.path.length - y.b.path.length)
    .map(({ u, b }) => {
      const label = unions(m, u.id).find(x => x.id === other)!.label;
      const kin = phrase(b, owner?.label);
      if (!owner && !b.of && b.path.length === 3 && /^(frère|sœur)$/.test(b.label) && /^épou/.test(label)) return { text: `Votre ${by(m.byId.get(other)!.sex, 'beau-frère', 'belle-sœur')}`, path: [...b.path, other] };
      const text = kin.startsWith('Votre ') ? `${cap(label)} de votre ${kin.slice(6)}` : `${cap(label)} ${deName(m.byId.get(u.id)!.short)}, ${kin[0].toLowerCase() + kin.slice(1)}`;
      return { text, path: [...b.path, other] };
    })[0];

  const married = inLaws(me);
  if (married) return married;
  for (const u of mine) {
    const b = blood(m, u.id, other);
    if (b) return { text: viaSpouse(b, u), path: [me, ...b.path] };
  }
  for (const u of mine) {
    const k = inLaws(u.id, u);
    if (k) return { ...k, path: [me, ...k.path] };
  }
  return null;
}

/** « Votre père », vu par Jeanne, devient « Père de Jeanne » ; « Époux de votre tante », « Époux de la tante de Jeanne ». */
function named(m: Model, from: number, p: Person): string {
  const text = kinship(m, from, p.id)?.text ?? '', whose = ' ' + deName(m.byId.get(from)!.short);
  if (from === p.id) return '';
  const direct = text.match(/^Votre ([^,(]+)(.*)$/);
  if (direct) return cap(direct[1].trim()) + whose + (direct[2].startsWith('(') ? ' ' : '') + direct[2];
  return text.replace(/de votre ([^,(]+?)(?= \(|,|$)/, (_, label: string) => deThe(label, /(mère|sœur|fille|tante|nièce|cousine|épouse|compagne)/.test(label) ? 'F' : 'M') + whose);
}

/** Ligne de rôle d'une fiche : le lien avec la personne choisie, sinon avec la n° 1 ; un rôle écrit à la main passe avant le calcul de la n° 1. */
export function roleFor(m: Model, me: number | null, p: Person): string {
  return (me && kinship(m, me, p.id)?.text) || p.role || (m.byId.has(ROOT) ? named(m, ROOT, p) : '');
}

/** « Paternelle » et « maternelle » ne sont justes que pour la personne n° 1 et sa fratrie. */
export function branchLabels(m: Model, me: number | null): Record<Branch, string> {
  const { father, mother } = parentsOf(m.people.map(p => ({ id: p.id, sexe: p.sex })), m.families, ROOT);
  const inside = !me || me === ROOT || m.families.some(f => !f.adoption && f.enfants.includes(ROOT) && f.enfants.includes(me));
  const side = (id: number | null | undefined, fallback: string) => (id ? 'Côté ' + deName(m.byId.get(id)!.short) : fallback);
  const mate = m.families.filter(f => f.parent1 === ROOT || f.parent2 === ROOT).map(f => (f.parent1 === ROOT ? f.parent2 : f.parent1)).find(Boolean);
  return {
    core: 'Famille proche',
    pat: inside ? 'Branche paternelle' : side(father, 'Branche paternelle'),
    mat: inside ? 'Branche maternelle' : side(mother, 'Branche maternelle'),
    conj: side(mate, 'Belle-famille'),
    other: 'Entourage et pistes',
  };
}

const SHORT_LABEL: Partial<Record<string, string>> = { 'Famille proche': 'Proches', 'Branche paternelle': 'Paternelle', 'Branche maternelle': 'Maternelle' };
/** Forme courte, pour les filtres et la légende. */
export const branchShort = (m: Model, me: number | null, b: Branch) => { const l = branchLabels(m, me)[b]; return SHORT_LABEL[l] ?? l; };
