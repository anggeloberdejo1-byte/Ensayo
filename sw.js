/* Service Worker — Ensayo
 *
 * Hace que la app funcione sin conexión una vez abierta con internet.
 * Todo el HTML/CSS/JS está en index.html, así que basta con cachear ese
 * archivo, el manifest, el sello y los íconos. Los modelos de IA (models/ y los de
 * la letra en Hugging Face) no pasan por aquí: la app los guarda aparte.
 *
 * IMPORTANTE: cada vez que actualices index.html, sube también el número de
 * versión de CACHE (v1 -> v2 ...) para que los usuarios reciban la versión
 * nueva en vez de la vieja cacheada, y la de VERSION en index.html.
 */
const CACHE = "ensayo-v29";
const ARCHIVOS = [
  "./",
  "./index.html",
  "./manifest.json",
  "./icon-192.png",
  "./icon-512.png",
  "./apple-touch-icon.png",
  "./sello.webp",
  "./lib/estira.wasm",
  "./lib/mp3.wasm",
  "./licencias.txt"
];

// Instalación: guardar los archivos base en el caché.
self.addEventListener("install", (evento) => {
  evento.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(ARCHIVOS))
      .then(() => self.skipWaiting())
  );
});

// Activación: borrar los cachés de versiones anteriores de ESTA app ("ensayo-v…"), sin tocar
// "ensayo-modelos", donde vive el modelo de IA. Las otras apps de Anggelo comparten la misma
// dirección y el mismo almacén: sus cachés no se tocan.
self.addEventListener("activate", (evento) => {
  evento.waitUntil(
    caches.keys().then((claves) =>
      Promise.all(claves.filter((k) => /^ensayo-v\d/.test(k) && k !== CACHE).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

// Aislamiento: con estas cabeceras el navegador deja usar varios núcleos del
// procesador para la IA (3 a 4 veces más rápido en celulares sin GPU).
// GitHub Pages no permite ponerlas, así que las agrega el service worker.
function conAislamiento(respuesta) {
  if (!respuesta || respuesta.status === 0 || respuesta.type === "opaque") return respuesta;
  const cabeceras = new Headers(respuesta.headers);
  cabeceras.set("Cross-Origin-Opener-Policy", "same-origin");
  cabeceras.set("Cross-Origin-Embedder-Policy", "require-corp");
  return new Response(respuesta.body, { status: respuesta.status, statusText: respuesta.statusText, headers: cabeceras });
}

// Fetch: "network-first" (ves la versión más nueva si hay internet),
// con respaldo en el caché cuando estás sin conexión.
self.addEventListener("fetch", (evento) => {
  const req = evento.request;
  if (req.method !== "GET") return;
  // Los modelos (cientos de MB) los guarda la app; no duplicarlos aquí.
  if (req.url.includes("/models/") || /(^|\.)(huggingface\.co|hf\.co)$/.test(new URL(req.url).hostname)) return;
  // El motor de la Mac y la prueba ciega: directo. Cada pista pesa decenas de MB y la app ya la guarda.
  if (/^\/(motor|lab)(\/|$)/.test(new URL(req.url).pathname)) return;
  // Descargador Pro (corre en la Mac) y las miniaturas de YouTube: directo, sin guardarlos.
  if (/^(127\.0\.0\.1|i\.ytimg\.com)$/.test(new URL(req.url).hostname)) return;

  const propia = new URL(req.url).origin === self.location.origin;
  evento.respondWith(
    fetch(req)
      .then((respuesta) => {
        const copia = respuesta.clone();
        caches.open(CACHE).then((cache) => cache.put(req, copia));
        return propia ? conAislamiento(respuesta) : respuesta;
      })
      .catch(() => caches.match(req).then((c) => c || caches.match("./index.html")).then((c) => (propia ? conAislamiento(c) : c)))
  );
});
