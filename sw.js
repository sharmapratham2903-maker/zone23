/* Project 33 on this device. The page and its two picture files are kept here, so it opens at once and with no network. Each open
   asks the live page (4 KB) which build it is; a newer one is fetched behind the open one, whole or not at all, and is there the
   next time. MENU, UPDATE NOW gets it at once. */
const CACHE = 'p33', HOME = new URL('./', self.location).pathname, BUILD = HOME + '__build', KEEP = ['manifest.webmanifest', 'icon-192.png', 'icon-512.png'];
const PART = /^p-[0-9a-f]{12}\.js$/;                    // a picture file: its name changes with what is in it, so a kept one is never stale
const buildOf = text => (text.match(/name="p33-build" content="([^"]+)"/) || [])[1] || '';

// the live page, kept for the next open. 'reload' goes past every cache; the first time the copy that the browser has just loaded will do
async function fresh(mode = 'reload') {
  const response = await fetch(HOME, { cache: mode });
  if (!response.ok || !(response.headers.get('content-type') || '').includes('html')) throw new Error('http ' + response.status);
  const keep = response.clone(), text = await response.clone().text(), build = buildOf(text);
  if (!build) return response;                         // not the app (the sign-in page of a hotel network, say): show it, keep nothing
  const cache = await caches.open(CACHE), parts = [...text.matchAll(/<script src="(p-[0-9a-f]{12}\.js)">/g)].map(m => HOME + m[1]);
  for (const part of parts) if (!(await cache.match(part))) {
    const file = await fetch(part); if (!file.ok) throw new Error('part ' + file.status);
    await cache.put(part, file);
  }
  await cache.put(HOME, keep); await cache.put(BUILD, new Response(build));
  for (const old of await cache.keys()) { const path = new URL(old.url).pathname; if (PART.test(path.slice(HOME.length)) && !parts.includes(path)) await cache.delete(old); }
  return response;
}
async function check() {
  const cache = await caches.open(CACHE), had = await cache.match(BUILD), have = had ? await had.text() : '';
  const response = await fetch(HOME + '?v=' + Date.now(), { cache: 'no-store', headers: { Range: 'bytes=0-4095' } });
  const reader = response.body.getReader(), decoder = new TextDecoder(); let text = '';
  while (text.length < 32768 && !buildOf(text)) { const { value, done } = await reader.read(); if (done) break; text += decoder.decode(value, { stream: true }); }
  reader.cancel().catch(() => {});
  const live = buildOf(text); if (live && live !== have) await fresh();
}
// the kept page, or the network's when nothing is kept (or the store fails)
async function page(request) {
  try { const kept = await (await caches.open(CACHE)).match(HOME); if (kept) return kept; } catch (e) {}
  return fetch(request);
}
self.addEventListener('install', event => event.waitUntil((async () => { await fresh('default'); await (await caches.open(CACHE)).addAll(KEEP); await self.skipWaiting(); })()));
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', event => {
  const request = event.request, url = new URL(request.url), name = url.pathname.slice(HOME.length);
  if (request.method !== 'GET' || url.origin !== self.location.origin || !url.pathname.startsWith(HOME) || url.searchParams.has('v') || request.headers.has('range')) return;
  if (name === '' || name === 'index.html') {
    if (request.mode !== 'navigate' && request.cache === 'reload') event.respondWith(fresh().catch(() => fetch(request)));   // MENU, UPDATE NOW
    else { const answer = page(request); event.respondWith(answer); event.waitUntil(answer.then(check).catch(() => {})); }
  } else if (PART.test(name) || KEEP.includes(name)) event.respondWith(caches.match(request, { ignoreSearch: true }).then(kept => kept || fetch(request)));
});
