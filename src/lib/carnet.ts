// Carnet de famille partagé : notes signées, photos envoyées par les proches et fiches ajoutées par la personne qui tient l'arbre (server/carnet.js).
// Tout est gardé sur le site ; le compte connecté signe, et peut corriger ce qu'il a écrit depuis n'importe quel appareil.

import { ApiError, call as ask, json } from './api';
import { comptes } from './comptes';
import type { AddedCard, Civil, NewCard } from './added';

export interface FamilyNote { id: string; personne: number; texte: string; auteur: number | null; nom: string; date: string; modifiee?: string; etat?: 'lue' | 'reportee' }
export interface FamilyPhoto { id: string; personne: number; auteur: number | null; nom: string; legende: string; date: string; statut: 'attente' | 'publiee' }
interface State { ready: boolean; error: string; notes: FamilyNote[]; photos: FamilyPhoto[]; fiches: AddedCard[] }

let state: State = { ready: false, error: '', notes: [], photos: [], fiches: [] };
let portraits = new Map<number, string>();
const listeners = new Set<() => void>();

function set(next: Partial<State>) {
  state = { ...state, ...next };
  portraits = new Map(state.photos.filter(p => p.statut === 'publiee').map(p => [p.personne, photoUrl(p.id, true)]));
  listeners.forEach(f => f());
}
/** Un refus « connectez-vous » veut dire que la session est finie : on redemande au site qui est connecté. */
async function call<T>(url: string, init?: RequestInit): Promise<T> {
  try { return await ask<T>(url, init); } catch (e) {
    if (e instanceof ApiError && e.status === 401) void comptes.load();
    throw e;
  }
}
const send = <T,>(url: string, method: string, body: object) => call<T>(url, json(method, body));

export const photoUrl = (id: string, thumb = false) => `/api/photos?id=${id}${thumb ? '&v=vignette' : ''}`;

export const carnet = {
  state: () => state,
  subscribe(f: () => void) { listeners.add(f); return () => { listeners.delete(f); }; },
  async load() {
    try {
      const got = await call<Pick<State, 'notes' | 'photos' | 'fiches'>>('/api/carnet');
      // Mêmes fiches : on garde la liste, sinon l'arbre se redessinerait à chaque retour sur l'appli.
      if (JSON.stringify(got.fiches) === JSON.stringify(state.fiches)) got.fiches = state.fiches;
      set({ ...got, ready: true, error: '' });
    } catch (e) { set({ error: (e as Error).message }); }
  },
  notesOf: (id: number) => state.notes.filter(n => n.personne === id),
  photosOf: (id: number) => state.photos.filter(p => p.personne === id),
  /** Dernière photo publiée d'une personne : elle remplace ses initiales. */
  portraitOf: (id: number) => portraits.get(id) ?? null,
  cardOf: (personne: number) => state.fiches.find(f => f.personne === personne) ?? null,
  /** Écrit par le compte connecté ? */
  mine: (x: { auteur: number | null }) => !!x.auteur && x.auteur === comptes.state().moi?.personne,
  async addNote(personne: number, texte: string) {
    const { note } = await send<{ note: FamilyNote }>('/api/carnet', 'POST', { personne, texte });
    set({ notes: [...state.notes, note] });
    return note;
  },
  async editNote(id: string, texte: string) {
    const { note } = await send<{ note: FamilyNote }>('/api/carnet', 'PATCH', { id, texte });
    set({ notes: state.notes.map(n => (n.id === id ? note : n)) });
  },
  async removeNote(id: string) {
    await send('/api/carnet', 'DELETE', { id });
    set({ notes: state.notes.filter(n => n.id !== id) });
  },
  async addCard(card: NewCard) {
    const { fiche } = await send<{ fiche: AddedCard }>('/api/fiches', 'POST', { fiche: card });
    set({ fiches: [...state.fiches, fiche] });
    return fiche;
  },
  async editCard(id: string, civil: Civil) {
    const { fiche } = await send<{ fiche: AddedCard }>('/api/fiches', 'PATCH', { id, fiche: civil });
    set({ fiches: state.fiches.map(f => (f.id === id ? fiche : f)) });
  },
  async removeCard(id: string) {
    await send('/api/fiches', 'DELETE', { id });
    set({ fiches: state.fiches.filter(f => f.id !== id) });
  },
  async sendPhoto(personne: number, image: { photo: Blob; vignette: Blob; legende: string }) {
    const f = new FormData();
    f.set('personne', String(personne));
    f.set('legende', image.legende);
    f.set('photo', image.photo, 'photo.jpg');
    f.set('vignette', image.vignette, 'vignette.jpg');
    const { photo } = await call<{ photo: FamilyPhoto }>('/api/photos', { method: 'POST', body: f });
    set({ photos: [...state.photos, photo] });
    return photo;
  },
  async removePhoto(id: string) {
    await send('/api/photos', 'DELETE', { id });
    set({ photos: state.photos.filter(p => p.id !== id) });
  },
};

// — Préparation des photos dans le navigateur : taille réduite, visage recadré, position GPS perdue au passage. —

export interface Crop { x: number; y: number; zoom: number }

export function fitInside(w: number, h: number, max: number) {
  const k = Math.min(1, max / Math.max(w, h));
  return { w: Math.round(w * k), h: Math.round(h * k) };
}

/** Carré pris dans la photo : `x` et `y` vont de 0 à 1 d'un bord à l'autre. */
export function squareCrop(w: number, h: number, { x, y, zoom }: Crop) {
  const size = Math.min(w, h) / zoom;
  return { sx: (w - size) * x, sy: (h - size) * y, size };
}

function draw(src: CanvasImageSource, w: number, h: number, box: [number, number, number, number], quality: number): Promise<Blob> {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff';
  g.fillRect(0, 0, w, h);
  g.imageSmoothingQuality = 'high';
  g.drawImage(src, ...box, 0, 0, w, h);
  return new Promise((ok, no) => c.toBlob(b => (b ? ok(b) : no(Error('Cette photo ne peut pas être lue.'))), 'image/jpeg', quality));
}

export async function preparePhoto(img: HTMLImageElement, crop: Crop) {
  const w = img.naturalWidth, h = img.naturalHeight, big = fitInside(w, h, 2000), s = squareCrop(w, h, crop);
  return {
    photo: await draw(img, big.w, big.h, [0, 0, w, h], 0.88),
    vignette: await draw(img, 320, 320, [s.sx, s.sy, s.size, s.size], 0.85),
  };
}
