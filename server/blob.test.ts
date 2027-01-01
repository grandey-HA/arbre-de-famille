import { expect, it, vi } from 'vitest';

const put = vi.fn(async () => ({}));
vi.mock('@vercel/blob', () => ({
  BlobPreconditionFailedError: class extends Error {}, del: vi.fn(), put,
  get: vi.fn(async () => ({ stream: new Blob(['{}']).stream(), blob: { etag: 'W/"abc"' } })),
}));

it('réécrit avec l’empreinte forte, même quand Vercel a compressé la réponse', async () => {
  const { blobStore } = await import('./blob.js');
  const f = await blobStore.read('carnet.json');
  await blobStore.write('carnet.json', new Uint8Array([1]), 'application/json', f!.etag);
  expect(put.mock.calls[0].at(-1 as never)).toMatchObject({ ifMatch: '"abc"' });
});
