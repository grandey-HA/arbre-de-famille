import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
// @ts-expect-error module JavaScript sans types
import { carnetDev } from './server/dossier.js';

export default defineConfig({
  plugins: [react(), tailwindcss(), carnetDev('.carnet-local')],
  server: { port: 5310 },
  test: { setupFiles: './vitest.setup.ts' },
});
