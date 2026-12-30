// Keeps the installed game playable without a connection. The page always comes fresh from the network when there is one, so
// updates arrive at once; the last version that really ran is the fallback.
const NAME = 'rex-1', ANY = { ignoreSearch: true, ignoreVary: true };
const box = () => caches.open(NAME);
addEventListener('install', () => skipWaiting());
addEventListener('activate', e => e.waitUntil((async () => { for (const k of await caches.keys()) if (k !== NAME) await caches.delete(k); await clients.claim(); })()));
addEventListener('fetch', e => {
  const q = e.request, u = new URL(q.url); if (q.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/') || q.headers.has('range')) return;
  if (q.mode === 'navigate') { if (u.pathname === '/') e.respondWith(page(e)); }
  else if (u.pathname.startsWith('/assets/')) e.respondWith(asset(q));
  else e.respondWith((async () => { const c = await box(); try { const r = await fetch(q); if (r.ok) await c.put(q, r.clone()); return r; } catch (x) { return await c.match(q, ANY) || Promise.reject(x); } })());
});
async function page(e) {
  const c = await box(), old = await c.match('/', ANY), net = fetch(e.request).then(async r => { if (r.ok) await c.put('/next', r.clone()); return r; });
  if (!old) return net; e.waitUntil(net.catch(() => {}));
  return Promise.race([net.then(r => r.ok ? r : old, () => old), new Promise(f => setTimeout(f, 4000, old))]);      // on a hopeless connection the kept version starts after four seconds
}
async function asset(q) { const c = await box(), hit = await c.match(q, ANY); if (hit) return hit; const r = await fetch(q); if (r.status === 200) await c.put(q, r.clone()); return r; }
addEventListener('message', e => { if (Array.isArray(e.data?.keep)) e.waitUntil(keep(e.data.keep, e.data.all)); });
async function keep(files, all) {
  const c = await box(); for (const f of files) if (!await c.match(f, ANY)) await c.add(f);
  // a page is kept only once all it needs is here, and only if it is the page these files belong to
  const next = await c.match('/next') || await fetch('/'), html = await next.clone().text(), own = [...html.matchAll(/\/assets\/[\w.-]+/g)].map(m => m[0]);
  if (next.ok && own.length && own.every(f => files.includes(f))) { await c.put('/', next); await c.delete('/next'); if (all) for (const r of await c.keys()) { const p = new URL(r.url).pathname; if (p.startsWith('/assets/') && !files.includes(p)) await c.delete(r); } }
}
