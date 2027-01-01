// Stockage du carnet dans un dossier local, pour `npm run dev` : le vrai carnet n'est jamais touché en local.
import { createHash } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { createCarnet } from './carnet.js';
import { createComptes } from './comptes.js';
import { Conflict } from './outils.js';

const etagOf = data => createHash('sha1').update(data).digest('hex');

export function folderStore(root) {
  const read = path => readFile(join(root, path)).then(data => ({ data: new Uint8Array(data), etag: etagOf(data) }), () => null);
  return {
    read,
    async write(path, data, _type, etag) {
      if ((await read(path))?.etag !== etag) throw new Conflict(path);
      await mkdir(dirname(join(root, path)), { recursive: true });
      await writeFile(join(root, path), data);
    },
    async remove(paths) { for (const p of paths) await rm(join(root, p), { force: true }); },
  };
}

/** Extension Vite : sert le carnet et les comptes comme en ligne. */
export function carnetDev(root) {
  const store = folderStore(root), comptes = createComptes(store), carnet = createCarnet(store, comptes.who);
  const routes = { '/api/carnet': carnet.notes, '/api/photos': carnet.photos, '/api/fiches': carnet.fiches, '/api/comptes': comptes.route };
  return {
    name: 'carnet-local',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const url = new URL(req.url, 'http://localhost'), run = routes[url.pathname];
        if (!run) return next();
        const chunks = [];
        for await (const c of req) chunks.push(c);
        const r = await run(new Request(url, { method: req.method, headers: req.headers, ...(chunks.length ? { body: Buffer.concat(chunks) } : {}) }));
        res.writeHead(r.status, Object.fromEntries(r.headers));
        res.end(Buffer.from(await r.arrayBuffer()));
      });
    },
  };
}
