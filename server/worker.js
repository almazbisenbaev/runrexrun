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

async function api(req, env, url) {
  if (!env.BOT_TOKEN) return json({ error: 'BOT_TOKEN is not set' }, 500);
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
