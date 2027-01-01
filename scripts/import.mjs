// Prépare public/archive/ (jamais dans git) à partir de vos données : vérifie tout, convertit les actes en images zoomables, écrit le GEDCOM.
//   npm run import                 donnees/ si elle existe, sinon la famille inventée d'exemple/
//   ARBRE_DONNEES=/chemin npm run import
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { extname, join, relative } from 'node:path';
import sharp from 'sharp';
import { APP, check, dataFolder, readJson, readTree } from './donnees.mjs';
import { toGedcom } from './gedcom.mjs';

const dir = dataFolder(), tree = readTree(dir), places = existsSync(join(dir, 'lieux.json')) ? readJson(join(dir, 'lieux.json')) : {};
const lieux = { communes: places.communes ?? {}, photos: places.photos ?? [] };
console.log('Données :', relative(APP, dir) || dir);

const errors = check(tree);
for (const d of tree.documents) if (!existsSync(join(dir, 'actes', d.fichier))) errors.push(`document ${d.id} : fichier absent, actes/${d.fichier}`);
for (const p of lieux.photos) if (!existsSync(join(dir, 'lieux', p.fichier))) errors.push(`photo ${p.id} : fichier absent, lieux/${p.fichier}`);
if (errors.length) {
  console.error(`\n${errors.length} point(s) à corriger, rien n’a été changé :\n  ` + errors.join('\n  '));
  process.exit(1);
}

const out = join(APP, 'public', 'archive');
rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, 'docs'), { recursive: true });
mkdirSync(join(out, 'lieux'), { recursive: true });

/** Image tournée dans le bon sens, réduite si besoin ; sharp n'écrit ni position GPS ni nom d'appareil. */
const webp = (from, to, width, quality) => sharp(from, { limitInputPixels: false }).rotate().resize({ width, withoutEnlargement: true }).webp({ quality }).toFile(to);

const manifest = {};
for (const doc of tree.documents) {
  const file = join(dir, 'actes', doc.fichier), ext = extname(file).toLowerCase(), to = join(out, 'docs', doc.id), url = '/archive/docs/' + doc.id;
  mkdirSync(to);
  copyFileSync(file, join(to, 'original' + ext));
  const pages = [];
  for (const n of doc.pages ?? [1]) {
    // Les PDF demandent poppler : brew install poppler, ou apt install poppler-utils.
    const image = ext === '.pdf' ? execFileSync('pdftoppm', ['-f', n, '-l', n, '-r', '220', '-png', '-singlefile', file], { maxBuffer: 1 << 30 }) : file;
    const big = await webp(image, join(to, `p${n}.webp`), 2600, 82);
    await webp(image, join(to, `t${n}.webp`), 520, 72);
    pages.push({ src: `${url}/p${n}.webp`, thumb: `${url}/t${n}.webp`, w: big.width, h: big.height });
  }
  manifest[doc.id] = { pages, original: `${url}/original${ext}` };
}
for (const p of lieux.photos) {
  const { width, height } = await webp(join(dir, 'lieux', p.fichier), join(out, 'lieux', p.id + '.webp'), 1280, 80);
  Object.assign(p, { w: width, h: height });
}

writeFileSync(join(out, 'genealogie.json'), JSON.stringify(tree));
writeFileSync(join(out, 'manifest.json'), JSON.stringify(manifest));
writeFileSync(join(out, 'lieux.json'), JSON.stringify(lieux));
writeFileSync(join(out, 'arbre.ged'), toGedcom(tree));

const towns = new Set([...tree.personnes.flatMap(p => [p.naissance?.lieu, p.deces?.lieu]), ...tree.familles.map(f => f.mariage?.lieu)].filter(Boolean).map(l => l.split(',')[0].replace(/ \d+er?$/, '').trim()));
const lost = [...towns].filter(t => !lieux.communes[t]);
console.log(`${tree.personnes.length} personnes, ${tree.familles.length} familles, ${tree.documents.length} actes.`);
if (lost.length) console.log(`Sans place sur la carte : ${lost.join(', ')}. Lancez « npm run lieux ».`);
