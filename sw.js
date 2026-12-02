/* GENERATED FILE. Edit tools/sw.template.js and run python3 tools/build_pwa.py. */
const BUILD_ID = '4944a8c86ae17c58';
const CACHE_NAME = 'polka-offline-' + BUILD_ID;
const PRECACHE_FILES = [
  "./index.html?v=4944a8c86ae17c58",
  "./pwa.js?v=4944a8c86ae17c58",
  "./pwa.css?v=4944a8c86ae17c58",
  "./notes-transfer.js?v=4944a8c86ae17c58",
  "./theory-map.js?v=4944a8c86ae17c58",
  "./extended-search.js?v=4944a8c86ae17c58",
  "./theory-map-legacy.js",
  "./data/theory-map.json",
  "./manifest.webmanifest",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-512.png",
  "./icons/apple-touch-icon.png",
  "./data/art/frontispiece.webp",
  "./data/art/shelf-vignettes.webp",
  "./data/art/milton/milton01.webp",
  "./data/art/milton/milton02.webp",
  "./data/art/milton/milton03.webp",
  "./data/art/milton/milton04.webp",
  "./data/art/milton/milton05.webp",
  "./data/art/milton/milton06.webp",
  "./data/art/milton/milton07.webp",
  "./data/art/milton/milton08.webp",
  "./data/art/milton/milton09.webp",
  "./data/art/milton/milton10.webp",
  "./data/art/milton/milton11.webp",
  "./data/art/milton/milton12.webp",
  "./data/art/milton/milton13.webp",
  "./data/art/milton/milton14.webp",
  "./data/art/milton/milton15.webp",
  "./data/art/milton/milton16.webp",
  "./data/art/milton/milton17.webp",
  "./data/art/milton/milton18.webp",
  "./data/art/milton/milton19.webp",
  "./data/art/milton/milton20.webp",
  "./data/art/milton/milton21.webp",
  "./data/art/milton/milton22.webp",
  "./data/art/milton/milton23.webp",
  "./data/art/milton/milton24.webp",
  "./data/art/milton/milton25.webp",
  "./data/art/milton/milton26.webp",
  "./data/art/milton/milton27.webp",
  "./data/art/milton/milton28.webp",
  "./data/art/milton/milton29.webp",
  "./data/art/milton/milton30.webp",
  "./data/art/milton/milton31.webp",
  "./data/art/milton/milton32.webp",
  "./data/art/milton/milton33.webp",
  "./data/art/milton/milton34.webp",
  "./data/art/milton/milton35.webp",
  "./data/art/milton/milton36.webp",
  "./data/art/milton/milton37.webp",
  "./data/art/milton/milton38.webp",
  "./data/art/milton/milton39.webp",
  "./data/art/milton/milton40.webp",
  "./data/art/milton/milton41.webp",
  "./data/art/milton/milton42.webp",
  "./data/art/milton/milton43.webp",
  "./data/art/milton/milton44.webp",
  "./data/art/milton/milton45.webp",
  "./data/art/milton/milton46.webp",
  "./data/art/milton/milton47.webp",
  "./data/art/milton/milton48.webp",
  "./data/art/milton/milton49.webp",
  "./data/art/milton/milton50.webp",
  "./data/art/milton/ornaments.webp",
  "./data/homer-dictionary.html",
  "./data/art/homer/flaxman-odyssey-345.webp",
  "./data/art/homer/flaxman-odyssey-346.webp",
  "./data/art/homer/flaxman-odyssey-347.webp",
  "./data/art/homer/flaxman-odyssey-348.webp",
  "./data/art/homer/flaxman-odyssey-350.webp",
  "./data/art/homer/flaxman-odyssey-351.webp",
  "./data/art/homer/flaxman-odyssey-352.webp",
  "./data/art/homer/flaxman-odyssey-353.webp",
  "./data/art/homer/flaxman-odyssey-355.webp",
  "./data/art/homer/flaxman-odyssey-356.webp",
  "./data/art/homer/flaxman-odyssey-357.webp",
  "./data/art/homer/flaxman-odyssey-358.webp",
  "./data/art/homer/flaxman-odyssey-359.webp",
  "./data/art/homer/flaxman-odyssey-361.webp",
  "./data/art/homer/flaxman-odyssey-362.webp",
  "./data/art/homer/flaxman-odyssey-363.webp",
  "./data/art/homer/flaxman-odyssey-364.webp",
  "./data/art/homer/flaxman-odyssey-366.webp",
  "./data/art/homer/flaxman-odyssey-367.webp",
  "./data/art/homer/flaxman-odyssey-368.webp",
  "./data/art/homer/flaxman-odyssey-369.webp",
  "./data/art/homer/flaxman-odyssey-370.webp",
  "./data/art/homer/flaxman-odyssey-371.webp",
  "./data/art/homer/flaxman-odyssey-372.webp",
  "./data/art/homer/flaxman-odyssey-373.webp",
  "./data/art/homer/flaxman-odyssey-375.webp",
  "./data/art/homer/flaxman-odyssey-376.webp",
  "./data/art/homer/flaxman-odyssey-377.webp",
  "./data/art/homer/flaxman-odyssey-378.webp",
  "./data/art/homer/il04.webp",
  "./data/art/homer/il21.webp",
  "./data/art/homer/il51.webp",
  "./data/art/homer/iliad-cover.webp",
  "./data/art/homer/illus-176-plate.webp",
  "./data/art/homer/illus-262.webp",
  "./data/art/homer/odyssey-cover.webp",
  "./data/art/homer/pikov-000.webp",
  "./data/art/homer/pikov-000_cover.webp",
  "./data/art/homer/pikov-001.webp",
  "./data/art/homer/pikov-01.webp",
  "./data/art/homer/pikov-02.webp",
  "./data/art/homer/pikov-03.webp",
  "./data/art/homer/pikov-04.webp",
  "./data/art/homer/pikov-05.webp",
  "./data/art/homer/pikov-06.webp",
  "./data/art/homer/pikov-07.webp",
  "./data/art/homer/pikov-08.webp",
  "./data/art/homer/pikov-09.webp",
  "./data/art/homer/pikov-10.webp",
  "./data/art/homer/pikov-11.webp",
  "./data/art/homer/pikov-12.webp",
  "./data/art/homer/pikov-13.webp",
  "./data/art/homer/pikov-14.webp",
  "./data/art/homer/pikov-15.webp",
  "./data/art/homer/pikov-16.webp",
  "./data/art/homer/pikov-17.webp",
  "./data/art/homer/pikov-18.webp",
  "./data/art/homer/pikov-19.webp",
  "./data/art/homer/pikov-20.webp",
  "./data/art/homer/pikov-21.webp",
  "./data/art/homer/pikov-22.webp",
  "./data/art/homer/pikov-23.webp",
  "./data/art/homer/pikov-24.webp",
  "./data/art/homer/pikov-25.webp",
  "./data/art/pushkin/cover.webp",
  "./data/art/pushkin/frontispiece.webp",
  "./data/art/pushkin/plate-0.webp",
  "./data/art/pushkin/plate-1.webp",
  "./data/art/pushkin/plate-2.webp",
  "./data/art/pushkin/plate-3.webp",
  "./data/art/pushkin/plate-4.webp",
  "./data/art/pushkin/plate-5.webp",
  "./data/art/pushkin/plate-6.webp",
  "./data/art/pushkin/plate-7.webp",
  "./data/art/bakhtin/3-image1.webp",
  "./data/art/bakhtin/3-image10.webp",
  "./data/art/bakhtin/3-image11.webp",
  "./data/art/bakhtin/3-image2.webp",
  "./data/art/bakhtin/3-image3.webp",
  "./data/art/bakhtin/3-image4.webp",
  "./data/art/bakhtin/3-image5.webp",
  "./data/art/bakhtin/3-image6.webp",
  "./data/art/bakhtin/3-image7.webp",
  "./data/art/bakhtin/3-image8.webp",
  "./data/art/bakhtin/3-image9.webp",
  "./data/art/bakhtin/41-image1.webp",
  "./data/art/bakhtin/41-image2.webp",
  "./data/art/bakhtin/42-image1.webp",
  "./data/art/bakhtin/42-image10.webp",
  "./data/art/bakhtin/42-image11.webp",
  "./data/art/bakhtin/42-image2.webp",
  "./data/art/bakhtin/42-image3.webp",
  "./data/art/bakhtin/42-image4.webp",
  "./data/art/bakhtin/42-image5.webp",
  "./data/art/bakhtin/42-image6.webp",
  "./data/art/bakhtin/42-image7.webp",
  "./data/art/bakhtin/42-image8.webp",
  "./data/art/bakhtin/42-image9.webp",
  "./data/b-apelsiny.js?v=4944a8c86ae17c58",
  "./data/b-bakhtin3.js?v=4944a8c86ae17c58",
  "./data/b-bakhtin41.js?v=4944a8c86ae17c58",
  "./data/b-bakhtin42.js?v=4944a8c86ae17c58",
  "./data/b-barthes.js?v=4944a8c86ae17c58",
  "./data/b-boris-studies.js?v=4944a8c86ae17c58",
  "./data/b-e_about.js?v=4944a8c86ae17c58",
  "./data/b-e_alcestis.js?v=4944a8c86ae17c58",
  "./data/b-e_andromache.js?v=4944a8c86ae17c58",
  "./data/b-e_bacchae.js?v=4944a8c86ae17c58",
  "./data/b-e_bacchaez.js?v=4944a8c86ae17c58",
  "./data/b-e_cyclops.js?v=4944a8c86ae17c58",
  "./data/b-e_electra.js?v=4944a8c86ae17c58",
  "./data/b-e_hecuba.js?v=4944a8c86ae17c58",
  "./data/b-e_helena.js?v=4944a8c86ae17c58",
  "./data/b-e_heracles.js?v=4944a8c86ae17c58",
  "./data/b-e_heraclidae.js?v=4944a8c86ae17c58",
  "./data/b-e_hippolytus.js?v=4944a8c86ae17c58",
  "./data/b-e_ion.js?v=4944a8c86ae17c58",
  "./data/b-e_iphaul.js?v=4944a8c86ae17c58",
  "./data/b-e_iphtaur.js?v=4944a8c86ae17c58",
  "./data/b-e_medea.js?v=4944a8c86ae17c58",
  "./data/b-e_orestes.js?v=4944a8c86ae17c58",
  "./data/b-e_phoenissae.js?v=4944a8c86ae17c58",
  "./data/b-e_rhesus.js?v=4944a8c86ae17c58",
  "./data/b-e_supplices.js?v=4944a8c86ae17c58",
  "./data/b-e_troades.js?v=4944a8c86ae17c58",
  "./data/b-frye.js?v=4944a8c86ae17c58",
  "./data/b-gulliver.js?v=4944a8c86ae17c58",
  "./data/b-homer.js?v=4944a8c86ae17c58",
  "./data/b-ne.js?v=4944a8c86ae17c58",
  "./data/b-paradise.js?v=4944a8c86ae17c58",
  "./data/b-peterburg.js?v=4944a8c86ae17c58",
  "./data/b-phedre.js?v=4944a8c86ae17c58",
  "./data/b-pushkin.js?v=4944a8c86ae17c58",
  "./data/b-robinson.js?v=4944a8c86ae17c58",
  "./data/b-tartuffe.js?v=4944a8c86ae17c58",
  "./data/b-voron.js?v=4944a8c86ae17c58",
  "./data/b-werther.js?v=4944a8c86ae17c58",
  "./data/bakhtin-maps.js?v=4944a8c86ae17c58",
  "./data/img.js?v=4944a8c86ae17c58"
];
const SCOPE = self.registration.scope;

// One complete version is cached before activation. Old content stays in place
// if an update loses network access or cannot be fully downloaded.
self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll(PRECACHE_FILES.map(path => new Request(new URL(path, SCOPE).href, {cache:'reload'})));
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(name => name.startsWith('polka-offline-') && name !== CACHE_NAME)
      .map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || !url.href.startsWith(SCOPE)) return;

  const appRoot = new URL(SCOPE).pathname;
  if (req.mode === 'navigate' && (url.pathname === appRoot || url.pathname === appRoot + 'index.html')) {
    // Do not mix a fresh index with older cached book scripts during updates.
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      return await cache.match(new URL('./index.html?v=' + BUILD_ID, SCOPE).href) || fetch(req);
    })());
    return;
  }
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(req);
    if (cached) return cached;
    return fetch(req); // New uncached assets can still be requested online.
  })());
});
