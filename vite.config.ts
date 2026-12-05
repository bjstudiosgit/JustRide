import { defineConfig } from 'vite';
import { resolve } from 'node:path';
export default defineConfig({
  root: 'apps/web',
  publicDir: resolve('public'),
  build: {
    copyPublicDir: false,
    rollupOptions: {
      output: {
        manualChunks: {
          map: ['leaflet'],
          react: ['react', 'react-dom', 'react-dom/client', 'react-dom/server'],
        },
      },
    },
    outDir: resolve('dist'),
    emptyOutDir: true,
  },
});
