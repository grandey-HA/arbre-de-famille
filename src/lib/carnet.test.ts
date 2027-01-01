import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NewCard } from './added';
import { carnet, fitInside, squareCrop } from './carnet';
import { comptes } from './comptes';
import { MOT, fakeSite } from './essai';

let site: ReturnType<typeof fakeSite>;
beforeEach(async () => { site = fakeSite(); await site.as(1, 'Camille Tilleul'); });
afterEach(() => vi.unstubAllGlobals());

describe('carnet côté appli', () => {
  it('charge, ajoute, corrige et retire une note', async () => {
    await carnet.load();
    expect(carnet.state().ready).toBe(true);
    const note = await carnet.addNote(13, 'Il avait un vélo.');
    expect(carnet.notesOf(13)).toEqual([note]);
    expect(carnet.mine(note)).toBe(true);
    await carnet.editNote(note.id, 'Un vélo.');
    expect(carnet.notesOf(13)[0].texte).toBe('Un vélo.');
    await carnet.removeNote(note.id);
    expect(carnet.notesOf(13)).toEqual([]);
  });

  it('laisse corriger ses notes depuis un autre appareil, mais pas celles d’un autre', async () => {
    const note = await carnet.addNote(13, 'Il avait un vélo.');
    site.forget(); // autre appareil
    await comptes.load();
    expect(carnet.mine(note)).toBe(false);
    await comptes.signIn(1, MOT);
    expect(carnet.mine(note)).toBe(true);
    await carnet.editNote(note.id, 'Un vélo.');
    await site.as(4, 'Marc Tilleul');
    expect(carnet.mine(note)).toBe(false);
    await expect(carnet.removeNote(note.id)).rejects.toThrow('Seule la personne');
  });

  it('s’aperçoit que la session est finie quand le serveur refuse', async () => {
    site.forget();
    await expect(carnet.addNote(13, 'x')).rejects.toThrow('Connectez-vous');
    await vi.waitFor(() => expect(comptes.state().moi).toBeNull());
  });

  it('dit pourquoi quand le serveur refuse', async () => {
    await carnet.load();
    await expect(carnet.addNote(13, '   ')).rejects.toThrow('La note est vide.');
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('réseau')));
    await expect(carnet.addNote(13, 'x')).rejects.toThrow('Pas de connexion');
    await carnet.load();
    expect(carnet.state().error).toContain('Pas de connexion');
  });

  it('montre le portrait seulement après l’accord de Camille', async () => {
    await carnet.load();
    const jpeg = new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])]);
    const photo = await carnet.sendPhoto(13, { photo: jpeg, vignette: jpeg, legende: '' });
    expect(carnet.portraitOf(13)).toBeNull();
    expect(carnet.photosOf(13).map(p => p.statut)).toEqual(['attente']);
    await site.server.publish(photo.id);
    await carnet.load();
    expect(carnet.portraitOf(13)).toBe(`/api/photos?id=${photo.id}&v=vignette`);
  });
});

describe('fiches ajoutées côté appli', () => {
  const card: NewCard = { de: 97, lien: 'enfant', cote: 'droite', avec: null, communs: false, prenom: 'Zoé', nom: 'Tilleul', sexe: 'F', naissance: '2045', naissance_lieu: '', deces: '', deces_lieu: '', union: 'marie', mariage: '', mariage_lieu: '' };

  it('ajoute, corrige et retire une fiche', async () => {
    await carnet.load();
    const f = await carnet.addCard(card);
    expect(carnet.state().fiches).toEqual([f]);
    expect(carnet.cardOf(f.personne)).toBe(f);
    expect(carnet.mine(f)).toBe(true);
    await carnet.editCard(f.id, { ...card, prenom: 'Zoélie' });
    expect(carnet.cardOf(f.personne)!.prenom).toBe('Zoélie');
    await carnet.removeCard(f.id);
    expect(carnet.state().fiches).toEqual([]);
  });

  it('garde la même liste quand rien n’a changé, pour ne pas redessiner l’arbre', async () => {
    await carnet.addCard(card);
    await carnet.load();
    const before = carnet.state().fiches;
    await carnet.load();
    expect(carnet.state().fiches).toBe(before);
  });
});

describe('recadrage du visage', () => {
  it('réduit une grande photo sans la déformer ni l’agrandir', () => {
    expect(fitInside(4000, 3000, 2000)).toEqual({ w: 2000, h: 1500 });
    expect(fitInside(800, 600, 2000)).toEqual({ w: 800, h: 600 });
  });
  it('garde toujours le carré dans la photo', () => {
    expect(squareCrop(1000, 600, { x: 0.5, y: 0.5, zoom: 1 })).toEqual({ sx: 200, sy: 0, size: 600 });
    expect(squareCrop(1000, 600, { x: 0, y: 1, zoom: 2 })).toEqual({ sx: 0, sy: 300, size: 300 });
  });
});
