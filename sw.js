/* Service worker CBT SMART SD
   - Halaman & aset aplikasi: "network first" (selalu ambil versi terbaru; cadangan dari cache bila offline)
     Permintaan ke server memakai cache:'no-cache' agar cache HTTP browser/hosting tidak menyajikan file lama.
   - Pustaka CDN & font: dari cache dulu, diperbarui di belakang layar
   - Panggilan API (Apps Script / script.google.com) TIDAK PERNAH disimpan atau dicegat.
   Naikkan VERSI setiap kali file aplikasi diganti. */
const VERSI = 'cbt-v1.8.62';
const SHELL = VERSI + '-shell';
const CDN = VERSI + '-cdn';
const ASET = ['./', 'index.html', 'style.css?v=1.8.62', 'app.js?v=1.8.62', 'pdf-hasil.js?v=1.8.62', 'pwa.js', 'manifest.webmanifest',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png', 'icons/favicon-64.png', 'img/anak-sd.png'];
const HOST_CDN = ['cdnjs.cloudflare.com', 'fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(SHELL).then(c => Promise.all(ASET.map(u => c.add(new Request(u, { cache: 'reload' })).catch(() => {})))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.indexOf(VERSI) !== 0).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET') return;                         // POST ke API dibiarkan langsung ke jaringan
  const u = new URL(r.url);

  if (HOST_CDN.indexOf(u.hostname) >= 0) {                // pustaka & font
    e.respondWith(caches.open(CDN).then(c => c.match(r).then(hit => {
      const net = fetch(r).then(res => { if (res && (res.ok || res.type === 'opaque')) c.put(r, res.clone()); return res; }).catch(() => hit);
      return hit || net;
    })));
    return;
  }

  if (u.origin !== location.origin) return;               // selain itu (mis. Google Drive, API) tidak disentuh

  e.respondWith(fetch(r, { cache: 'no-cache' }).then(res => {   // no-cache = selalu cek ke server (304 bila tak berubah)
    if (res && res.ok) { const salin = res.clone(); caches.open(SHELL).then(c => c.put(r, salin)); }
    return res;
  }).catch(() => caches.match(r).then(hit => hit || (r.mode === 'navigate' ? caches.match('index.html').then(x => x || caches.match('./')) : Response.error()))));
});
