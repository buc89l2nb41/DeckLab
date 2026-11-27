import { defineConfig } from 'vite';
import { artServer } from './server/artServer';

export default defineConfig({
  base: './',
  worker: { format: 'es' },
  plugins: [artServer()],
});
