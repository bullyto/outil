/* ADN66 Outils — Service Worker racine pour installation PWA */
const CACHE_VERSION = "adn66-outils-pwa-v9";
const ROOT = new URL("./", self.location.href);
const INDEX = new URL("index.html", ROOT).href;
const CORE = ["./", "./index.html", "./manifest.webmanifest"];
const OPTIONAL = [
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-192-maskable.png",
  "./icons/icon-512-maskable.png",
  "https://bullyto.github.io/outil/icons/ADN66_GPS_192.png",
  "https://bullyto.github.io/outil/icons/ADN66_stock_192.png",
  "https://bullyto.github.io/outil/icons/ADN66_fidelite_192.png",
  "https://bullyto.github.io/outil/icons/ADN66_uber_192.png",
  "./icons/ADN66_push.png",
  "./icons/ADN66_calculatrice.png",
  "./icons/ADN66_statut.png",
  "./icons/ADN66_twillio.png"
];
const absolute = path => new URL(path, ROOT).href;

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_VERSION);
    await cache.addAll(CORE.map(path => new Request(absolute(path), {cache:"reload"})));
    // Une icône facultative absente ne doit pas empêcher la mise à jour de la PWA.
    await Promise.allSettled(OPTIONAL.map(path => cache.add(new Request(absolute(path), {cache:"reload"}))));
    await self.skipWaiting();
  })());
});
self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key !== CACHE_VERSION && key.startsWith("adn66-outils-pwa-")).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});
self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  // Ne jamais intercepter le diagnostic cross-origin, ni les autres Workers.
  if (url.origin !== ROOT.origin) return;
  if (!url.pathname.startsWith(ROOT.pathname)) return;
  if (request.mode === "navigate") {
    const isRoot = url.pathname === ROOT.pathname || url.pathname === new URL(INDEX).pathname;
    // Les sous-applications gardent leur fonctionnement propre : ne pas les servir à la place de l'accueil.
    if (!isRoot) return;
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_VERSION);
      try {
        const response = await fetch(request, {cache:"no-store"});
        if (response.ok && new URL(response.url || request.url).origin === ROOT.origin
            && [ROOT.pathname, new URL(INDEX).pathname].includes(new URL(response.url || request.url).pathname)
            && (response.headers.get("Content-Type")||"").includes("text/html")) {
          // L'échec d'une écriture de cache ne doit jamais masquer une réponse réseau valide.
          await cache.put(INDEX, response.clone()).catch(() => {});
        }
        return response;
      } catch {
        return await cache.match(INDEX) || await cache.match(ROOT.href) || new Response("Connexion indisponible.", {status:503,headers:{"Content-Type":"text/plain; charset=utf-8"}});
      }
    })());
    return;
  }
  // Conserver une stratégie réseau/cache pour les actifs statiques uniquement.
  // Les API et les ressources des autres modules ne sont pas mises en cache par ce SW.
  if (!url.pathname.startsWith(absolute("icons/").replace(ROOT.origin,"")) && url.pathname !== new URL(absolute("manifest.webmanifest")).pathname) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_VERSION);
    const cached = await cache.match(request);
    if (cached) return cached;
    const response = await fetch(request);
    if (response.ok) await cache.put(request, response.clone()).catch(() => {});
    return response;
  })());
});
