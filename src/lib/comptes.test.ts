import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { comptes, readInvitation } from './comptes';
import { MOT, fakeSite } from './essai';

let site: ReturnType<typeof fakeSite>;
beforeEach(async () => { site = fakeSite(); await comptes.load(); });
afterEach(() => vi.unstubAllGlobals());

describe('comptes côté appli', () => {
  it('ouvre un compte par invitation, se déconnecte et se reconnecte', async () => {
    expect(comptes.state()).toMatchObject({ ready: true, moi: null, comptes: [] });
    await site.as(1, 'Camille Tilleul');
    expect(comptes.state().moi).toEqual({ personne: 1, nom: 'Camille Tilleul', admin: true });
    await comptes.signOut();
    expect(comptes.state().moi).toBeNull();
    expect(comptes.has(1)).toBe(true);
    await expect(comptes.signIn(1, 'pas le bon')).rejects.toThrow('Mot de passe incorrect.');
    await comptes.signIn(1, MOT);
    expect(comptes.state().moi?.personne).toBe(1);
  });

  it('se retrouve connecté au retour sur l’appli', async () => {
    await site.as(1, 'Camille Tilleul');
    await comptes.load();
    expect(comptes.state().moi?.personne).toBe(1);
  });

  it('donne à Camille un lien que l’appli sait relire', async () => {
    await site.as(1, 'Camille Tilleul');
    const link = await comptes.invite(4, 'Marc Tilleul', 'https://exemple.test');
    expect(link).toMatch(/^https:\/\/exemple\.test\/#\/invitation\/4\//);
    const got = readInvitation(new URL(link).hash)!;
    expect(got.personne).toBe(4);
    expect(comptes.state().comptes.find(c => c.personne === 4)).toMatchObject({ actif: false });
    expect(comptes.has(4), 'pas encore de mot de passe').toBe(false);
    await comptes.accept(got.personne, got.jeton, MOT);
    expect(comptes.state().moi).toMatchObject({ personne: 4, admin: false });
  });

  it('retire un compte', async () => {
    await site.as(4, 'Marc Tilleul');
    await site.as(1, 'Camille Tilleul');
    await comptes.remove(4);
    expect(comptes.has(4)).toBe(false);
  });

  it('ne prend pas une autre adresse pour une invitation', () => {
    for (const h of ['', '#/arbre/4', '#/invitation/4', '#/invitation/x/abc', '#/invitation/0/abc']) expect(readInvitation(h), h).toBeNull();
  });
});
