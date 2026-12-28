/* GENERATED FILE. Edit tools/sw.template.js and run python3 tools/build_pwa.py. */
const PRECACHE_FILES = __PRECACHE_FILES__;
const SCOPE = self.registration.scope;
const CACHE_NAME = 'polka-offline-assets:' + SCOPE;
const assets = new Map(Object.entries(PRECACHE_FILES).map(([name, revision]) => {
  const url = new URL(name, SCOPE).href;
  return [url, {url, key:url + '?v=' + revision, revision}];
}));

// Old releases used a single version for the entire library. Only migrate
// caches belonging to this installation, and verify each file before reuse.
async function legacyCaches() {
  const names = [];
  for (const name of await caches.keys()) {
    if (!/^polka-offline-[a-f0-9]{16}$/.test(name)) continue;
    const cache = await caches.open(name);
    if (await cache.match(new URL('index.html', SCOPE), {ignoreSearch:true})) names.push(name);
  }
  return names;
}

async function matchesRevision(response, revision) {
  const bytes = await response.clone().arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest, 0, 8), b => b.toString(16).padStart(2, '0')).join('') === revision;
}

async function storeFile(cache, legacy, {url, key, revision}) {
  for (const old of legacy) {
    const saved = await old.match(url, {ignoreSearch:true});
    if (saved && await matchesRevision(saved, revision)) {
      return cache.put(key, saved);
    }
  }
  // URLs already include the content revision. Reuse the browser's HTTP
  // cache if the page just loaded the same script during first installation.
  const response = await fetch(key, {cache:self.registration.active ? 'reload' : 'default'});
  if (!response.ok || !await matchesRevision(response, revision)) {
    throw new Error('Invalid offline file: ' + url);
  }
  await cache.put(key, response);
}

// The active worker only reads its own revisions. A failed install can be
// resumed without overwriting a single file used by the current reader.
async function installLibrary() {
  const cache = await caches.open(CACHE_NAME);
  const saved = new Set((await cache.keys()).map(req => req.url));
  const pending = Array.from(assets.values()).filter(file => !saved.has(file.key));
  const legacy = await Promise.all((await legacyCaches()).map(name => caches.open(name)));
  async function download() {
    try {
      while (pending.length) await storeFile(cache, legacy, pending.pop());
    } catch (error) {
      pending.length = 0;
      throw error;
    }
  }
  await Promise.all(Array.from({length:6}, download));
}

self.addEventListener('install', event => event.waitUntil(installLibrary()));

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    const keep = new Set(Array.from(assets.values(), file => file.key));
    const stale = (await cache.keys()).filter(req => !keep.has(req.url));
    await Promise.all(stale.map(req => cache.delete(req)));
    await Promise.all((await legacyCaches()).map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', event => {
  if (event.data?.type === 'SKIP_WAITING') event.waitUntil(self.skipWaiting());
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET' || !req.url.startsWith(SCOPE)) return;
  const url = new URL(req.url);
  url.search = '';
  url.hash = '';
  if (req.mode === 'navigate' && url.href === SCOPE) url.pathname += 'index.html';
  const key = assets.get(url.href)?.key;
  if (!key) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    return await cache.match(key, {ignoreVary:true}) || fetch(req);
  })());
});
