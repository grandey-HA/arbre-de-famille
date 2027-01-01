import { beforeEach, describe, expect, it, vi } from 'vitest';
import { memoryStore } from './carnet.js';
import { createComptes } from './comptes.js';

const CAMILLE = { personne: 1, nom: 'Camille Tilleul' }, MARC = { personne: 4, nom: 'Marc Tilleul' };
const MOT = 'un mot de passe', AUTRE = 'encore un autre';

let store: ReturnType<typeof memoryStore>, c: ReturnType<typeof createComptes>;
beforeEach(() => { store = memoryStore(); c = createComptes(store); });

const req = (method: string, body?: object, cookie = '') => new Request('https://exemple.test/api/comptes', { method, headers: { cookie }, ...(body ? { body: JSON.stringify(body) } : {}) });
const call = (body: object, cookie = '') => c.route(req('POST', body, cookie));
const see = async (cookie = '') => (await c.route(req('GET', undefined, cookie))).json();
/** Ce que le navigateur garderait et renverrait. */
const jar = (r: Response) => r.headers.getSetCookie()[0]?.split(';')[0] ?? '';
const raw = () => new TextDecoder().decode(store.files.get('comptes.json')!.data);
/** Camille s'invite depuis son ordinateur, puis choisit son mot de passe. */
const camille = async () => jar(await call({ action: 'accepter', personne: 1, jeton: await c.invite(CAMILLE), mot: MOT }));
const invite = async (admin: string, who = MARC) => (await call({ action: 'inviter', ...who }, admin)).json();

describe('ouvrir un compte', () => {
  it('commence sans compte', async () => {
    expect(await see()).toEqual({ moi: null, comptes: [] });
    expect(await c.who(req('GET'))).toBeNull();
  });

  it('ouvre le compte de Camille par le lien créé sur son ordinateur', async () => {
    const r = await call({ action: 'accepter', personne: 1, jeton: await c.invite(CAMILLE), mot: MOT });
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ moi: { ...CAMILLE, admin: true } });
    const set = r.headers.getSetCookie()[0];
    for (const flag of ['HttpOnly', 'Secure', 'SameSite=Lax', 'Path=/']) expect(set).toContain(flag);
    expect(await c.who(req('GET', undefined, jar(r)))).toEqual({ ...CAMILLE, admin: true });
  });

  it('laisse Camille inviter un proche, qui n’a pas ses droits', async () => {
    const admin = await camille(), { jeton } = await invite(admin);
    const r = await call({ action: 'accepter', personne: 4, jeton, mot: AUTRE });
    expect((await r.json()).moi).toEqual({ ...MARC, admin: false });
    expect((await call({ action: 'inviter', personne: 7, nom: 'X' }, jar(r))).status).toBe(403);
    expect((await call({ action: 'inviter', personne: 7, nom: 'X' })).status).toBe(401);
    expect((await call({ action: 'retirer', personne: 1 }, jar(r))).status).toBe(403);
  });

  it('n’accepte un lien qu’une fois, avant sa date limite, et pour la bonne personne', async () => {
    const admin = await camille(), { jeton } = await invite(admin);
    expect((await call({ action: 'accepter', personne: 1, jeton, mot: MOT })).status).toBe(403);
    expect((await call({ action: 'accepter', personne: 4, jeton: 'faux', mot: MOT })).status).toBe(403);
    expect((await call({ action: 'accepter', personne: 4, jeton, mot: 'court' })).status).toBe(400);
    expect((await call({ action: 'accepter', personne: 4, jeton, mot: MOT })).status).toBe(200);
    expect((await call({ action: 'accepter', personne: 4, jeton, mot: AUTRE })).status).toBe(403);
    const late = await invite(admin);
    vi.useFakeTimers({ now: Date.now() + 15 * 86400000, toFake: ['Date'] });
    try { expect((await call({ action: 'accepter', personne: 4, jeton: late.jeton, mot: AUTRE })).status).toBe(403); } finally { vi.useRealTimers(); }
  });

  it('ne garde ni mot de passe ni lien lisible, et n’en montre rien', async () => {
    const admin = await camille(), { jeton } = await invite(admin);
    expect(raw()).not.toContain(MOT);
    expect(raw()).not.toContain(jeton);
    const text = JSON.stringify(await see(admin));
    for (const word of ['sel', 'cle', 'secret', 'empreinte', jeton]) expect(text).not.toContain(word);
  });
});

describe('se connecter', () => {
  it('ouvre la session avec le bon mot de passe seulement', async () => {
    await camille();
    const ok = await call({ action: 'entrer', personne: 1, mot: MOT });
    expect(ok.status).toBe(200);
    expect((await see(jar(ok))).moi.personne).toBe(1);
    expect((await call({ action: 'entrer', personne: 1, mot: AUTRE })).status).toBe(403);
    expect((await call({ action: 'entrer', personne: 4, mot: MOT })).status).toBe(403);
    expect((await call({ action: 'entrer', personne: 1 })).status).toBe(403);
  });

  it('bloque un compte un quart d’heure après cinq erreurs, même lancées ensemble', async () => {
    await camille();
    const all = await Promise.all(Array.from({ length: 8 }, () => call({ action: 'entrer', personne: 1, mot: 'faux faux' })));
    expect(all.filter(r => r.status === 403)).toHaveLength(5);
    expect(all.filter(r => r.status === 429)).toHaveLength(3);
    expect((await call({ action: 'entrer', personne: 1, mot: MOT })).status).toBe(429);
    vi.useFakeTimers({ now: Date.now() + 16 * 60000, toFake: ['Date'] });
    try { expect((await call({ action: 'entrer', personne: 1, mot: MOT })).status).toBe(200); } finally { vi.useRealTimers(); }
  }, 20_000);

  it('refuse un cookie inventé, modifié ou périmé', async () => {
    const good = await camille();
    expect(await c.who(req('GET', undefined, good))).not.toBeNull();
    for (const bad of ['compte=1', 'compte=1.1.99999999999999.abc', good.replace('compte=1.', 'compte=4.'), good.slice(0, -2) + 'zz', 'compte=%E0%A4%A']) expect(await c.who(req('GET', undefined, bad)), bad).toBeNull();
    vi.useFakeTimers({ now: Date.now() + 366 * 86400000, toFake: ['Date'] });
    try { expect(await c.who(req('GET', undefined, good))).toBeNull(); } finally { vi.useRealTimers(); }
  });

  it('se déconnecte', async () => {
    const r = await call({ action: 'sortir' }, await camille());
    expect(r.headers.getSetCookie()[0]).toMatch(/^compte=;.*Max-Age=0/);
    expect((await r.json()).moi).toBeNull();
  });
});

describe('gérer les comptes', () => {
  it('montre les prénoms à la porte, et l’état des invitations à Camille seul', async () => {
    const admin = await camille();
    await invite(admin);
    expect((await see()).comptes).toEqual([CAMILLE]);
    expect((await see(admin)).comptes).toEqual([{ ...CAMILLE, actif: true, invite: null }, { ...MARC, actif: false, invite: expect.any(String) }]);
  });

  it('remplace un mot de passe oublié et ferme les anciens appareils', async () => {
    const admin = await camille(), first = jar(await call({ action: 'accepter', personne: 4, jeton: (await invite(admin)).jeton, mot: MOT }));
    const { jeton } = await invite(admin);
    expect(await c.who(req('GET', undefined, first)), 'l’ancien accès tient jusqu’au nouveau').not.toBeNull();
    const next = jar(await call({ action: 'accepter', personne: 4, jeton, mot: AUTRE }));
    expect(await c.who(req('GET', undefined, first))).toBeNull();
    expect(await c.who(req('GET', undefined, next))).not.toBeNull();
    expect((await call({ action: 'entrer', personne: 4, mot: MOT })).status).toBe(403);
  });

  it('retire un compte aussitôt, sans rouvrir ses anciennes sessions s’il est réinvité', async () => {
    const admin = await camille(), old = jar(await call({ action: 'accepter', personne: 4, jeton: (await invite(admin)).jeton, mot: MOT }));
    expect((await call({ action: 'retirer', personne: 4 }, admin)).status).toBe(200);
    expect(await c.who(req('GET', undefined, old))).toBeNull();
    await call({ action: 'accepter', personne: 4, jeton: (await invite(admin)).jeton, mot: MOT });
    expect(await c.who(req('GET', undefined, old))).toBeNull();
    expect((await call({ action: 'retirer', personne: 1 }, admin)).status).toBe(400);
  });

  it('refuse une demande inconnue', async () => {
    expect((await call({ action: 'nimporte' })).status).toBe(400);
    expect((await c.route(req('PATCH', {}))).status).toBe(405);
  });
});
