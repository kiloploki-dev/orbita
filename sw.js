// Guarda la interfaz para abrirla sin conexión. Primero la red, así nunca se queda vieja.
const CAJA = 'orbita-11';
// Se guarda todo al instalar: así abre sin conexión desde la primera visita.
const BASE = ['./', 'index.html', 'estilo.css', 'manifest.webmanifest', 'js/app.js', 'js/estanteria.js', 'js/juntos.js', 'js/karaoke.js', 'js/rele.js', 'js/datos.js', 'js/extras.js', 'js/fuentes.js', 'js/nucleo.js', 'js/portada.js', 'js/segundo-plano.js', 'js/spotify.js', 'js/visual.js', 'js/youtube.js', 'iconos/icono-180.png', 'iconos/icono-192.png', 'iconos/icono-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CAJA).then(c => c.addAll(BASE)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(clients.claim()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || e.request.headers.has('range')) return;
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok) { const copia = r.clone(); caches.open(CAJA).then(c => c.put(e.request, copia)); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
