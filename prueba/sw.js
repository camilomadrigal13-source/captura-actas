// Service worker solo de la página de prueba (/prueba/). No toca la caché de la app.
const C = 'prueba-v1';
const LIB = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2/dist/transformers.min.js';
const FILES = ['./', './index.html', './worker.js'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(C).then(c => Promise.all([...FILES, LIB].map(u => c.add(u).catch(() => {})))));
  self.skipWaiting();
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('prueba-') && k !== C).map(k => caches.delete(k)))));
  self.clients.claim();
});

// Encabezados para que el navegador deje usar varios núcleos (más rápido).
function aislar(r){
  if (!r || r.type === 'opaque' || r.status === 0) return r;
  const h = new Headers(r.headers);
  h.set('Cross-Origin-Opener-Policy', 'same-origin');
  h.set('Cross-Origin-Embedder-Policy', 'credentialless');
  h.set('Cross-Origin-Resource-Policy', 'same-origin');
  return new Response(r.body, {status: r.status, statusText: r.statusText, headers: h});
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === location.origin){
    // red primero, caché si no hay señal
    e.respondWith(fetch(req).then(r => { if (r.ok){ const cp = r.clone(); caches.open(C).then(c => c.put(req, cp)); } return aislar(r); })
      .catch(() => caches.match(req, {ignoreSearch: true}).then(aislar)));
  } else if (url.href === LIB){
    e.respondWith(caches.match(LIB).then(r => r || fetch(req).then(r2 => { const cp = r2.clone(); caches.open(C).then(c => c.put(LIB, cp)); return r2; })));
  }
  // el modelo y el motor los guarda la librería en su propia caché
});
