import { describe, expect, it } from 'vitest';
import { missing, steps } from './publier.mjs';

const ready = { mine: true, linked: true, example: false };

describe('avant de publier', () => {
  it('laisse partir un dossier relié, avec ses données', () => expect(missing(ready)).toBeNull());
  it('demande de relier le dossier', () => expect(missing({ ...ready, linked: false })).toContain('vercel link'));
  it('n’envoie la famille inventée que si on le demande', () => {
    expect(missing({ ...ready, mine: false })).toContain('npm run nouveau');
    expect(missing({ ...ready, mine: false, example: true })).toBeNull();
    expect(missing({ ...ready, example: true })).toContain('déjà vos données');
  });
  it('lit le carnet d’abord, quand il existe, et envoie en dernier', () => {
    expect(steps({ carnet: true })[0][2]).toContain('verifier');
    expect(steps({ carnet: false }).map(s => s[0])).toEqual(['Préparation des données', 'Réglages du projet', 'Compilation', 'Envoi']);
  });
});
