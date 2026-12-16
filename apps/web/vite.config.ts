import { defineConfig } from 'vite';

export default defineConfig({
  // The built files can be served from any folder.
  base: './',
  // three.js alone is over the default limit of 500 kB.
  build: { chunkSizeWarningLimit: 1000 },
});
