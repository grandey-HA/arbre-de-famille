import { blobStore } from '../server/blob.js';
import { createComptes } from '../server/comptes.js';
import { secured } from '../server/session.js';

const run = secured(createComptes(blobStore).route);
export { run as GET, run as POST };
