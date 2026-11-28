import { defineConfig } from 'vite';

export default defineConfig({
  server: { port: 5190, strictPort: true, open: false },
  build: { chunkSizeWarningLimit: 1000 },
});
