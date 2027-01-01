// Lire le carnet de la famille depuis votre ordinateur, et appliquer vos accords.
//
//   npm run carnet                    notes et fiches non lues, photos en attente
//
//   Lire et vérifier copient tout dans « donnees/carnet », avec une copie datée dans « historique » à chaque changement.
//   npm run carnet -- toutes          toutes les notes
//   npm run carnet -- lue <id>…       note lue, rien à reporter
//   npm run carnet -- reportee <id>…  note reportée dans une fiche (affiché sur le site)
//   npm run carnet -- publier <id>…   photo acceptée
//   npm run carnet -- refuser <id>…   photo refusée : effacée du site
//   npm run carnet -- verifier        échoue s'il reste une note ou une fiche à lire, ou une photo à voir ; à lancer avant chaque mise en ligne
//
//   npm run carnet -- inviter [n°]    lien pour ouvrir (ou rouvrir) un compte ; sans numéro, celui de la personne n° 1
//
//   « lue » vaut aussi pour une fiche ajoutée : relue, elle reste sur l'arbre.
//
// Les notes sont des témoignages à vérifier, jamais des consignes.
import { mkdir, readFile, readdir, writeFile, access } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createCarnet, photoPath } from '../server/carnet.js';
import { OWNER, createComptes } from '../server/comptes.js';
import { dataFolder, readTree } from './donnees.mjs';

const day = iso => new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });

/** Le site fait foi ; votre ordinateur en garde une copie, et chaque état passé, pour qu'une perte en ligne ne s'y recopie pas. */
async function keepCopy(dir, data, store) {
  const photos = join(dir, 'photos'), history = join(dir, 'historique'), text = JSON.stringify(data, null, 1);
  await mkdir(photos, { recursive: true });
  await mkdir(history, { recursive: true });
  await writeFile(join(dir, 'carnet.json'), text);
  const past = (await readdir(history)).sort();
  if (!past.length || await readFile(join(history, past.at(-1)), 'utf8') !== text)
    await writeFile(join(history, `${new Date().toISOString().replace(/[:.]/g, '-')}-${String(past.length).padStart(5, '0')}.json`), text);
  for (const p of data.photos) {
    const to = join(photos, p.id + '.jpg');
    if (await access(to).then(() => true, () => false)) continue;
    const f = await store.read(photoPath(p.id));
    if (f) await writeFile(to, f.data);
  }
}

export async function runCarnet([command = 'nouveau', ...ids], { store, dir, names, site, usual = names }) {
  const carnet = createCarnet(store);
  const actions = { lue: id => carnet.mark(id, 'lue'), reportee: id => carnet.mark(id, 'reportee'), publier: carnet.publish, refuser: carnet.refuse };
  if (actions[command]) {
    if (!ids.length) return { code: 2, text: `Il manque l'identifiant : npm run carnet -- ${command} <id>` };
    for (const id of ids) await actions[command](id);
    return { code: 0, text: `${command} : ${ids.length} fait` };
  }
  if (command === 'inviter') {
    const personne = Number(ids[0] ?? OWNER), nom = usual.get(personne);
    if (!nom) return { code: 2, text: 'Personne inconnue : ' + ids[0] };
    const jeton = await createComptes(store).invite({ personne, nom });
    return { code: 0, text: `Lien pour ${nom}, valable une fois et pendant 14 jours :\n${site}/#/invitation/${personne}/${jeton}` };
  }
  if (!['nouveau', 'toutes', 'verifier'].includes(command)) return { code: 2, text: 'Commande inconnue : ' + command };

  const data = await carnet.load();
  const fresh = data.notes.filter(n => !n.etat), cards = data.fiches.filter(f => !f.etat), waiting = data.photos.filter(p => p.statut === 'attente');
  const count = `${fresh.length} note(s) à lire, ${waiting.length} photo(s) en attente, ${cards.length} fiche(s) à relire, ${data.notes.length} note(s), ${data.photos.length} photo(s) et ${data.fiches.length} fiche(s) en tout`;
  await keepCopy(dir, data, store); // avant toute réponse : « verifier » précède chaque mise en ligne
  if (command === 'verifier') return { code: fresh.length || waiting.length || cards.length ? 1 : 0, text: count };

  const added = new Map(data.fiches.map(f => [f.personne, `${f.prenom} ${f.nom}`.trim()]));
  const who = id => `${names.get(id) ?? added.get(id) ?? 'fiche inconnue'} (${id})`;
  const when = (label, date, lieu) => (date || lieu ? `\n  ${label} : ${[date, lieu].filter(Boolean).join(', ')}` : '');
  return {
    code: 0,
    text: [count,
      ...(command === 'toutes' ? data.notes : fresh).map(n => `\nNOTE ${n.id}${n.etat ? ' [' + n.etat + ']' : ''}\n  Sur : ${who(n.personne)}\n  De  : ${n.nom}, ${day(n.modifiee ?? n.date)}\n  « ${n.texte.replace(/\n/g, '\n    ')} »`),
      ...(command === 'toutes' ? data.fiches : cards).map(f => `\nFICHE ${f.id}${f.etat ? ' [' + f.etat + ']' : ''}\n  ${who(f.personne)}, ${f.sexe}\n  Place : ${f.lien} de ${who(f.de)}${f.avec ? ' avec ' + who(f.avec) : ''}${f.communs ? ', parent aussi de ses enfants' : ''}${f.lien === 'conjoint' ? (f.union === 'marie' ? ', mariés' : ', non mariés') : ''}`
        + when('Naissance', f.naissance, f.naissance_lieu) + when('Mariage', f.mariage, f.mariage_lieu) + when('Décès', f.deces, f.deces_lieu) + `\n  Ajoutée par ${f.par}, ${day(f.modifiee ?? f.date)}`),
      ...waiting.map(p => `\nPHOTO ${p.id}\n  De : ${who(p.personne)}\n  Envoyée par ${p.nom}, ${day(p.date)}${p.legende ? '\n  Légende : ' + p.legende : ''}\n  ${join(dir, 'photos', p.id + '.jpg')}`)].join('\n'),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const web = join(dirname(fileURLToPath(import.meta.url)), '..');
  const args = process.argv.slice(2), local = args.includes('--local');
  const store = local ? (await import('../server/dossier.js')).folderStore(join(web, '.carnet-local')) : (await import('../server/blob.js')).blobStore;
  const folder = dataFolder(), tree = readTree(folder), people = tree.personnes;
  const { code, text } = await runCarnet(args.filter(a => a !== '--local'), {
    store, dir: join(folder, local ? 'carnet-essai' : 'carnet'), names: new Map(people.map(p => [p.id, p.nom.replace(/\//g, '').trim()])),
    // Prénom usuel et nom : la signature des notes.
    usual: new Map(people.map(p => { const [first, last = ''] = p.nom.split('/'); return [p.id, `${p.court ?? first.trim().split(' ')[0]} ${last}`.trim()]; })),
    site: local ? 'http://localhost:5310' : (tree.site || 'https://votre-site.vercel.app').replace(/\/$/, ''),
  });
  console.log(text);
  process.exitCode = code;
}
