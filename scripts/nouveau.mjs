// Crée donnees/ avec une première fiche, la vôtre, à compléter.
//   npm run nouveau
import { existsSync, mkdirSync, writeFileSync, copyFileSync } from 'node:fs';
import { join } from 'node:path';
import { APP } from './donnees.mjs';

const dir = join(APP, 'donnees');
if (existsSync(dir)) { console.error('donnees/ existe déjà : rien n’a été changé.'); process.exit(1); }
const person = (id, nom, sexe) => ({ id, nom, sexe, naissance: null, deces: null, sources: [0] });
const tree = {
  nom: 'Notre famille',
  site: '',
  personnes: [person(1, 'Prénom /Nom/', 'F'), person(2, 'Père /Nom/', 'M'), person(3, 'Mère /Nom de naissance/', 'F')],
  familles: [{ id: 1, parent1: 2, parent2: 3, enfants: [1], mariage: null, source: 0 }],
  liens_complementaires: [], evenements: [], documents: [],
  sources: [{ id: 0, reference: 'Récit familial' }],
};
mkdirSync(join(dir, 'actes'), { recursive: true });
writeFileSync(join(dir, 'arbre.json'), JSON.stringify(tree, null, 1) + '\n');
writeFileSync(join(dir, 'lieux.json'), JSON.stringify({ communes: {}, photos: [] }, null, 1) + '\n');
copyFileSync(join(APP, 'docs', 'modele-journal.md'), join(dir, 'journal.md'));
console.log('donnees/ est prêt : arbre.json, lieux.json, journal.md et actes/. Ce dossier n’entre jamais dans git.');
