import { project } from './geo';

/** Longitude et latitude des communes citées (centre du bourg), lues au démarrage dans lieux.json ; `npm run lieux` complète la liste. */
let COORDS: Record<string, [number, number]> = {};
export const initPlaces = (c: Record<string, [number, number]>) => { COORDS = c; };

/** « Paris 14e, Paris, France » → « Paris ». */
export const town = (lieu?: string) => (lieu ?? '').split(',')[0].replace(/ \d+er?$| 1er$/, '').trim();
export interface Spot { name: string; x: number; y: number }
export function spotOf(lieu?: string): Spot | null {
  const name = town(lieu), c = COORDS[name];
  if (!c) return null;
  const [x, y] = project(...c);
  return { name, x, y };
}

/** Commune d'un acte, même derrière une adresse ou un hameau : « 12, rue des Lilas, Paris 20ᵉ » → Paris. */
export function spotIn(lieu?: string): Spot | null {
  for (const part of (lieu ?? '').split(/,| · /)) {
    const s = spotOf(part.trim().replace(/^Le bourg de /, '').replace(/ \d+ᵉʳ?$/, ''));
    if (s) return s;
  }
  return null;
}
