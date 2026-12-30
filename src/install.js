// Lets people who play in a browser keep the game as an app. Not used inside Telegram or in the offline file.
const $ = id => document.getElementById(id), nav = navigator; let offer = null, web = false;
const installed = () => nav.standalone === true || matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: fullscreen)').matches && !document.fullscreenElement;
const apple = /iPhone|iPad|iPod/.test(nav.userAgent) || (nav.platform === 'MacIntel' && nav.maxTouchPoints > 1);
const show = () => { $('install').hidden = !web || installed() || !(offer || apple); };
export function listen() { addEventListener('beforeinstallprompt', e => { e.preventDefault(); offer = e; show(); }); addEventListener('appinstalled', () => { offer = null; show(); }); }
export function begin() {
  web = true; show(); const how = $('how'); for (const n of ['keydown', 'keyup']) how.addEventListener(n, e => e.stopPropagation());   // keys pressed in the panel must not start a run
  $('install').onclick = async e => { e.currentTarget.blur(); if (offer) { const o = offer; offer = null; await o.prompt(); await o.userChoice; show(); } else how.showModal(); };
  how.onclick = e => { if (e.target === how || e.target.tagName === 'BUTTON') how.close(); };
  if (!nav.serviceWorker) return;
  nav.serviceWorker.register('/sw.js').then(() => nav.serviceWorker.ready).then(r => {
    // once the game runs, exactly the files this device used are kept for playing offline
    const keep = all => r.active?.postMessage({ keep: performance.getEntriesByType('resource').map(e => new URL(e.name)).filter(u => u.origin === location.origin && u.pathname.startsWith('/assets/')).map(u => u.pathname), all });
    setTimeout(keep, 3000, false); setTimeout(keep, 25000, true);
  }).catch(e => console.warn('Offline play unavailable', e));
}
