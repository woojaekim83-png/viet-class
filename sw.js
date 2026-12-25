// 오프라인 지원: 화면 파일은 캐시 우선, words.json은 네트워크 우선, 음성 파일은 처음 들을 때 캐시
const CACHE = 'vc-v18';
const SHELL = ['./', 'index.html', 'css/app.css', 'js/app.js', 'js/core.js', 'js/store.js', 'js/speak.js',
  'js/learn.js', 'js/quiz.js', 'js/games.js', 'js/board.js', 'js/config.js', 'js/scenes.js', 'scenes.json', 'img/cover.jpg',
  'icon-192.png', 'icon-512.png', 'manifest.webmanifest', 'words.json', 'pwa-stats.js'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return; // 순위 서버·구글 번역은 그대로
  const net = () => fetch(e.request).then(r => {
    if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
    return r;
  });
  const isFresh = url.pathname.endsWith('words.json') || url.pathname.endsWith('scenes.json') || url.pathname.endsWith('.js') || url.pathname.endsWith('.css') || url.pathname.endsWith('.html') || url.pathname.endsWith('/');
  if (isFresh) {
    e.respondWith(net().catch(() => caches.match(e.request, { ignoreSearch: true })));
  } else {
    e.respondWith(caches.match(e.request).then(hit => hit || net()));
  }
});
