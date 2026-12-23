import { defineConfig } from 'vite';
import { mkdirSync, renameSync } from 'node:fs';

// npm run build:site makes the copy for fredymontero.com/puedes-pararlo/ (game at the top, replays in gol/)
const pages = { name: 'site-pages', closeBundle() { mkdirSync('dist-site/gol', { recursive: true }); renameSync('dist-site/index.html', 'dist-site/gol/index.html'); renameSync('dist-site/save.html', 'dist-site/index.html'); } };

export default defineConfig(({ mode }) => ({
  base: mode === 'site' ? '/puedes-pararlo/' : '/',
  plugins: mode === 'site' ? [pages] : [],
  build: { outDir: mode === 'site' ? 'dist-site' : 'dist', target: 'esnext', chunkSizeWarningLimit: 800, rolldownOptions: { input: ['index.html', 'save.html'] } },
}));
