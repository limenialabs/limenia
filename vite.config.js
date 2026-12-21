import { defineConfig } from 'vite';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const part = (n) => readFileSync(resolve(__dirname, 'src/partials', n + '.html'), 'utf8');

export default defineConfig({
  appType: 'mpa',
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: false,
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        app: resolve(__dirname, 'app/index.html'),
        verify: resolve(__dirname, 'verify/index.html'),
        docs: resolve(__dirname, 'docs/index.html'),
        evidence: resolve(__dirname, 'c/index.html'),
      },
    },
  },
  server: { proxy: { '/api': 'http://localhost:8787' } },
  plugins: [{
    name: 'limenia-partials',
    transformIndexHtml: (html) => html.replace('<!--NAV-->', part('nav')).replace('<!--FOOTER-->', part('footer')),
  }],
});
