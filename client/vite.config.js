import { defineConfig } from 'vite';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  base: './',
  publicDir: '../public',
  // Vite injects CSS via the development server. Production only allows external CSS.
  plugins: [{
    name: 'dev-style-injection',
    apply: 'serve',
    transformIndexHtml: html => html.replace("style-src 'self'", "style-src 'self' 'unsafe-inline'"),
  }, {
    name: 'narrated-walkthrough',
    apply: 'build',
    async generateBundle() {
      const source = await readFile(new URL('../docs/walkthrough.mp4', import.meta.url));
      this.emitFile({ type: 'asset', fileName: 'walkthrough.mp4', source });
    },
  }],
  server: {
    fs: { allow: ['.', '../public', '../src', '../artifacts', '../node_modules'].map(
      dir => fileURLToPath(new URL(dir, import.meta.url))) },
  },
  worker: { format: 'es' },
  build: { sourcemap: false, reportCompressedSize: false },
});
