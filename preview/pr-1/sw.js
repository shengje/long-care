// 長輩照護紀錄 PWA service worker
// 策略：
// - 頁面導覽 network-first（有網路拿最新版，離線用快取）
// - 同源靜態檔 stale-while-revalidate
// - CDN 資源（Tailwind/Chart.js/Lucide/QR/字體）cache-first，離線也能完整顯示
// - Apps Script API 與所有非 GET 請求一律不攔截、不快取（照護資料不進快取）
const CACHE_PREFIX = 'long-care-preview-pr-1-';
const CACHE_VERSION = 'long-care-preview-pr-1-b41772c';
const SCOPE_PATH = new URL(self.registration.scope).pathname;
const PREVIEW_PATH_PREFIX = SCOPE_PATH.endsWith('/') ? `${SCOPE_PATH}preview/` : `${SCOPE_PATH}/preview/`;
const APP_SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icons/icon.svg',
  './icons/icon-180.png',
  './icons/icon-192.png',
  './icons/icon-512.png'
];
const CDN_HOSTS = [
  'cdn.tailwindcss.com',
  'cdn.jsdelivr.net',
  'unpkg.com',
  'cdnjs.cloudflare.com',
  'fonts.googleapis.com',
  'fonts.gstatic.com'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION)
      .then((cache) => Promise.all(APP_SHELL.map((u) => cache.add(u).catch(() => {}))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      // 只清理同前綴的舊快取，避免正式版與各分支預覽版互相刪除快取
      .then((keys) => Promise.all(
        keys
          .filter((k) => k.startsWith(CACHE_PREFIX) && k !== CACHE_VERSION)
          .map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // 照護資料 API 永遠走網路，不快取
  if (url.hostname === 'script.google.com') return;

  // 正式版 SW 不攔截 /preview/ 子路徑，避免覆寫正式版離線首頁快取
  if (url.origin === self.location.origin && url.pathname.startsWith(PREVIEW_PATH_PREFIX)) return;

  // 頁面導覽：network-first，離線回退快取首頁
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE_VERSION).then((cache) => cache.put('./index.html', copy));
          return res;
        })
        .catch(() => caches.match('./index.html', { ignoreSearch: true }))
    );
    return;
  }

  // CDN 資源：cache-first，第一次載入後離線可用
  if (CDN_HOSTS.includes(url.hostname)) {
    event.respondWith(
      caches.match(req).then((cached) => {
        if (cached) return cached;
        return fetch(req).then((res) => {
          if (res && (res.ok || res.type === 'opaque')) {
            const copy = res.clone();
            caches.open(CACHE_VERSION).then((cache) => cache.put(req, copy));
          }
          return res;
        });
      })
    );
    return;
  }

  // 同源靜態檔：stale-while-revalidate
  if (url.origin === self.location.origin) {
    event.respondWith(
      caches.match(req, { ignoreSearch: true }).then((cached) => {
        const network = fetch(req).then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_VERSION).then((cache) => cache.put(req, copy));
          }
          return res;
        }).catch(() => cached);
        return cached || network;
      })
    );
  }
});
