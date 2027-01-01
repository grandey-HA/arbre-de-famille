// Pour les tests : le vrai serveur, en mémoire, derrière `fetch`, avec un navigateur qui garde ses cookies.
import { readFileSync } from 'node:fs';
import { vi } from 'vitest';
import { createCarnet, memoryStore } from '../../server/carnet.js';
import { createComptes } from '../../server/comptes.js';
import { comptes } from './comptes';
import { buildModel, type RawData } from './model';

export const MOT = 'essai en local';

export function fakeSite() {
  const store = memoryStore(), accounts = createComptes(store), server = createCarnet(store, accounts.who);
  let jar = '';
  vi.stubGlobal('fetch', async (u: string, init: RequestInit = {}) => {
    const r = new Request('https://exemple.test' + u, { ...init, headers: { ...(init.headers as Record<string, string>), cookie: jar } });
    const run = u.startsWith('/api/photos') ? server.photos : u.startsWith('/api/fiches') ? server.fiches : u.startsWith('/api/comptes') ? accounts.route : server.notes;
    const answer = await run(r), given = answer.headers.getSetCookie()[0];
    if (given) jar = given.split(';')[0];
    return answer;
  });
  return {
    server, accounts,
    forget: () => { jar = ''; },
    /** Ouvre un compte et s'y connecte. */
    async as(personne: number, nom: string) { await comptes.accept(personne, await accounts.invite({ personne, nom }), MOT); },
  };
}

/** La famille inventée d'exemple/. */
export const EXEMPLE_BRUT: RawData = JSON.parse(readFileSync('exemple/arbre.json', 'utf8'));
export const EXEMPLE = buildModel(EXEMPLE_BRUT, Object.fromEntries(EXEMPLE_BRUT.documents.map(d => [d.id, { pages: [], original: '' }])));
