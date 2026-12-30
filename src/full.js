// The full screen button. It appears only where full screen is possible: iPhone browsers do not offer it, and an app opened
// from the home screen already has it. Inside Telegram the same button goes through Telegram's own full screen.
const d = document, el = d.documentElement, b = d.getElementById('full');
let way = {
  can: !!(d.fullscreenEnabled || d.webkitFullscreenEnabled) && !matchMedia('(display-mode: fullscreen)').matches,
  on: () => !!(d.fullscreenElement || d.webkitFullscreenElement),
  set: v => v ? (el.requestFullscreen ? el.requestFullscreen({ navigationUI: 'hide' }) : el.webkitRequestFullscreen()) : (d.exitFullscreen || d.webkitExitFullscreen).call(d),
};
export const show = () => { const on = way.on(); b.hidden = !way.can; b.classList.toggle('on', on); b.setAttribute('aria-label', on ? 'Leave full screen' : 'Full screen'); b.title = on ? 'Leave full screen' : 'Full screen'; };
export const toggle = async () => { if (way.can) try { await way.set(!way.on()); } catch (e) { console.warn('Full screen', e); } show(); };
export const use = w => { way = w; show(); };
b.onclick = () => { toggle(); b.blur(); }; for (const n of ['fullscreenchange', 'webkitfullscreenchange']) d.addEventListener(n, show); show();
