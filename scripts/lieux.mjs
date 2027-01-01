// Complète lieux.json : position des communes françaises citées dans l'arbre, d'après l'API publique geo.api.gouv.fr.
// Seuls des noms de communes et de départements sont envoyés, jamais un nom de personne.
//   npm run lieux
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { dataFolder, readJson, readTree } from './donnees.mjs';

const dir = dataFolder(), file = join(dir, 'lieux.json'), d = readTree(dir);
const lieux = existsSync(file) ? readJson(file) : {};
lieux.communes ??= {};
const plain = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z]+/g, ' ').trim();
const all = new Map();
for (const l of [...d.personnes.flatMap(p => [p.naissance?.lieu, p.deces?.lieu]), ...d.familles.map(f => f.mariage?.lieu), ...d.evenements.map(e => e.lieu)]) {
  if (!l) continue;
  const [first, department = ''] = l.split(',').map(x => x.trim()), name = first.replace(/ \d+er?$/, '');
  if (!lieux.communes[name] && /france$/i.test(l)) all.set(name, department);
}
for (const [name, department] of all) {
  const r = await fetch(`https://geo.api.gouv.fr/communes?nom=${encodeURIComponent(name)}&fields=nom,centre,departement&limit=30`);
  if (!r.ok) { console.error('geo.api.gouv.fr ne répond pas :', r.status); process.exitCode = 1; break; }
  const same = (await r.json()).filter(c => plain(c.nom) === plain(name));
  const found = same.find(c => plain(c.departement.nom) === plain(department)) ?? (same.length === 1 && !department ? same[0] : null);
  if (found) { lieux.communes[name] = found.centre.coordinates.map(v => +v.toFixed(3)); console.log('✓', name, lieux.communes[name].join(', ')); }
  else console.log('?', name, department, ': à écrire à la main (commune disparue, hameau ou homonymes)');
}
writeFileSync(file, JSON.stringify(lieux, null, 1) + '\n');
