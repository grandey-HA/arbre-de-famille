import { afterEach, describe, expect, it } from 'vitest';
import middleware from './middleware';

const html = { accept: 'text/html' };
const req = (path: string, init: RequestInit = {}) => new Request('https://exemple.test' + path, init);
const login = (password: string, next = '/#/arbre') => {
  const body = new FormData();
  body.set('password', password);
  body.set('next', next);
  return req('/__connexion', { method: 'POST', body });
};

describe('middleware mot de passe', () => {
  afterEach(() => { delete process.env.SITE_PASSWORD; });

  it('reste fermé tant que SITE_PASSWORD n’est pas défini', async () => {
    const r = await middleware(req('/', { headers: html }));
    expect(r.status).toBe(503);
  });

  it('montre le formulaire et bloque les données sans session', async () => {
    process.env.SITE_PASSWORD = 'essai-local';
    expect((await middleware(req('/', { headers: html }))).status).toBe(401);
    const data = await middleware(req('/archive/genealogie.json'));
    expect(data.status).toBe(401);
    expect(await data.text()).not.toContain('personnes');
  });

  it('refuse un mauvais mot de passe', async () => {
    process.env.SITE_PASSWORD = 'essai-local';
    const r = await middleware(login('faux'));
    expect(r.status).toBe(401);
    expect(r.headers.get('set-cookie')).toBeNull();
  }, 5000);

  it('ouvre une session avec le bon mot de passe, puis laisse passer', async () => {
    process.env.SITE_PASSWORD = 'essai-local';
    const r = await middleware(login('essai-local'));
    expect(r.status).toBe(303);
    const set = r.headers.get('set-cookie')!;
    expect(set).toMatch(/HttpOnly; Secure/);
    expect(set).not.toContain('essai-local');
    const cookie = set.split(';')[0];
    const ok = await middleware(req('/archive/docs/x/p1.webp', { headers: { cookie } }));
    expect(ok.headers.get('x-middleware-next')).toBe('1');
  });

  it('n’ouvre rien avec un cookie inventé ni un mot de passe vide', async () => {
    process.env.SITE_PASSWORD = 'essai-local';
    expect((await middleware(req('/archive/genealogie.json', { headers: { cookie: 'arbre_session=abc' } }))).status).toBe(401);
    expect((await middleware(login(''))).status).toBe(401);
    expect((await middleware(login('undefined'))).status).toBe(401);
  }, 5000);

  it('ferme la session', async () => {
    process.env.SITE_PASSWORD = 'essai-local';
    const cookie = (await middleware(login('essai-local'))).headers.getSetCookie()[0].split(';')[0];
    const r = await middleware(req('/__deconnexion', { headers: { cookie } }));
    expect(r.status).toBe(303);
    expect(r.headers.get('location')).toBe('/');
    expect(r.headers.getSetCookie().every(c => /Max-Age=0/.test(c))).toBe(true);
  });

  it('ne redirige jamais hors du site', async () => {
    process.env.SITE_PASSWORD = 'essai-local';
    const r = await middleware(login('essai-local', '//evil.example'));
    expect(r.headers.get('location')).toBe('/');
  });
});
