// Met le site en ligne sur Vercel, d'un seul geste. Guide : docs/vercel.md.
//   npm run publier                  vérifie, prépare vos données, compile ici, puis envoie
//   npm run publier -- --exemple     met en ligne la famille inventée, pour essayer
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { APP, dataFolder } from './donnees.mjs';

/** Ce qui manque avant de publier, en clair ; `null` si tout est prêt. */
export function missing({ mine, linked, example }) {
  if (!linked) return 'Le dossier n’est pas encore relié à Vercel. Lancez « vercel link » (docs/vercel.md, étape 3).';
  if (!mine && !example) return 'Pas encore de dossier donnees/ : c’est la famille inventée qui partirait en ligne.\nLancez « npm run nouveau », ou « npm run publier -- --exemple » pour un essai.';
  if (mine && example) return 'Vous avez déjà vos données : « --exemple » ne sert qu’à essayer, avant de les saisir.';
  return null;
}

/** Les étapes, dans l'ordre ; la première qui échoue arrête tout, et rien n'est envoyé. */
export const steps = ({ carnet }) => [
  ...(carnet ? [['Carnet des proches', 'npm', ['run', '-s', 'carnet', '--', 'verifier']]] : []),
  ['Préparation des données', 'npm', ['run', '-s', 'import']],
  ['Réglages du projet', 'vercel', ['pull', '--yes', '--environment=production']],
  ['Compilation', 'vercel', ['build', '--prod']],
  ['Envoi', 'vercel', ['deploy', '--prebuilt', '--prod']],
];

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const why = missing({ mine: dataFolder() !== join(APP, 'exemple'), linked: existsSync(join(APP, '.vercel', 'project.json')), example: process.argv.includes('--exemple') });
  if (why) { console.error(why); process.exit(1); }
  for (const [title, command, args] of steps({ carnet: existsSync(join(APP, '.vercel', '.env.carnet')) })) {
    console.log(`\n— ${title}`);
    const r = spawnSync(command, args, { cwd: APP, stdio: 'inherit', shell: process.platform === 'win32' });
    if (r.status === 0) continue;
    if (r.error?.code === 'ENOENT') console.error(`« ${command} » est introuvable. Installez-le : npm install -g vercel`);
    else if (title === 'Carnet des proches') console.error('Il reste des notes, des fiches ou des photos à relire : npm run carnet');
    console.error('\nArrêt : rien n’a été mis en ligne.');
    process.exit(1);
  }
  console.log('\nC’est en ligne.');
}
