import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
// `build` inlines everything, so dist/index.html runs by double-clicking it.
// `build:telegram` makes separate cacheable files for the hosted mini app.
// Only the hosted game can be installed or shared as a link, so only it gets these.
const HOME = 'https://play.runrexrun.workers.dev', TEXT = 'Run as a T-Rex. Jump over cacti, duck under pterosaurs and see how far you get.';
const app = { name: 'installable', transformIndexHtml: () => [
  ...[['manifest', '/manifest.webmanifest'], ['icon', '/icon-192.png'], ['apple-touch-icon', '/icon-180.png']].map(([rel, href]) => ({ tag: 'link', attrs: { rel, href } })),
  ...[['theme-color', '#1a120c'], ['description', TEXT], ['mobile-web-app-capable', 'yes'], ['apple-mobile-web-app-capable', 'yes'], ['apple-mobile-web-app-title', 'Run Rex Run'], ['apple-mobile-web-app-status-bar-style', 'black-translucent'], ['twitter:card', 'summary_large_image']].map(([name, content]) => ({ tag: 'meta', attrs: { name, content } })),
  ...[['og:type', 'website'], ['og:title', 'Run Rex Run'], ['og:description', TEXT], ['og:url', HOME], ['og:image', HOME + '/welcome.jpg']].map(([property, content]) => ({ tag: 'meta', attrs: { property, content } })),
] };
export default defineConfig(({ mode }) => mode.startsWith('telegram')
  ? { plugins: [app], publicDir: 'telegram/public', build: { outDir: mode === 'telegram' ? 'dist-telegram' : process.env.OUT || 'dist-telegram-test', emptyOutDir: true, chunkSizeWarningLimit: 9000 } }
  : { plugins: [viteSingleFile()], build: { assetsInlineLimit: 1e8, chunkSizeWarningLimit: 9000 } });
