/* =========================================================
   VoiceStudio AI — service-worker.js  (v2.5.0)
   Makes the app open offline and installable.

   v2.0.0 changes:
   - The page itself (index.html) is fetched network-first, so
     an update you upload to GitHub reaches phones on the next
     visit (v1 served the cached page until the cache name was
     changed by hand).
   - App files are versioned (?v=2.0.0) and pre-cached; one
     missing file no longer stops the whole offline install.
   - Libraries downloaded from a CDN (the PDF reader) and the
     fonts are kept after first use, so they work offline later.
   - Offline navigation always falls back to the app page.
   Bump VERSION whenever any shipped file changes.
   ========================================================= */

const VERSION = '2.5.0';
const CACHE_NAME = 'voicestudio-ai-v' + VERSION;
const RUNTIME = 'voicestudio-ai-runtime';
const Q = '?v=' + VERSION;
const APP_SHELL = [
  './',
  './index.html',
  './manifest.json',
  './icon.svg',
  './icon-180.png',
  './icon-192.png',
  './icon-512.png',
  './style.css' + Q,
  './responsive.css' + Q,
  './storage.js' + Q,
  './audio.js' + Q,
  './speech.js' + Q,
  './docreader.js' + Q,
  './music-engine.js' + Q,
  './recorder.js' + Q,
  './settings.js' + Q,
  './api-client.js' + Q,
  './tts-service.js' + Q,
  './voice-service.js' + Q,
  './dubbing-service.js' + Q,
  './podcast-service.js' + Q,
  './audiobook-service.js' + Q,
  './offline-voice.js' + Q,
  './offline-voice-worker.js' + Q,
  './music-service.js' + Q,
  './projects.js' + Q,
  './backup.js' + Q,
  './ui.js' + Q,
  './app.js' + Q,
  './update.js' + Q
];
const RUNTIME_HOSTS = ['cdnjs.cloudflare.com', 'cdn.jsdelivr.net', 'fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => Promise.all(APP_SHELL.map((url) => cache.add(url).catch(() => null))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((names) =>
      Promise.all(names.filter((n) => n.indexOf('voicestudio-ai-') === 0 && n !== CACHE_NAME && n !== RUNTIME).map((n) => caches.delete(n)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Never cache calls to a connected AI backend — always go to the network.
  if (url.pathname.includes('/api/')) return;

  // The "is there a new version?" check must always reach the server.
  if (url.searchParams.has('check')) return;

  // The app page: network first (gets updates), cached copy when offline.
  if (req.mode === 'navigate'){
    event.respondWith(
      fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' }).then((res) => {
        if (res && res.ok && /\/(index\.html)?$/.test(url.pathname)){ const copy = res.clone(); caches.open(CACHE_NAME).then((c) => c.put('./index.html', copy)); }
        return res;
      }).catch(() => caches.match('./index.html').then((r) => r || caches.match('./')))
    );
    return;
  }

  // App files: cache first, fall back to network (and remember it).
  if (url.origin === self.location.origin){
    event.respondWith(
      caches.match(req).then((cached) => cached || fetch(req).then((res) => {
        if (res && res.ok && res.type === 'basic'){ const copy = res.clone(); caches.open(CACHE_NAME).then((c) => c.put(req, copy)); }
        return res;
      }))
    );
    return;
  }

  // Voice engine files are kept by offline-voice.js itself — don't store them twice.
  if (/onnxruntime-web|piper-wasm|lamejs/.test(url.pathname)) return;

  // PDF reader library and fonts: keep a copy after the first download.
  if (RUNTIME_HOSTS.includes(url.hostname)){
    event.respondWith(
      caches.open(RUNTIME).then((cache) => cache.match(req).then((cached) => cached || fetch(req).then((res) => {
        if (res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone());
        return res;
      })))
    );
  }
});
