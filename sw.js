/* Service worker · Producción JAMACHI
   Para publicar una versión nueva: subí el número de VERSION (ej. 1.0.1).
   Al detectar el cambio, la app muestra «Hay una versión nueva · Tocá para actualizar». */
const VERSION = "1.0.11";
const CACHE = "jamachi-" + VERSION;
const CORE = ["./", "index.html", "platform.js", "config.js", "manifest.webmanifest",
  "icons/icon-192.png", "icons/icon-512.png", "icons/apple-touch-icon.png", "icons/favicon-32.png"];
const CDN = ["cdn.jsdelivr.net", "cdnjs.cloudflare.com", "fonts.googleapis.com", "fonts.gstatic.com", "unpkg.com"];

self.addEventListener("install", e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE))); });
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith("jamachi-") && k !== CACHE && k !== "jamachi-cdn").map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("message", e => {
  if (e.data && e.data.type === "SKIP_WAITING") self.skipWaiting();
  if (e.data && e.data.type === "VERSION" && e.ports && e.ports[0]) e.ports[0].postMessage({ version: VERSION });
});
self.addEventListener("fetch", e => {
  const req = e.request; if (req.method !== "GET") return;
  const url = new URL(req.url);
  // base de datos, ingreso, archivos y videos: siempre directo a la red
  if (url.hostname.endsWith("supabase.co") || url.pathname.startsWith("/_blob/") || url.pathname.startsWith("/tutoriales/") || req.headers.has("range")) return;
  if (CDN.includes(url.hostname)) {
    e.respondWith(caches.open("jamachi-cdn").then(async c => { const hit = await c.match(req); const net = fetch(req).then(r => { if (r.ok || r.type === "opaque") c.put(req, r.clone()); return r; }).catch(() => hit); return hit || net; }));
    return;
  }
  if (url.origin !== self.location.origin) return;
  // la app: primero la red (para tener siempre lo último), si no hay conexión, la copia guardada
  e.respondWith(fetch(req).then(r => { if (r.ok) { const cp = r.clone(); caches.open(CACHE).then(c => c.put(req, cp)); } return r; })
    .catch(() => caches.match(req).then(h => h || (req.mode === "navigate" ? caches.match("index.html") : undefined))));
});
