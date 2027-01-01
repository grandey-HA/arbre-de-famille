import { mkdtemp, readFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createCarnet, memoryStore } from '../server/carnet.js';
import { createComptes } from '../server/comptes.js';
import { runCarnet } from './carnet.mjs';

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);
const CAMILLE = { personne: 1, nom: 'Camille Tilleul', admin: true };
const NAMES = new Map([[1, 'Camille Tilleul'], [4, 'Marc Tilleul'], [13, 'Yves Marie Tilleul']]);

async function setup() {
  const store = memoryStore(), carnet = createCarnet(store, async () => CAMILLE), dir = await mkdtemp(join(tmpdir(), 'carnet-'));
  const { note } = await (await carnet.notes(new Request('https://x.test/', { method: 'POST', body: JSON.stringify({ personne: 13, texte: 'Un vélo rouge.'}) }))).json();
  const f = new FormData();
  for (const [k, v] of Object.entries({ personne: '13', photo: new Blob([JPEG]), vignette: new Blob([JPEG]) })) f.set(k, v);
  const { photo } = await (await carnet.photos(new Request('https://x.test/', { method: 'POST', body: f }))).json();
  return { store, carnet, dir, note, photo, run: (...args: string[]) => runCarnet(args, { store, dir, names: NAMES, site: 'https://site.test' }) };
}

describe('npm run carnet', () => {
  it('montre les notes non lues et les photos en attente, et les copie sur l’ordinateur', async () => {
    const { run, dir, photo } = await setup();
    const { text, code } = await run();
    expect(code).toBe(0);
    expect(text).toContain('Yves Marie Tilleul');
    expect(text).toContain('Un vélo rouge.');
    expect(text).toContain(photo.id);
    expect(JSON.parse(await readFile(join(dir, 'carnet.json'), 'utf8')).notes).toHaveLength(1);
    expect(await readdir(join(dir, 'photos'))).toEqual([photo.id + '.jpg']);
  });

  it('bloque la mise en ligne tant qu’il reste une note à lire ou une photo à voir', async () => {
    const { run, note, photo } = await setup();
    expect((await run('verifier')).code).toBe(1);
    await run('lue', note.id);
    expect((await run('verifier')).code).toBe(1);
    await run('publier', photo.id);
    expect((await run('verifier')).code).toBe(0);
  });

  it('refuse une photo, reporte une note, et signale une commande inconnue', async () => {
    const { run, carnet, note, photo } = await setup();
    await run('refuser', photo.id);
    await run('reportee', note.id);
    const d = await carnet.load();
    expect(d.photos).toEqual([]);
    expect(d.notes[0].etat).toBe('reportee');
    expect((await run('nimporte')).code).toBe(2);
    expect((await run('publier')).code).toBe(2);
  });

  it('garde sur l’ordinateur une copie datée de chaque état, même après une suppression sur le site', async () => {
    const { run, carnet, dir, note } = await setup();
    const history = async () => Promise.all((await readdir(join(dir, 'historique'))).sort().map(async f => JSON.parse(await readFile(join(dir, 'historique', f), 'utf8')).notes.length));
    await run('verifier'); // avant une mise en ligne, sans rien lister
    expect(await history()).toEqual([1]);
    await run('verifier');
    expect(await history(), 'rien de neuf : pas de doublon').toEqual([1]);
    await carnet.notes(new Request('https://x.test/', { method: 'DELETE', body: JSON.stringify({ id: note.id }) }));
    await run();
    expect(await history()).toEqual([1, 0]);
    expect(await readdir(join(dir, 'photos'))).toHaveLength(1);
  });

  it('crée le lien qui ouvre le compte de Camille, ou celui d’un proche', async () => {
    const { run, store } = await setup(), comptes = createComptes(store);
    const link = async (...args: string[]) => (await run('inviter', ...args)).text.match(/https:\/\/site\.test\/#\/invitation\/(\d+)\/([\w-]+)/)!;
    const [, personne, jeton] = await link();
    expect(personne).toBe('1');
    const r = await comptes.route(new Request('https://x.test/', { method: 'POST', body: JSON.stringify({ action: 'accepter', personne: 1, jeton, mot: 'essai-local' }) }));
    expect((await r.json()).moi).toEqual(CAMILLE);
    expect((await link('4'))[1]).toBe('4');
    expect((await run('inviter', '999')).code).toBe(2);
  });

  it('montre les fiches ajoutées et bloque la mise en ligne tant qu’elles ne sont pas lues', async () => {
    const { run, carnet, note, photo } = await setup();
    const { fiche } = await (await carnet.fiches(new Request('https://x.test/', { method: 'POST', body: JSON.stringify({ fiche: { de: 13, lien: 'fratrie', prenom: 'Zoé', nom: 'Tilleul', sexe: 'F', naissance: 'ABT 1905' } }) }))).json();
    await run('lue', note.id);
    await run('publier', photo.id);
    const { text } = await run();
    expect(text).toContain('Zoé Tilleul (10001)');
    expect(text).toContain('fratrie de Yves Marie Tilleul (13)');
    expect(text).toContain('ABT 1905');
    expect((await run('verifier')).code).toBe(1);
    await run('lue', fiche.id);
    expect((await run('verifier')).code).toBe(0);
  });
});
