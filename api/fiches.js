import { blobStore } from '../server/blob.js';
import { createCarnet } from '../server/carnet.js';
import { createComptes } from '../server/comptes.js';
import { secured } from '../server/session.js';

const run = secured(createCarnet(blobStore, createComptes(blobStore).who).fiches);
export { run as POST, run as PATCH, run as DELETE };
