import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
// `build` inlines everything, so dist/index.html runs by double-clicking it.
// `build:telegram` makes separate cacheable files for the hosted mini app.
export default defineConfig(({ mode }) => mode.startsWith('telegram')
  ? { publicDir: 'telegram/public', build: { outDir: mode === 'telegram' ? 'dist-telegram' : process.env.OUT || 'dist-telegram-test', emptyOutDir: true, chunkSizeWarningLimit: 9000 } }
  : { plugins: [viteSingleFile()], build: { assetsInlineLimit: 1e8, chunkSizeWarningLimit: 9000 } });
