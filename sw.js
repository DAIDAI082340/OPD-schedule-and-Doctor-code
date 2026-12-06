// 門診時段交叉查詢與醫師代碼查詢系統 - PWA Service Worker (v1.1.6)
const CACHE_NAME = 'opd-pwa-v1.1.6';
const ASSETS_TO_CACHE = [
  './',
  './index.html',
  './manifest.json',
  './apple-touch-icon.png',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-512.png',
  './live_registration.json'
];

// 安裝事件：預先載入核心資源
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(ASSETS_TO_CACHE);
    }).then(() => self.skipWaiting())
  );
});

// 啟動事件：清除舊版快取並接管頁面
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames.map((name) => {
          if (name !== CACHE_NAME) {
            return caches.delete(name);
          }
        })
      );
    }).then(() => self.clients.claim())
  );
});

// 擷取事件：Stale-While-Revalidate 策略（優先快取秒開，背景檢查更新）
self.addEventListener('fetch', (event) => {
  // 只處理 GET 請求
  if (event.request.method !== 'GET') return;

  // 下拉更新的即時連線探測（cache: 'no-store'）直接走網路，避免離線時回傳快取造成誤判
  if (event.request.cache === 'no-store' && event.request.mode !== 'navigate') {
    return;
  }

  // 即時掛號數據與帶有動態時間戳的請求：採用 Network-First（網路優先獲取最新資料，離線時才讀快取）
  if (event.request.url.includes('live_registration.json') || event.request.url.includes('_t=')) {
    event.respondWith(
      fetch(event.request)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const responseClone = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, responseClone));
          }
          return networkResponse;
        })
        .catch(() => caches.match(event.request))
    );
    return;
  }

  // HTML 頁面請求：採用 Network-First（優先抓 GitHub 最新版並更新快取，離線才退回本機快取）
  const reqUrl = new URL(event.request.url);
  const acceptHeader = event.request.headers.get('accept') || '';
  const isHtmlRequest =
    reqUrl.origin === self.location.origin &&
    (event.request.mode === 'navigate' ||
      acceptHeader.includes('text/html') ||
      reqUrl.pathname.endsWith('.html') ||
      reqUrl.pathname.endsWith('/'));

  if (isHtmlRequest) {
    event.respondWith(
      fetch(event.request.url, { cache: 'no-cache' })
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const responseClone = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, responseClone));
          }
          return networkResponse;
        })
        .catch(() =>
          caches.match(event.request).then((cached) =>
            cached || caches.match('./index.html') || caches.match('./')
          )
        )
    );
    return;
  }

  event.respondWith(
    caches.match(event.request).then((cachedResponse) => {
      const fetchPromise = fetch(event.request)
        .then((networkResponse) => {
          // 確保回應有效且為同源或可快取資源
          if (networkResponse && networkResponse.status === 200) {
            const responseClone = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => {
              cache.put(event.request, responseClone);
            });
          }
          return networkResponse;
        })
        .catch(() => {
          // 網路離線時保持安靜，已由 cachedResponse 承接
        });

      // 若有快取立即回傳；若無快取則等待網路回傳
      return cachedResponse || fetchPromise;
    })
  );
});
