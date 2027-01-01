import { afterEach, describe, expect, it } from 'vitest';
import * as carnet from '../api/carnet.js';
import * as comptes from '../api/comptes.js';
import * as fiches from '../api/fiches.js';
import * as photos from '../api/photos.js';
import { COOKIE, secured, token } from './session.js';

const req = (cookie = '') => new Request('https://exemple.test/api/carnet', { headers: { cookie } });

describe('fonctions du carnet', () => {
  afterEach(() => { delete process.env.SITE_PASSWORD; });

  it('refusent toute demande sans session, même si le middleware était contourné', async () => {
    expect((await carnet.GET(req())).status).toBe(401);
    process.env.SITE_PASSWORD = 'essai-local';
    for (const f of [carnet.GET, carnet.POST, carnet.PATCH, carnet.DELETE, photos.GET, photos.POST, photos.DELETE, fiches.POST, fiches.PATCH, fiches.DELETE, comptes.GET, comptes.POST])
      expect((await f(req(COOKIE + '=faux'))).status).toBe(401);
  });

  it('acceptent la session ouverte par le mot de passe', async () => {
    process.env.SITE_PASSWORD = 'essai-local';
    const r = await secured(async () => new Response('ok'))(req(COOKIE + '=' + await token('essai-local')));
    expect(await r.text()).toBe('ok');
  });
});
