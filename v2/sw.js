/* App Gestores 2 — sw.js
 * Guarda la app en el celular para que abra al instante y sin señal.
 * Nunca guarda respuestas del servidor (esas las maneja app.js).
 * Al cambiar cualquier archivo de la app, sube VERSION. */
const VERSION = 'gestores2-v26';
const ARCHIVOS = ['./', './index.html', './estilos.css', './app.js', './perfiles.js', './config.js', './manifest.json',
  '../lib/barcode-detector.js', '../lib/zxing_reader.wasm', './iconos/icono-192.png', './iconos/favicon.png', './iconos/entrada-mano.png', './iconos/entrada-botican.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => Promise.all(ARCHIVOS.map(a =>
    fetch(new Request(a, { cache: 'reload' })).then(r => { if (r.ok) return c.put(a, r); }).catch(() => {})
  ))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ns => Promise.all(ns.filter(n => n.indexOf('gestores2-') === 0 && n !== VERSION).map(n => caches.delete(n))))
    .then(() => self.clients.claim()));
});
/* 2.15.0 · ARREGLO DE "SE QUEDA EN LA PANTALLA AZUL CON EL LOGO":
   Antes, la pantalla (index.html) y config.js se pedían a internet SIN tiempo límite. Con señal mala (o GitHub lento)
   la petición no fallaba ni contestaba, y el celular se quedaba en la pantalla azul del logo para siempre.
   Ahora: se pide a internet, pero si en 3 s no contesta se abre con la copia guardada y la nueva llega en la siguiente vez. */
const ESPERA_RED_MS = 3000;
function redConLimite(req, respaldo) {
  return new Promise(resolver => {
    let listo = false;
    const usarCopia = () => caches.match(req).then(h => h || (respaldo ? caches.match(respaldo) : null));
    const reloj = setTimeout(() => usarCopia().then(h => { if (h && !listo) { listo = true; resolver(h); } }), ESPERA_RED_MS);
    fetch(req).then(r => {
      clearTimeout(reloj);
      if (r.ok) { const c = r.clone(); caches.open(VERSION).then(x => x.put(req, c)); }
      if (!listo) { listo = true; resolver(r); }
    }).catch(() => {
      clearTimeout(reloj);
      usarCopia().then(h => { if (!listo) { listo = true; resolver(h || new Response('Sin señal', { status: 503 })); } });
    });
  });
}
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (/google\.com$|googleusercontent\.com$/.test(url.hostname) && url.hostname.indexOf('fonts') < 0) return;   // el servidor y Drive: directo
  // config.js y la pantalla: internet primero (para recibir versiones nuevas), pero máximo 3 s; si no, la copia
  if (req.mode === 'navigate') { e.respondWith(redConLimite(req, './index.html')); return; }
  if (url.pathname.endsWith('/config.js')) { e.respondWith(redConLimite(req, './config.js')); return; }
  // lo demás (css, js, lector, íconos, tipografías): la copia primero, abre al instante.
  // 2.15.0: las tipografías de Google llegan como respuesta "opaca"; antes no se guardaban y se pedían SIEMPRE a internet.
  e.respondWith(caches.match(req).then(h => h || fetch(req).then(r => {
    if (r.ok || r.type === 'opaque') { const c = r.clone(); caches.open(VERSION).then(x => x.put(req, c)); }
    return r;
  })));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then(cs => cs.length ? cs[0].focus() : self.clients.openWindow('./')));
});
