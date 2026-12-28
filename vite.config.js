import { defineConfig } from 'vite';

export default defineConfig({
  base: './', // Use relative paths for assets so Electron can load them via file://
  build: {
    outDir: 'dist',
    emptyOutDir: true
  }
});
