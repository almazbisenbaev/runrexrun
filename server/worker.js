// Score server. Telegram signs who the player is; this checks the signature, times each run and keeps the best distance.
import { reach } from '../src/limits.js';
const DAY = 86400, enc = new TextEncoder();
const json = (o, status = 200) => Response.json(o, { status, headers: { 'Cache-Control': 'no-store' } });
const key = (raw, use) => crypto.subtle.importKey('raw', raw, { name: 'HMAC', hash: 'SHA-256' }, false, [use]);

/** The player from a signed Telegram launch, or null. https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app */
export async function identify(initData, token, now = Date.now() / 1000) {
  if (!initData || initData.length > 8192) return null;
  const all = [...new URLSearchParams(initData)], keys = all.map(p => p[0]), q = new Map(all), hash = q.get('hash') || ''; if (new Set(keys).size !== keys.length || !/^[0-9a-f]{64}$/.test(hash)) return null;
  const text = all.filter(p => p[0] !== 'hash').map(([k, v]) => `${k}=${v}`).sort().join('\n');
  const secret = await crypto.subtle.sign('HMAC', await key(enc.encode('WebAppData'), 'sign'), enc.encode(token));
  if (!await crypto.subtle.verify('HMAC', await key(secret, 'verify'), Uint8Array.from(hash.match(/../g), h => parseInt(h, 16)), enc.encode(text))) return null;
  const age = now - +q.get('auth_date'); if (!(age > -300 && age < DAY)) return null;
  let u; try { u = JSON.parse(q.get('user')); } catch { return null; } if (!Number.isSafeInteger(u?.id) || u.id <= 0) return null;
  const clean = s => String(s || '').replace(/[\p{Cc}\p{Cf}\p{Co}\p{Zl}\p{Zp}]/gu, '').replace(/\p{M}{3,}/gu, '').trim(), first = [...clean(u.first_name)].slice(0, 24).join(''), last = [...clean(u.last_name)][0];
  return { id: u.id, name: (first + (last ? ` ${last}.` : '')) || 'Player' };                    // first name and an initial are all the ranking ever shows
}
const RANK = 'SELECT p.best, 1 + (SELECT count(*) FROM players o WHERE o.best > p.best OR (o.best = p.best AND o.best_at < p.best_at)) AS rank FROM players p WHERE p.id = ?';

// ---- the bot's chats: people who write to it, and groups that add it or send /play, get the banner and a Play button ----
const HELLO = 'The classic Dino game, now in 3D';
const secret = async token => [...new Uint8Array(await crypto.subtle.sign('HMAC', await key(enc.encode(token), 'sign'), enc.encode('webhook')))].map(b => b.toString(16).padStart(2, '0')).join('');   // proves a message really comes from Telegram
const same = (a, b) => { const x = enc.encode(a), y = enc.encode(b); return x.length === y.length && crypto.subtle.timingSafeEqual(x, y); };
const invited = (m, env) => m.new_chat_members?.some(u => String(u.id) === env.BOT_TOKEN.split(':')[0]) || m.group_chat_created;
async function bot(req, env, route) {
  if (route === 'POST /api/bot') {
    if (!same(req.headers.get('X-Telegram-Bot-Api-Secret-Token') || '', await secret(env.BOT_TOKEN))) return json({ error: 'not from Telegram' }, 401);
    const m = (await req.json().catch(() => ({}))).message, alone = m?.chat?.type === 'private'; if (!alone && !['group', 'supergroup'].includes(m?.chat?.type)) return json({});
    const [, cmd, , to, rest] = /^\/(\w+)(@(\w+))?(?:\s+(.*))?$/s.exec(m.text || '') || [], us = to?.toLowerCase() === env.BOT.toLowerCase(), hello = alone ? cmd === 'start' || cmd === 'help' || cmd === 'play' : invited(m, env) || (cmd === 'play' && (us || !to)) || (us && (cmd === 'help' || (cmd === 'start' && !rest)));
    if (!alone && !hello) return json({});                                     // in a group the bot speaks only when asked. "/start" with a value comes right after being added, which has its own reply
    // Telegram allows buttons that hold the game itself only in private chats; in groups the button is a link that opens the game over the group
    const play = alone ? { web_app: { url: env.HOME } } : { url: `https://t.me/${env.BOT}?startapp` }, where = { chat_id: m.chat.id, ...(m.is_topic_message && { message_thread_id: m.message_thread_id }), reply_markup: { inline_keyboard: [[{ text: 'Play', ...play }]] } };
    return json(hello ? { method: 'sendPhoto', photo: env.HOME + '/welcome.jpg', caption: HELLO, ...where } : { method: 'sendMessage', text: 'Ready to run?', ...where });      // the answer to Telegram is itself the reply
  }
  // Connects the bot to this server. Anyone may call it, because it can only ever set this one address; a bot that already answers elsewhere is left alone.
  const tg = async (method, body = {}) => { const r = await (await fetch(`${env.TELEGRAM || 'https://api.telegram.org'}/bot${env.BOT_TOKEN}/${method}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).json(); if (!r.ok) throw new Error(`${method}: ${r.description}`); return r.result; };
  const hook = env.HOME + '/api/bot', now = await tg('getWebhookInfo'), me = await tg('getMe'); if (now.url && now.url !== hook) return json({ error: 'this bot already answers from another address' }, 409);
  if (!now.url) await tg('setWebhook', { url: hook, secret_token: await secret(env.BOT_TOKEN), allowed_updates: ['message'], max_connections: 20, drop_pending_updates: true });
  if (!(await tg('getMyCommands')).length) await tg('setMyCommands', { commands: [{ command: 'play', description: 'Play the game' }] });     // people see it when they type / in a group
  return json({ bot: me.username, expected: env.BOT, connected: true, groups: !!me.can_join_groups, main_app: !!me.has_main_web_app, last_error: now.last_error_message || null });
}

async function api(req, env, url) {
  if (!env.BOT_TOKEN) return json({ error: 'BOT_TOKEN is not set' }, 500);
  if (['POST /api/bot', 'POST /api/bot/connect'].includes(`${req.method} ${url.pathname}`)) return bot(req, env, `${req.method} ${url.pathname}`);
  const me = await identify((req.headers.get('Authorization') || '').replace(/^tma /, ''), env.BOT_TOKEN); if (!me) return json({ error: 'not signed in' }, 401);
  const now = Date.now(), route = `${req.method} ${url.pathname}`, body = async () => { try { return JSON.parse((await req.text()).slice(0, 500)) || {}; } catch { return {}; } };
  if (route === 'POST /api/run') {
    const { n } = await env.DB.prepare('SELECT count(*) AS n FROM runs WHERE player = ? AND started > ?').bind(me.id, now - 60000).first(); if (n >= 30) return json({ error: 'slow down' }, 429);
    const run = crypto.randomUUID(); await env.DB.batch([env.DB.prepare('DELETE FROM runs WHERE player = ? AND started < ?').bind(me.id, now - DAY * 1000), env.DB.prepare('INSERT INTO runs (id, player, started) VALUES (?, ?, ?)').bind(run, me.id, now)]); return json({ run });
  }
  if (route === 'POST /api/score') {
    const { run, dist } = await body(); if (typeof run !== 'string' || !Number.isSafeInteger(dist) || dist < 0) return json({ error: 'bad request' }, 400);
    const row = await env.DB.prepare('SELECT started, dist FROM runs WHERE id = ? AND player = ?').bind(run, me.id).first(); if (!row) return json({ error: 'unknown run' }, 404);
    if (row.dist !== null && row.dist !== dist) return json({ error: 'run already used' }, 409);
    if (dist > reach((now - row.started) / 1000 + 8) * 1.05 + 10) return json({ error: 'not possible in that time' }, 422);
    // a ticket counts once; sending the same result again (after a lost reply) is harmless
    const [, , r] = await env.DB.batch([
      env.DB.prepare('UPDATE runs SET dist = ? WHERE id = ? AND player = ? AND dist IS NULL').bind(dist, run, me.id),
      env.DB.prepare('INSERT INTO players (id, name, best, best_at) SELECT ?1, ?2, ?3, ?4 FROM runs WHERE id = ?5 AND dist = ?3 ON CONFLICT (id) DO UPDATE SET name = excluded.name, best_at = CASE WHEN excluded.best > best THEN excluded.best_at ELSE best_at END, best = max(best, excluded.best)').bind(me.id, me.name, dist, now, run),
      env.DB.prepare(RANK).bind(me.id)]);
    return r.results[0] ? json(r.results[0]) : json({ error: 'run already used' }, 409);
  }
  if (route === 'GET /api/top') {
    const mine = await env.DB.prepare(RANK).bind(me.id).first(); if (url.searchParams.has('me')) return json({ me: mine });
    const { results } = await env.DB.prepare('SELECT id, name, best FROM players ORDER BY best DESC, best_at LIMIT 50').all();
    return json({ top: results.map((p, i) => ({ rank: i + 1, name: p.name, best: p.best, me: p.id === me.id })), me: mine });
  }
  return json({ error: 'not found' }, 404);
}
export default { async fetch(req, env) { const url = new URL(req.url); if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(req); try { return await api(req, env, url); } catch (e) { console.error(e); return json({ error: 'server error' }, 500); } } };
