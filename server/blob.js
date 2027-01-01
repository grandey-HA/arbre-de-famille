// Stockage du carnet en ligne : un espace Vercel Blob privé.
import { BlobPreconditionFailedError, del, get, put } from '@vercel/blob';
import { Conflict } from './outils.js';

export const blobStore = {
  async read(path, cached = false) {
    const r = await get(path, { access: 'private', useCache: cached });
    // Une réponse compressée porte une empreinte « faible » (W/"…"), que l'écriture conditionnelle refuse toujours.
    return r?.stream ? { data: new Uint8Array(await new Response(r.stream).arrayBuffer()), etag: r.blob.etag.replace(/^W\//, '') } : null;
  },
  async write(path, data, contentType, etag) {
    try {
      await put(path, Buffer.from(data), { access: 'private', contentType, addRandomSuffix: false, ...(etag ? { ifMatch: etag } : {}) });
    } catch (e) {
      if (e instanceof BlobPreconditionFailedError || (!etag && /already exists/.test(e?.message ?? ''))) throw new Conflict(path);
      throw e;
    }
  },
  remove: paths => del(paths),
};
