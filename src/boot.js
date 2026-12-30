import { PHONE, HOSTED } from './profile.js';
import { loadRex } from './rex.js';
import { listen, begin } from './install.js';
const $ = id => document.getElementById(id);
if (HOSTED) listen();
// Let the loading message paint before the heavy scene set-up blocks the page.
setTimeout(async () => {
  try {
    const tg = HOSTED ? import('./telegram.js').then(m => m.connect()) : null;
    await Promise.all([loadRex(PHONE), tg]);
    const game = await import('./main.js'); if (HOSTED) { const hook = await tg; if (hook) hook(game); else begin(); }
  } catch (e) { console.error(e); const l = $('load'); if (!/WebGL/.test(l.textContent)) l.textContent = 'The scene could not start. Reload to try again.'; }
}, 60);
