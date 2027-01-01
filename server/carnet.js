// Carnet de famille : notes signées, photos envoyées par les proches et fiches ajoutées à l'arbre.
// Un seul fichier (`carnet.json`) décrit tout. Lire est ouvert à la famille ; écrire demande un compte (comptes.js), qui signe.
// En JavaScript comme middleware.js : le builder Vercel ne compile pas avec TypeScript 7.
//
// Un « store » offre read(chemin) → {data, etag} | null, write(chemin, données, type, etag?) et remove(chemins).
// write lève Conflict si le fichier a changé (etag) ou existe déjà (sans etag).
import { randomUUID } from 'node:crypto';
import { Conflict, Refused, body, clean, guard, journal, personId, reply } from './outils.js';

export const MAX_TEXT = 4000, MAX_PHOTO = 4_000_000;
const MAX_NOTES = 5000, MAX_PHOTOS = 1000, MAX_CARDS = 1000, MAX_THUMB = 300_000;

/** Numéro d'avant la première fiche ajoutée, loin de ceux de l'archive (src/lib/added.ts lit ces fiches). */
const LAST_ARCHIVE = 10000;
const GEDCOM = /^((ABT|BEF|AFT) )?((\d{1,2} )?(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC) )?\d{4}$/;

export const photoPath = (id, thumb = false) => `photos/${id}${thumb ? '-vignette' : ''}.jpg`;

function text(v) {
  const t = typeof v === 'string' ? v.trim() : '';
  if (!t) throw new Refused(400, 'La note est vide.');
  if (t.length > MAX_TEXT) throw new Refused(400, `La note dépasse ${MAX_TEXT} caractères.`);
  return t;
}
const oneOf = (v, list, what) => { if (!list.includes(v)) throw new Refused(400, `${what} inconnu.`); return v; };
function gedcom(v) {
  const d = clean(v, 40);
  if (d && !GEDCOM.test(d)) throw new Refused(400, 'Date illisible.');
  return d;
}
/** État civil d'une fiche : la partie qu'on peut corriger. */
function civil(o) {
  const name = v => clean(typeof v === 'string' ? v.replace(/[/\s]+/g, ' ') : '', 120);
  const prenom = name(o.prenom);
  if (!prenom) throw new Refused(400, 'Il manque le prénom.');
  return {
    prenom, nom: name(o.nom), sexe: oneOf(o.sexe, ['M', 'F'], 'Sexe'),
    naissance: gedcom(o.naissance), naissance_lieu: clean(o.naissance_lieu, 160), deces: gedcom(o.deces), deces_lieu: clean(o.deces_lieu, 160),
    union: o.union === 'couple' ? 'couple' : 'marie', mariage: gedcom(o.mariage), mariage_lieu: clean(o.mariage_lieu, 160),
  };
}
/** Où la fiche s'accroche : fixé une fois pour toutes. */
const anchor = o => ({
  de: personId(o.de), lien: oneOf(o.lien, ['parent', 'enfant', 'conjoint', 'fratrie'], 'Lien'),
  cote: o.cote === 'gauche' ? 'gauche' : 'droite', avec: o.avec ? personId(o.avec) : null, communs: o.communs === true,
});
async function jpeg(file, max) {
  if (!(file instanceof Blob)) throw new Refused(400, 'Il manque la photo.');
  if (file.size > max) throw new Refused(413, 'La photo est trop lourde.');
  const data = new Uint8Array(await file.arrayBuffer());
  if (data[0] !== 0xff || data[1] !== 0xd8 || data[2] !== 0xff) throw new Refused(400, 'Ce fichier n’est pas une photo.');
  return data;
}

/** `who(req)` donne le compte connecté, { personne, nom, admin }, ou null. Sans lui, le carnet ne fait que se lire. */
export function createCarnet(store, who = async () => null) {
  const { load, change } = journal(store, 'carnet.json', () => ({ version: 1, notes: [], photos: [], fiches: [] }));
  const signed = async req => (await who(req)) ?? (() => { throw new Refused(401, 'Connectez-vous pour écrire dans le carnet.'); })();
  const find = (list, id) => list.find(x => x.id === id) ?? (() => { throw new Refused(404, 'Introuvable.'); })();
  const owned = (list, id, moi) => {
    const x = find(list, id);
    if (x.auteur !== moi.personne) throw new Refused(403, 'Seule la personne qui l’a écrit peut le changer.');
    return x;
  };
  const drop = (list, x) => list.splice(list.indexOf(x), 1);
  const dropPhoto = async pick => {
    const id = await change(d => { const x = pick(d.photos); drop(d.photos, x); return x.id; });
    await store.remove([photoPath(id), photoPath(id, true)]);
  };
  return {
    /** Commandes de la personne qui tient l'arbre, jamais exposées sur le site : voir scripts/carnet.mjs. */
    load,
    mark: (id, etat) => change(d => { find([...d.notes, ...d.fiches], id).etat = etat; }),
    publish: id => change(d => { find(d.photos, id).statut = 'publiee'; }),
    refuse: id => dropPhoto(list => find(list, id)),

    notes: guard('notes', async req => {
      if (req.method === 'GET') {
        const data = await load();
        return reply({ notes: data.notes, photos: data.photos, fiches: data.fiches });
      }
      const moi = await signed(req), o = await body(req);
      if (req.method === 'POST') {
        const note = { id: randomUUID(), personne: personId(o.personne), texte: text(o.texte), auteur: moi.personne, nom: moi.nom, date: new Date().toISOString() };
        await change(d => {
          if (d.notes.length >= MAX_NOTES) throw new Refused(507, 'Le carnet est plein.');
          d.notes.push(note);
        });
        return reply({ note }, 201);
      }
      if (req.method === 'PATCH') {
        const texte = text(o.texte);
        const note = await change(d => {
          const n = owned(d.notes, o.id, moi);
          n.texte = texte;
          n.modifiee = new Date().toISOString();
          delete n.etat; // à relire
          return n;
        });
        return reply({ note });
      }
      if (req.method === 'DELETE') {
        await change(d => drop(d.notes, owned(d.notes, o.id, moi)));
        return reply({ ok: true });
      }
      throw new Refused(405, 'Méthode refusée.');
    }),

    fiches: guard('fiches', async req => {
      const moi = await signed(req), o = await body(req);
      if (!moi.admin) throw new Refused(403, 'Seule la personne qui tient l’arbre peut ajouter une fiche.');
      const given = o.fiche && typeof o.fiche === 'object' ? o.fiche : {};
      if (req.method === 'POST') {
        const base = { id: randomUUID(), ...anchor(given), ...civil(given), auteur: moi.personne, par: moi.nom, date: new Date().toISOString() };
        const fiche = await change(d => {
          if (d.fiches.length >= MAX_CARDS) throw new Refused(507, 'Le carnet est plein.');
          d.numero = (d.numero ?? LAST_ARCHIVE) + 1; // jamais redonné, même après une suppression
          const f = { ...base, personne: d.numero };
          d.fiches.push(f);
          return f;
        });
        return reply({ fiche }, 201);
      }
      if (req.method === 'PATCH') {
        const next = civil(given);
        const fiche = await change(d => {
          const f = owned(d.fiches, o.id, moi);
          Object.assign(f, next, { modifiee: new Date().toISOString() });
          delete f.etat; // à relire
          return f;
        });
        return reply({ fiche });
      }
      if (req.method === 'DELETE') {
        await change(d => {
          const f = owned(d.fiches, o.id, moi), n = f.personne;
          if (d.fiches.some(x => x.de === n || x.avec === n)) throw new Refused(409, 'D’autres fiches sont accrochées à celle-ci : supprimez-les d’abord.');
          if ([...d.notes, ...d.photos].some(x => x.personne === n)) throw new Refused(409, 'Cette fiche porte des notes ou des photos : retirez-les d’abord.');
          drop(d.fiches, f);
        });
        return reply({ ok: true });
      }
      throw new Refused(405, 'Méthode refusée.');
    }),

    photos: guard('photos', async req => {
      if (req.method === 'GET') {
        const q = new URL(req.url).searchParams;
        const photo = find((await load()).photos.filter(p => p.statut === 'publiee'), q.get('id'));
        const file = await store.read(photoPath(photo.id, q.get('v') === 'vignette'), true);
        if (!file) throw new Refused(404, 'Introuvable.');
        return new Response(file.data, { headers: { 'content-type': 'image/jpeg', 'cache-control': 'private, max-age=86400' } });
      }
      const moi = await signed(req);
      if (req.method === 'POST') {
        const form = await req.formData().catch(() => { throw new Refused(400, 'Demande illisible.'); });
        const photo = {
          id: randomUUID(), personne: personId(form.get('personne')), auteur: moi.personne, nom: moi.nom,
          legende: clean(form.get('legende'), 200), date: new Date().toISOString(), statut: 'attente',
        };
        const full = await jpeg(form.get('photo'), MAX_PHOTO), thumb = await jpeg(form.get('vignette'), MAX_THUMB);
        const paths = [photoPath(photo.id), photoPath(photo.id, true)];
        await store.write(paths[0], full, 'image/jpeg');
        try {
          await store.write(paths[1], thumb, 'image/jpeg');
          await change(d => {
            if (d.photos.length >= MAX_PHOTOS) throw new Refused(507, 'Le carnet est plein.');
            d.photos.push(photo);
          });
        } catch (e) { await store.remove(paths); throw e; }
        return reply({ photo }, 201);
      }
      if (req.method === 'DELETE') {
        const o = await body(req);
        await dropPhoto(list => owned(list, o.id, moi));
        return reply({ ok: true });
      }
      throw new Refused(405, 'Méthode refusée.');
    }),
  };
}

/** Stockage en mémoire, pour les tests. */
export function memoryStore() {
  const files = new Map();
  let n = 0;
  return {
    files,
    async read(path) { await null; return files.get(path) ?? null; },
    async write(path, data, type, etag) {
      await null;
      if (files.get(path)?.etag !== etag) throw new Conflict(path);
      files.set(path, { data, type, etag: String(++n) });
    },
    async remove(paths) { for (const p of paths) files.delete(p); },
  };
}
