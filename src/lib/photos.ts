import type { Model } from './model';
import { norm } from './model';

/** Vue libre de droits d'un lieu de vie (Wikimedia Commons), servie depuis /archive/lieux. */
export interface PlacePhoto {
  id: string; titre: string; legende: string; auteur: string; licence: string; url: string;
  w: number; h: number; fichier: string; lieux: string[]; personnes: number[];
}
export let PHOTOS: PlacePhoto[] = [];
/** Vues de la famille, lues au démarrage (lieux.json). */
export const initPhotos = (list: PlacePhoto[]) => { PHOTOS = list; };

/** Les lieux d'une personne : ceux de son parcours, puis ceux que seule sa notice cite. */
export function photosOf(model: Model, id: number): PlacePhoto[] {
  const p = model.byId.get(id)!;
  const places = [p.birth?.lieu, p.death?.lieu, ...model.events(id).map(e => e.place)].map(x => norm(x ?? ''));
  const rank = (f: PlacePhoto) => places.findIndex(x => f.lieux.some(l => x.includes(norm(l))));
  return PHOTOS.map(f => ({ f, r: rank(f) }))
    .filter(({ f, r }) => r >= 0 || f.personnes.includes(id))
    .sort((a, b) => (a.r < 0 ? 99 : a.r) - (b.r < 0 ? 99 : b.r))
    .map(x => x.f);
}
