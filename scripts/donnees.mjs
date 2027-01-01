// Où sont les données, et ce qui doit être vrai avant de les publier. Format : docs/donnees.md.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** Vos données (`donnees/`, jamais dans git), sinon la famille inventée d'`exemple/`. */
export function dataFolder() {
  const mine = process.env.ARBRE_DONNEES ? resolve(process.env.ARBRE_DONNEES) : join(APP, 'donnees');
  if (existsSync(join(mine, 'arbre.json'))) return mine;
  if (process.env.ARBRE_DONNEES) throw new Error(`Pas de arbre.json dans ${mine}`);
  return join(APP, 'exemple');
}

export const readJson = file => JSON.parse(readFileSync(file, 'utf8'));
const LISTS = ['personnes', 'familles', 'liens_complementaires', 'sources', 'evenements', 'documents'];
export const readTree = dir => { const d = readJson(join(dir, 'arbre.json')); for (const k of LISTS) d[k] ??= []; return d; };

const DATE = /^((ABT|BEF|AFT|EST|CAL) )?((\d{1,2} )?(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC) )?\d{4}$/;
const TYPES = ['naissance', 'mariage', 'deces', 'recensement', 'metier', 'adoption', 'divorce'];

/** Liste des erreurs, en clair ; vide si tout se tient. */
export function check(d) {
  const out = [], people = new Set(d.personnes.map(p => p.id)), sources = new Set(d.sources.map(s => s.id));
  const say = (where, what) => out.push(`${where} : ${what}`);
  for (const k of ['personnes', 'familles', 'sources', 'documents']) {
    const seen = new Set();
    for (const x of d[k]) { if (seen.has(x.id)) say(k, `numéro ${x.id} utilisé deux fois`); seen.add(x.id); }
  }
  if (!d.nom) say('arbre.json', 'il manque « nom », affiché en haut de l’appli');
  if (!people.has(1)) say('personnes', 'il manque la personne n° 1, autour de qui l’arbre se construit');
  const person = (where, id) => { if (!people.has(id)) say(where, `personne ${id} inconnue`); };
  const source = (where, id) => { if (!sources.has(id)) say(where, `source ${id ?? 'absente'}${id == null ? '' : ' inconnue'}`); };
  const date = (where, v, empty = true) => { if (!(v === '' && empty) && !DATE.test(v ?? '')) say(where, `date illisible « ${v} » (attendu : 12 MAR 1954, MAR 1954, ABT 1920…)`); };
  const event = (where, e) => { if (e) { date(where, e.date_gedcom); source(where, e.source); } };

  for (const p of d.personnes) {
    const w = `personne ${p.id} (${(p.nom ?? '').replace(/\//g, '').trim()})`;
    if (!/^[^/]*\/[^/]*\/$/.test(p.nom ?? '')) say(w, 'nom attendu sous la forme « Prénoms /Nom/ »');
    if (!['M', 'F'].includes(p.sexe)) say(w, 'sexe attendu : M ou F');
    if (p.id >= 10000) say(w, 'les numéros à partir de 10000 sont réservés aux fiches ajoutées sur le site');
    event(w + ', naissance', p.naissance);
    event(w + ', décès', p.deces);
    for (const s of p.sources ?? []) source(w, s);
    if (p.notice && !p.notice_sources?.length) say(w, 'notice sans source');
    for (const s of p.notice_sources ?? []) source(w + ', notice', s);
    for (const v of p.vie ?? []) { if (!v.sources?.length) say(w, `récit sans source : « ${v.texte.slice(0, 50)}… »`); for (const s of v.sources ?? []) source(w + ', récit', s); }
  }
  for (const f of d.familles) {
    const w = `famille ${f.id}`;
    for (const i of [f.parent1, f.parent2, ...f.enfants]) if (i != null) person(w, i);
    if (f.parent1 == null && f.parent2 == null && f.enfants.length < 2) say(w, 'ni parent, ni fratrie');
    for (const i of [f.parent1, f.parent2]) if (i != null && f.enfants.includes(i)) say(w, `la personne ${i} est son propre enfant`);
    for (const i of f.probables ?? []) if (!f.enfants.includes(i)) say(w, `« probables » cite ${i}, qui n’est pas parmi les enfants`);
    source(w, f.source);
    event(w + ', mariage', f.mariage);
  }
  for (const l of d.liens_complementaires) { person('lien complémentaire', l.personne_a); person('lien complémentaire', l.personne_b); }
  for (const e of d.evenements) {
    const w = `événement « ${e.titre} »`;
    if (!TYPES.includes(e.type)) say(w, `type inconnu : ${e.type}`);
    date(w, e.date, false);
    source(w, e.source);
    for (const i of e.personnes) person(w, i);
  }
  for (const a of d.documents) {
    if (!/^[a-z0-9-]+$/.test(a.id)) say(`document ${a.id}`, 'identifiant en minuscules, chiffres et tirets');
    source(`document ${a.id}`, a.source);
  }
  return out;
}
