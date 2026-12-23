import { defineConfig } from 'vite';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { firstWords } from './src/first-words.js';
import { TEXT } from './src/save-text.js';

// npm run build:site makes the copy for fredymontero.com/puedes-pararlo/ (game at the top, replays in gol/)
const pages = { name: 'site-pages', closeBundle() { mkdirSync('dist-site/gol', { recursive: true }); renameSync('dist-site/index.html', 'dist-site/gol/index.html'); renameSync('dist-site/save.html', 'dist-site/index.html'); english(); } };

// Apps that show a preview of a link read only the page's head, so English has its own address: en/
function english() {
  let html = readFileSync('dist-site/index.html', 'utf8'); const { es, en } = TEXT, url = 'https://fredymontero.com/puedes-pararlo/';
  for (const [a, b] of [['<html lang="es">', '<html lang="en">'], [`<title>${es.title}<`, `<title>${en.title}<`], [`content="${es.about}"`, `content="${en.about}"`], [`content="${es.card[0]}"`, `content="${en.card[0]}"`], [`content="${es.card[1]}"`, `content="${en.card[1]}"`],
    ['content="es_CO"', 'content="en_US"'], [`rel="canonical" href="${url}"`, `rel="canonical" href="${url}en/"`], [`"og:url" content="${url}"`, `"og:url" content="${url}en/"`]]) {
    if (html.split(a).length !== 2) throw Error(`English page: ${a}`); html = html.replace(a, () => b);
  }
  mkdirSync('dist-site/en', { recursive: true }); writeFileSync('dist-site/en/index.html', html);
}
const plain = (w) => Object.fromEntries(Object.entries(w).filter(([, v]) => typeof v === 'string'));
const words = { name: 'first-words', transformIndexHtml: (html) => html.replace('<!-- first words -->', () => `<script>(${firstWords})(${JSON.stringify({ es: plain(TEXT.es), en: plain(TEXT.en) }).replaceAll('<', '\\u003c')})</script>`) };

export default defineConfig(({ mode }) => ({
  base: mode === 'site' ? '/puedes-pararlo/' : '/',
  plugins: mode === 'site' ? [words, pages] : [words],
  build: { outDir: mode === 'site' ? 'dist-site' : 'dist', target: 'esnext', chunkSizeWarningLimit: 800, rolldownOptions: { input: ['index.html', 'save.html'] } },
}));
