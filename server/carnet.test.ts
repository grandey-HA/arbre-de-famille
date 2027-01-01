import { beforeEach, describe, expect, it } from 'vitest';
import { createCarnet, memoryStore } from './carnet.js';

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5, 6, 7, 8]);
const url = (q = '') => 'https://exemple.test/api/x' + q;
const MARC = { personne: 4, nom: 'Marc Tilleul', admin: false }, CAMILLE = { personne: 1, nom: 'Camille Tilleul', admin: true };
/** Compte connecté, ici donné par un en-tête ; en vrai, par le cookie signé (comptes.test.ts). */
const who = async (req: Request) => [MARC, CAMILLE].find(a => a.personne === Number(req.headers.get('x-compte'))) ?? null;
const json = (method: string, body: unknown, compte = 4) => new Request(url(), { method, body: JSON.stringify(body), headers: { 'content-type': 'application/json', 'x-compte': String(compte) } });
const photoForm = (extra: Record<string, string | Blob> = {}, compte = 4) => {
  const f = new FormData();
  for (const [k, v] of Object.entries({ personne: '13', legende: 'Vers 1930', photo: new Blob([JPEG]), vignette: new Blob([JPEG]), ...extra })) f.set(k, v);
  return new Request(url(), { method: 'POST', body: f, headers: { 'x-compte': String(compte) } });
};

let store: ReturnType<typeof memoryStore>, c: ReturnType<typeof createCarnet>;
beforeEach(() => { store = memoryStore(); c = createCarnet(store, who); });
const list = async () => (await c.notes(new Request(url()))).json();
const add = async (o = {}, compte = 4) => c.notes(json('POST', { personne: 13, texte: 'Il avait un vélo.', ...o }, compte));

describe('notes partagées', () => {
  it('commence vide', async () => {
    expect(await list()).toEqual({ notes: [], photos: [], fiches: [] });
  });

  it('garde une note signée et datée, visible par tous', async () => {
    const r = await add();
    expect(r.status).toBe(201);
    const { note } = await r.json();
    expect(note).toMatchObject({ personne: 13, texte: 'Il avait un vélo.', auteur: 4, nom: 'Marc Tilleul' });
    expect(Date.parse(note.date)).toBeGreaterThan(0);
    expect((await list()).notes).toEqual([note]);
  });

  it('signe avec le compte connecté, quoi que dise l’appareil', async () => {
    expect((await (await add({ auteur: 1, nom: 'Camille Tilleul' })).json()).note).toMatchObject({ auteur: 4, nom: 'Marc Tilleul' });
  });

  it('se lit sans compte, mais demande un compte pour écrire', async () => {
    const { note } = await (await add()).json();
    expect((await c.notes(new Request(url()))).status).toBe(200);
    expect((await add({}, 0)).status).toBe(401);
    expect((await c.notes(json('PATCH', { id: note.id, texte: 'x' }, 0))).status).toBe(401);
    expect((await c.notes(json('DELETE', { id: note.id }, 0))).status).toBe(401);
    expect((await c.photos(photoForm({}, 0))).status).toBe(401);
    expect((await createCarnet(store).notes(json('POST', { personne: 13, texte: 'x' }))).status, 'sans comptes branchés, tout est fermé').toBe(401);
    expect((await list()).notes).toEqual([note]);
  });

  it('refuse une note vide, trop longue ou sans personne', async () => {
    for (const bad of [{ texte: '  ' }, { texte: 'a'.repeat(4001) }, { personne: 'x' }, { personne: 0 }])
      expect((await add(bad)).status, JSON.stringify(bad).slice(0, 40)).toBe(400);
    expect((await c.notes(new Request(url(), { method: 'POST', body: '{', headers: { 'x-compte': '4' } }))).status).toBe(400);
    expect((await list()).notes).toEqual([]);
  });

  it('laisse seulement l’auteur corriger ou retirer sa note', async () => {
    const { note } = await (await add()).json();
    expect((await c.notes(json('PATCH', { id: note.id, texte: 'x' }, 1))).status).toBe(403);
    expect((await c.notes(json('DELETE', { id: note.id }, 1))).status).toBe(403);
    const r = await c.notes(json('PATCH', { id: note.id, texte: 'Un vélo rouge.' }));
    expect((await r.json()).note.texte).toBe('Un vélo rouge.');
    expect((await c.notes(json('DELETE', { id: note.id }))).status).toBe(200);
    expect((await list()).notes).toEqual([]);
    expect((await c.notes(json('DELETE', { id: note.id }))).status).toBe(404);
  });

  it('redevient non lue quand l’auteur la corrige', async () => {
    const { note } = await (await add()).json();
    await c.mark(note.id, 'lue');
    expect((await list()).notes[0].etat).toBe('lue');
    await c.notes(json('PATCH', { id: note.id, texte: 'Autre chose.' }));
    expect((await list()).notes[0].etat).toBeUndefined();
  });

  it('ne perd rien quand plusieurs proches écrivent en même temps', async () => {
    const all = await Promise.all([1, 2, 3, 4, 5, 6].map(n => add({ texte: 'Note ' + n })));
    expect(all.map(r => r.status)).toEqual(Array(6).fill(201));
    expect((await list()).notes).toHaveLength(6);
  });
});

describe('photos', () => {
  const image = (id: string, v = '') => c.photos(new Request(url(`?id=${id}${v}`)));

  it('reste en attente et invisible jusqu’à l’accord de Camille', async () => {
    const r = await c.photos(photoForm());
    expect(r.status).toBe(201);
    const { photo } = await r.json();
    expect(photo).toMatchObject({ personne: 13, nom: 'Marc Tilleul', legende: 'Vers 1930', statut: 'attente' });
    expect((await list()).photos).toEqual([photo]);
    expect((await image(photo.id)).status).toBe(404);

    await c.publish(photo.id);
    const ok = await image(photo.id);
    expect(ok.status).toBe(200);
    expect(ok.headers.get('content-type')).toBe('image/jpeg');
    expect(ok.headers.get('cache-control')).toContain('private');
    expect(new Uint8Array(await ok.arrayBuffer())).toEqual(JPEG);
    expect((await image(photo.id, '&v=vignette')).status).toBe(200);
  });

  it('n’accepte que de vraies images JPEG de taille raisonnable', async () => {
    expect((await c.photos(photoForm({ photo: new Blob(['<script>']) }))).status).toBe(400);
    expect((await c.photos(photoForm({ vignette: new Blob(['x']) }))).status).toBe(400);
    const big = new Uint8Array(4_100_000); big.set(JPEG);
    expect((await c.photos(photoForm({ photo: new Blob([big]) }))).status).toBe(413);
    expect((await list()).photos).toEqual([]);
  });

  it('efface aussi les fichiers d’une photo retirée ou refusée', async () => {
    const { photo } = await (await c.photos(photoForm())).json();
    expect(store.files.size).toBe(3);
    expect((await c.photos(json('DELETE', { id: photo.id }, 1))).status).toBe(403);
    expect((await c.photos(json('DELETE', { id: photo.id }))).status).toBe(200);
    expect([...store.files.keys()]).toEqual(['carnet.json']);
    const other = await (await c.photos(photoForm())).json();
    await c.refuse(other.photo.id);
    expect([...store.files.keys()]).toEqual(['carnet.json']);
  });

  it('ne sert aucun autre fichier du stockage', async () => {
    await add();
    for (const id of ['', 'carnet.json', '../carnet', 'inconnu']) expect((await image(encodeURIComponent(id))).status).toBe(404);
  });
});

describe('fiches ajoutées', () => {
  const card = { de: 97, lien: 'enfant', prenom: 'Zoé', nom: 'Tilleul', sexe: 'F' };
  const send = (method: string, o: object, compte = 1) => c.fiches(json(method, o, compte));
  const create = (o = {}, compte = 1) => send('POST', { fiche: { ...card, ...o } }, compte);

  it('garde une fiche, lui donne un numéro à part et la montre à tous', async () => {
    const r = await create({ naissance: '12 MAR 2045', naissance_lieu: ' Angers, Maine-et-Loire ' });
    expect(r.status).toBe(201);
    const { fiche } = await r.json();
    expect(fiche).toMatchObject({ ...card, personne: 10001, naissance: '12 MAR 2045', naissance_lieu: 'Angers, Maine-et-Loire', avec: null, par: 'Camille Tilleul', auteur: 1 });
    expect((await list()).fiches).toEqual([fiche]);
  });

  it('ne redonne jamais le numéro d’une fiche supprimée', async () => {
    const { fiche } = await (await create()).json();
    expect((await send('DELETE', { id: fiche.id })).status).toBe(200);
    expect((await (await create()).json()).fiche.personne).toBe(10002);
  });

  it('refuse un prénom vide, un lien, un sexe ou une date inconnus', async () => {
    for (const bad of [{ prenom: ' ' }, { lien: 'voisin' }, { sexe: 'X' }, { naissance: '12 mars 2045' }, { deces: 'MAR' }, { de: 0 }, { avec: 'x' }])
      expect((await create(bad)).status, JSON.stringify(bad)).toBe(400);
    expect((await send('POST', {})).status).toBe(400);
    expect((await list()).fiches).toEqual([]);
  });

  it('réserve l’ajout à Camille', async () => {
    expect((await create({}, 4)).status).toBe(403);
    expect((await create({}, 0)).status).toBe(401);
    const { fiche } = await (await create()).json();
    expect((await send('PATCH', { id: fiche.id, fiche: card }, 4)).status).toBe(403);
    expect((await send('DELETE', { id: fiche.id }, 4)).status).toBe(403);
  });

  it('retire la barre oblique, qui sépare prénom et nom dans l’archive', async () => {
    expect((await (await create({ prenom: 'Zoé/Anna', nom: '/Tilleul/' })).json()).fiche).toMatchObject({ prenom: 'Zoé Anna', nom: 'Tilleul' });
  });

  it('corrige l’état civil sans déplacer la fiche, et la remet à lire', async () => {
    const { fiche } = await (await create()).json();
    await c.mark(fiche.id, 'lue');
    const r = await (await send('PATCH', { id: fiche.id, fiche: { ...card, prenom: 'Zoélie', de: 4, lien: 'parent' } })).json();
    expect(r.fiche).toMatchObject({ prenom: 'Zoélie', de: 97, lien: 'enfant', personne: 10001 });
    expect(r.fiche.etat).toBeUndefined();
  });

  it('garde une fiche tant que d’autres, une note ou une photo y sont accrochées', async () => {
    const a = await (await create()).json();
    const b = await (await create({ de: a.fiche.personne, prenom: 'Léo' })).json();
    expect((await send('DELETE', { id: a.fiche.id })).status).toBe(409);
    await send('DELETE', { id: b.fiche.id });
    const n = await (await add({ personne: a.fiche.personne })).json();
    expect((await send('DELETE', { id: a.fiche.id })).status).toBe(409);
    await c.notes(json('DELETE', { id: n.note.id }));
    expect((await send('DELETE', { id: a.fiche.id })).status).toBe(200);
  });

  it('lit un carnet écrit avant l’arrivée des fiches', async () => {
    await store.write('carnet.json', new TextEncoder().encode('{"version":1,"notes":[],"photos":[]}'), 'application/json', undefined);
    expect((await list()).fiches).toEqual([]);
    expect((await create()).status).toBe(201);
  });
});
