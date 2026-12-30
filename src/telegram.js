import './ranking.css';
import { host } from './host.js';
import { PHONE } from './profile.js';
import { use, show } from './full.js';
const $ = id => document.getElementById(id);
const SDK = 'https://telegram.org/js/telegram-web-app.js?65';
// Telegram adds these parameters when it opens the app; its script keeps a copy for reloads.
const inside = () => { if (/tgWebApp/.test(location.hash)) return true; try { return !!sessionStorage.getItem('__telegram__initParams'); } catch { return false; } };

/** Load Telegram's script and return a function that hooks it up to the game. Outside Telegram the game simply plays without a ranking. */
export async function connect() {
  if (!window.Telegram?.WebApp && inside()) await new Promise(done => { const s = document.createElement('script'); s.src = SDK; s.onload = s.onerror = done; setTimeout(done, 4000); document.head.append(s); });
  const app = window.Telegram?.WebApp; if (!app?.initData) return null;
  const at = (v, f) => { try { if (app.isVersionAtLeast(v)) return f(); } catch (e) { console.warn('Telegram', e); } };   // older Telegram versions lack some of these
  at('6.0', () => app.ready()); at('6.0', () => app.expand());
  at('6.1', () => { app.setHeaderColor('#1a120c'); app.setBackgroundColor('#1a120c'); }); at('7.10', () => app.setBottomBarColor('#1a120c'));
  at('7.7', () => app.disableVerticalSwipes());                                 // otherwise swiping down to duck closes the game
  if (PHONE && ['ios', 'android', 'android_x'].includes(app.platform)) at('8.0', () => app.requestFullscreen());
  if (app.initDataUnsafe?.start_param === 'fps') host.showFps = true;
  host.haptic = k => at('6.1', () => k === 'crash' ? app.HapticFeedback.notificationOccurred('error') : app.HapticFeedback.impactOccurred(k === 'land' ? 'heavy' : 'light'));
  const full = { can: false, on: () => !!app.isFullscreen, set: v => v ? app.requestFullscreen() : app.exitFullscreen() };
  at('8.0', () => { full.can = true; app.onEvent('fullscreenChanged', show); app.onEvent('fullscreenFailed', e => { if (e?.error === 'UNSUPPORTED') full.can = false; show(); }); }); use(full);
  return game => {
    at('8.0', () => { app.onEvent('deactivated', () => game.away(true)); app.onEvent('activated', () => game.away(false)); }); for (const e of ['fullscreenChanged', 'viewportChanged']) at('6.1', () => app.onEvent(e, () => game.size()));
    ranking(app, at, game);
  };
}

function ranking(app, at, { g, fmt }) {
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }, num = n => n.toLocaleString('en-US');
  const call = async (path, body, o = {}) => {
    const r = await fetch('/api/' + path, { method: body ? 'POST' : 'GET', headers: { Authorization: 'tma ' + app.initData, ...(body && { 'Content-Type': 'application/json' }) }, body: body && JSON.stringify(body), ...o });
    if (!r.ok) throw Object.assign(new Error(path + ' ' + r.status), { status: r.status }); return r.json();
  };
  const best = n => { g.hi = n; $('hi').textContent = fmt(n); try { localStorage.setItem('hc.best', n); } catch {} };

  // ---- the board ----
  const board = el('section'), list = el('ol'), mine = el('div', 'mine'), close = el('button', '', 'Close'), head = el('header'); board.id = 'board'; board.hidden = mine.hidden = true;
  head.append(el('h2', '', 'Ranking'), close); board.append(head, list, mine); document.body.append(board);
  const row = (e, p) => { e.replaceChildren(el('span', 'n', p.rank), el('span', 'who', p.name), el('span', 'm', num(p.best) + ' m')); return e; };
  const hide = () => { board.hidden = true; at('6.1', () => app.BackButton.hide()); };
  const show = async () => {
    board.hidden = false; mine.hidden = true; list.replaceChildren(el('p', 'note', 'Loading the ranking…')); at('6.1', () => app.BackButton.show());
    try {
      if (pending) await send();
      const { top, me } = await call('top'); if (me) best(me.best);
      list.replaceChildren(...top.map(p => row(el('li', p.me ? 'me' : ''), p))); if (!top.length) list.append(el('p', 'note', 'Nobody has a score yet. Finish a run to be the first.'));
      if (me && !top.some(p => p.me)) { row(mine, { ...me, name: 'You' }); mine.hidden = false; }
    } catch (e) { const again = el('button', 'act', 'Try again'); again.onclick = show; list.replaceChildren(el('p', 'note', why(e, 'The ranking could not be loaded.')), again); }
  };
  close.onclick = hide; at('6.1', () => app.BackButton.onClick(hide));
  addEventListener('keydown', e => { if (!board.hidden) { e.stopPropagation(); if (e.code === 'Escape') hide(); } }, true);
  const why = (e, text) => e.status === 401 ? 'Telegram no longer recognises this session. Close the game and open it again.' : `${text} Check your connection.`;

  // ---- scores: every run uses a one-time ticket fetched beforehand, so a slow network cannot spoil it ----
  let expired = false, ticket = null, pending = null, sending = null; const fresh = () => ticket ||= call('run', {}).then(r => r.run).catch(e => { expired = e.status === 401; return (ticket = null); });
  const line = el('p'), retry = el('button', 'act', 'Try again'), open = el('button', 'act', 'Ranking'), menu = el('button', '', 'Ranking'); line.id = 'rank'; retry.hidden = true; retry.onclick = () => send(); open.onclick = menu.onclick = show; open.style.marginRight = '10px';
  const acts = el('div'); acts.append(open, retry); $('best').after(line, acts); menu.id = 'ranks'; $('play').after(menu);
  const send = () => sending ||= (async () => {
    const s = pending; retry.hidden = true; line.textContent = 'Saving your score…';
    try {
      s.run ||= await s.ticket; if (!s.run) throw Object.assign(new Error('no ticket'), { status: expired ? 401 : 400 });
      const r = await call('score', { run: s.run, dist: s.dist }, { keepalive: true }); if (pending === s) pending = null; best(r.best); line.textContent = `You are number ${num(r.rank)} in the ranking`;
    } catch (e) {
      const final = e.status >= 400 && e.status < 500 && e.status !== 429 && e.status !== 401; if (final && pending === s) pending = null; retry.hidden = final || e.status === 401;
      line.textContent = final ? 'This run could not be checked with the server, so it does not count in the ranking.' : why(e, 'Your score is not saved yet.');
    }
    return s;
  })().then(s => { sending = null; fresh(); if (pending && pending !== s) return send(); });
  host.begin = () => { fresh(); };
  host.died = d => { if (!pending || pending.dist < d) pending = { dist: d, ticket, run: null }; ticket = null; send(); };        // an unsaved better run is kept and tried again
  fresh(); call('top?me').then(({ me }) => { best(me?.best || 0); }).catch(() => {});
}
