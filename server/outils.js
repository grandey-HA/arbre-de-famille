// Outils communs du carnet et des comptes : un fichier JSON relu avant chaque écriture, et des refus lisibles.
import { createHash } from 'node:crypto';

export class Conflict extends Error {}
export class Refused extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

const TRIES = 12;
const enc = new TextEncoder(), dec = new TextDecoder();

export const hash = text => createHash('sha256').update(text).digest('hex');
export const clean = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
export function personId(v) {
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1 || n > 1e6) throw new Refused(400, 'Personne inconnue.');
  return n;
}

export function reply(body, status = 200, cookie) {
  const r = Response.json(body, { status, headers: { 'cache-control': 'private, no-store' } });
  if (cookie) r.headers.append('set-cookie', cookie);
  return r;
}
export async function body(req) {
  const o = await req.json().catch(() => null);
  if (!o || typeof o !== 'object') throw new Refused(400, 'Demande illisible.');
  return o;
}
export const guard = (label, run) => async req => {
  try { return await run(req); } catch (e) {
    if (e instanceof Refused) return reply({ erreur: e.message }, e.status);
    console.error(label, e);
    return reply({ erreur: 'Le carnet ne répond pas. Réessayez dans un instant.' }, 503);
  }
};

/** Un fichier JSON du stockage. `change` relit et recommence si un autre proche a écrit entre la lecture et l'écriture. */
export function journal(store, path, blank) {
  async function load() {
    const f = await store.read(path);
    return { etag: f?.etag, data: { ...blank(), ...(f ? JSON.parse(dec.decode(f.data)) : {}) } };
  }
  async function change(edit) {
    for (let i = 0; ; i++) {
      const { data, etag } = await load();
      const result = edit(data);
      try {
        await store.write(path, enc.encode(JSON.stringify(data, null, 1)), 'application/json', etag);
        return result;
      } catch (e) {
        if (!(e instanceof Conflict) || i >= TRIES) throw e;
        await new Promise(r => setTimeout(r, 40 + Math.random() * 120 * (i + 1)));
      }
    }
  }
  return { load: async () => (await load()).data, change };
}
